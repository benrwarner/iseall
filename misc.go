package main

import (
	"bufio"
	"context"
	"encoding/hex"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// ---------- network ----------

type ifaceOut struct {
	Name    string   `json:"name"`
	MAC     string   `json:"mac"`
	MTU     int      `json:"mtu"`
	State   string   `json:"state"`
	Speed   int      `json:"speed"`
	Addrs   []string `json:"addrs"`
	Virtual bool     `json:"virtual"`
	RxTotal uint64   `json:"rxTotal"`
	TxTotal uint64   `json:"txTotal"`
	Errors  uint64   `json:"errors"`
	Drops   uint64   `json:"drops"`
	Wifi    *wifi    `json:"wifi,omitempty"`
}

type wifi struct {
	SSID    string  `json:"ssid"`
	Quality float64 `json:"quality"`
	Level   float64 `json:"level"`
}

func handleNetwork(w http.ResponseWriter, r *http.Request) {
	ifs, _ := net.Interfaces()
	counters := map[string][]uint64{}
	if b, err := os.ReadFile("/proc/net/dev"); err == nil {
		for _, l := range strings.Split(string(b), "\n") {
			name, rest, ok := strings.Cut(l, ":")
			if !ok {
				continue
			}
			var v []uint64
			for _, f := range strings.Fields(rest) {
				n, _ := strconv.ParseUint(f, 10, 64)
				v = append(v, n)
			}
			counters[strings.TrimSpace(name)] = v
		}
	}
	wl := map[string]*wifi{}
	if b, err := os.ReadFile("/proc/net/wireless"); err == nil {
		lines := strings.Split(string(b), "\n")
		if len(lines) > 2 {
			for _, l := range lines[2:] {
				name, rest, ok := strings.Cut(l, ":")
				f := strings.Fields(rest)
				if !ok || len(f) < 3 {
					continue
				}
				q, _ := strconv.ParseFloat(strings.TrimSuffix(f[1], "."), 64)
				lv, _ := strconv.ParseFloat(strings.TrimSuffix(f[2], "."), 64)
				wl[strings.TrimSpace(name)] = &wifi{Quality: round1(q * 100 / 70), Level: lv}
			}
		}
	}
	var out []ifaceOut
	for _, i := range ifs {
		if i.Flags&net.FlagLoopback != 0 || strings.HasPrefix(i.Name, "veth") {
			continue
		}
		o := ifaceOut{Name: i.Name, MAC: i.HardwareAddr.String(), MTU: i.MTU, Virtual: isVirtualIface(i.Name),
			State: readTrim("/sys/class/net/" + i.Name + "/operstate")}
		o.Speed, _ = strconv.Atoi(readTrim("/sys/class/net/" + i.Name + "/speed"))
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			o.Addrs = append(o.Addrs, a.String())
		}
		if c := counters[i.Name]; len(c) >= 12 {
			o.RxTotal, o.TxTotal = c[0], c[8]
			o.Errors, o.Drops = c[2]+c[10], c[3]+c[11]
		}
		if wf := wl[i.Name]; wf != nil {
			if p, err := exec.LookPath("iwgetid"); err == nil {
				ssid, _ := exec.Command(p, i.Name, "-r").Output()
				wf.SSID = strings.TrimSpace(string(ssid))
			}
			o.Wifi = wf
		}
		out = append(out, o)
	}
	sort.SliceStable(out, func(a, b int) bool { return !out[a].Virtual && out[b].Virtual })

	var gw, gwIf string
	if b, err := os.ReadFile("/proc/net/route"); err == nil {
		for _, l := range strings.Split(string(b), "\n")[1:] {
			f := strings.Fields(l)
			if len(f) > 2 && f[1] == "00000000" {
				if raw, err := hex.DecodeString(f[2]); err == nil && len(raw) == 4 {
					gw = net.IPv4(raw[3], raw[2], raw[1], raw[0]).String()
					gwIf = f[0]
				}
				break
			}
		}
	}
	var dns []string
	if b, err := os.ReadFile("/etc/resolv.conf"); err == nil {
		for _, l := range strings.Split(string(b), "\n") {
			if v, ok := strings.CutPrefix(strings.TrimSpace(l), "nameserver "); ok {
				dns = append(dns, strings.TrimSpace(v))
			}
		}
	}
	hn, _ := os.Hostname()
	writeJSON(w, r, map[string]any{"ifaces": out, "gateway": gw, "gatewayIf": gwIf, "dns": dns, "hostname": hn})
}

// ---------- storage ----------

func handleStorage(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, r, map[string]any{"mounts": readMounts(), "devices": readBlockDevs()})
}

// ---------- security ----------

var (
	reFailed   = regexp.MustCompile(`Failed \S+ for (?:invalid user )?(\S+) from (\S+)`)
	reInvalid  = regexp.MustCompile(`Invalid user (\S*) from (\S+)`)
	reAccepted = regexp.MustCompile(`Accepted (\S+) for (\S+) from (\S+)`)
)

type attempt struct {
	TS   int64  `json:"ts"`
	User string `json:"user"`
	IP   string `json:"ip"`
	OK   bool   `json:"ok"`
	How  string `json:"how,omitempty"`
}

type ipCount struct {
	IP string `json:"ip"`
	N  int    `json:"n"`
}

func handleSecurity(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	res := map[string]any{}

	type session struct {
		User  string `json:"user"`
		TTY   string `json:"tty"`
		Since string `json:"since"`
		From  string `json:"from"`
	}
	sessions := []session{}
	if out, err := exec.CommandContext(ctx, "who").Output(); err == nil {
		for _, l := range strings.Split(string(out), "\n") {
			f := strings.Fields(l)
			if len(f) < 4 {
				continue
			}
			s := session{User: f[0], TTY: f[1], Since: strings.Join(f[2:4], " ")}
			if last := f[len(f)-1]; strings.HasPrefix(last, "(") {
				s.From = strings.Trim(last, "()")
			}
			sessions = append(sessions, s)
		}
	}
	res["sessions"] = sessions

	act := readSSHActivity(ctx, "-24h")
	res["failIPs"] = act.FailIPs
	res["failTotal"] = act.FailTotal
	res["fails"] = act.Fails
	res["accepts"] = act.Accepts
	res["topIPs"] = act.TopIPs

	fw := "not detected"
	if p, err := exec.LookPath("ufw"); err == nil {
		if out, err := exec.CommandContext(ctx, p, "status").Output(); err == nil {
			fw = "ufw " + strings.TrimPrefix(strings.SplitN(strings.TrimSpace(string(out)), "\n", 2)[0], "Status: ")
		}
	} else if p, err := exec.LookPath("nft"); err == nil {
		if out, err := exec.CommandContext(ctx, p, "list", "ruleset").Output(); err == nil {
			if n := strings.Count(string(out), "\n"); n > 0 {
				fw = "nftables (" + strconv.Itoa(n) + " lines)"
			} else {
				fw = "nftables (empty)"
			}
		}
	}
	res["firewall"] = fw

	if b, err := os.ReadFile("/etc/ssh/sshd_config"); err == nil {
		cv := map[string]string{}
		for _, l := range strings.Split(string(b), "\n") {
			f := strings.Fields(l)
			if len(f) >= 2 && !strings.HasPrefix(f[0], "#") {
				if _, seen := cv[strings.ToLower(f[0])]; !seen {
					cv[strings.ToLower(f[0])] = f[1]
				}
			}
		}
		res["sshd"] = map[string]string{"PermitRootLogin": cv["permitrootlogin"], "PasswordAuthentication": cv["passwordauthentication"], "Port": cv["port"]}
	}
	writeJSON(w, r, res)
}

type sshActivity struct {
	Fails     []attempt
	Accepts   []attempt
	TopIPs    []ipCount
	FailIPs   int
	FailTotal int
	OK        bool // the journal could be read
	// failThenOK lists IPs that failed several times and then logged in: a classic brute-force success
	FailThenOK []string
}

// readSSHActivity parses sshd's journal entries since `since` (journalctl syntax, e.g. "-24h").
func readSSHActivity(ctx context.Context, since string) sshActivity {
	cmd := exec.CommandContext(ctx, "journalctl", "--since", since, "--no-pager", "-o", "short-unix", "_COMM=sshd", "_COMM=sshd-session")
	a := sshActivity{Fails: []attempt{}, Accepts: []attempt{}, TopIPs: []ipCount{}}
	byIP := map[string]int{}
	var flagged = map[string]bool{}
	if stdout, err := cmd.StdoutPipe(); err == nil && cmd.Start() == nil {
		a.OK = true
		sc := bufio.NewScanner(stdout)
		sc.Buffer(make([]byte, 64<<10), 1<<20)
		for i := 0; sc.Scan() && i < 100000; i++ {
			l := sc.Text()
			tsS, _, _ := strings.Cut(l, " ")
			tsF, _ := strconv.ParseFloat(tsS, 64)
			ts := int64(tsF)
			if m := reAccepted.FindStringSubmatch(l); m != nil {
				a.Accepts = append(a.Accepts, attempt{TS: ts, User: m[2], IP: m[3], OK: true, How: m[1]})
				if byIP[m[3]] >= 5 && !flagged[m[3]] {
					flagged[m[3]] = true
					a.FailThenOK = append(a.FailThenOK, fmt.Sprintf("%s: %d failures, then %s logged in as %s", m[3], byIP[m[3]], m[1], m[2]))
				}
			} else if m := reFailed.FindStringSubmatch(l); m != nil {
				a.Fails = append(a.Fails, attempt{TS: ts, User: m[1], IP: m[2]})
				byIP[m[2]]++
			} else if m := reInvalid.FindStringSubmatch(l); m != nil {
				a.Fails = append(a.Fails, attempt{TS: ts, User: m[1], IP: m[2]})
				byIP[m[2]]++
			}
		}
		cmd.Wait()
	}
	for ip, n := range byIP {
		a.TopIPs = append(a.TopIPs, ipCount{ip, n})
		a.FailTotal += n
	}
	a.FailIPs = len(byIP)
	sort.Slice(a.TopIPs, func(i, j int) bool { return a.TopIPs[i].N > a.TopIPs[j].N })
	if len(a.TopIPs) > 10 {
		a.TopIPs = a.TopIPs[:10]
	}
	if len(a.Fails) > 50 {
		a.Fails = a.Fails[len(a.Fails)-50:]
	}
	if len(a.Accepts) > 20 {
		a.Accepts = a.Accepts[len(a.Accepts)-20:]
	}
	return a
}

type aptState struct {
	Supported      bool             `json:"supported"`
	Err            string           `json:"err,omitempty"` // apt failed (e.g. killed for memory): the list is not trustworthy
	Packages       []map[string]any `json:"packages"`
	ListsAge       int64            `json:"listsAge"`
	RebootRequired bool             `json:"rebootRequired"`
}

func readApt(ctx context.Context) aptState {
	if _, err := exec.LookPath("apt"); err != nil {
		return aptState{}
	}
	out, err := runHeavy(ctx, "apt", "list", "--upgradable")
	if err != nil {
		return aptState{Supported: true, Packages: []map[string]any{}, Err: "apt list --upgradable failed: " + err.Error()}
	}
	pk := []map[string]any{}
	for _, l := range strings.Split(string(out), "\n") {
		name, rest, ok := strings.Cut(l, "/")
		if !ok || strings.HasPrefix(l, "Listing") {
			continue
		}
		p := map[string]any{"name": name, "security": strings.Contains(rest, "-security")}
		if f := strings.Fields(rest); len(f) > 1 {
			p["version"] = f[1]
		}
		if i := strings.Index(l, "upgradable from: "); i >= 0 {
			p["from"] = strings.TrimSuffix(l[i+17:], "]")
		}
		pk = append(pk, p)
	}
	var listsAge int64
	if st, err := os.Stat("/var/lib/apt/lists"); err == nil {
		listsAge = int64(time.Since(st.ModTime()).Seconds())
	}
	_, rb := os.Stat("/var/run/reboot-required")
	return aptState{Supported: true, Packages: pk, ListsAge: listsAge, RebootRequired: rb == nil}
}

func handleUpdates(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	writeJSON(w, r, readApt(ctx))
}

func handlePower(w http.ResponseWriter, r *http.Request) {
	var req struct{ Action string }
	readJSON(r, &req)
	verb := map[string]string{"reboot": "reboot", "shutdown": "poweroff"}[req.Action]
	if verb == "" {
		httpErr(w, 400, "unknown action")
		return
	}
	ok(w, r)
	go func() {
		time.Sleep(700 * time.Millisecond)
		exec.Command("systemctl", verb).Run()
	}()
}
