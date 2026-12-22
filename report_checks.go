package main

import (
	"bufio"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var sections = map[string]func(*rctx) []Check{
	"identity": secIdentity, "access": secAccess, "ssh": secSSH, "running": secRunning, "ports": secPorts,
	"external": secExternal, "firewall": secFirewall, "docker": secDocker, "updates": secUpdates, "cron": secCron,
	"mac": secMAC, "logs": secLogs, "files": secFiles, "web": secWeb, "backups": secBackups,
}

// ═════════ helpers: passwd, keys, os-release, sudoers ═════════

type pwEnt struct {
	Name  string
	UID   int
	Home  string
	Shell string
}

func (p pwEnt) interactive() bool {
	b := filepath.Base(p.Shell)
	return p.Shell != "" && b != "nologin" && b != "false" && b != "sync" && b != "halt" && b != "shutdown"
}

func readPasswd() []pwEnt {
	b, err := os.ReadFile("/etc/passwd")
	if err != nil {
		return nil
	}
	var out []pwEnt
	for _, l := range strings.Split(string(b), "\n") {
		f := strings.Split(l, ":")
		if len(f) < 7 || strings.HasPrefix(l, "#") {
			continue
		}
		uid, _ := strconv.Atoi(f[2])
		out = append(out, pwEnt{Name: f[0], UID: uid, Home: f[5], Shell: f[6]})
	}
	return out
}

type authKey struct {
	User, File, Type, FP, Comment string
	Mode                          fs.FileMode
}

var keyTypes = regexp.MustCompile(`^(ssh-(rsa|dss|ed25519)|ecdsa-sha2-\S+|sk-\S+)$`)

// readAuthKeys reads every user's authorized_keys and returns fingerprints, never key material.
func readAuthKeys(pw []pwEnt) []authKey {
	var out []authKey
	seen := map[string]bool{}
	for _, p := range pw {
		if p.Home == "" || p.Home == "/" || seen[p.Home] || p.Home == "/nonexistent" {
			continue
		}
		seen[p.Home] = true
		for _, name := range []string{"authorized_keys", "authorized_keys2"} {
			fp := filepath.Join(p.Home, ".ssh", name)
			st, err := os.Stat(fp)
			if err != nil {
				continue
			}
			f, err := os.Open(fp)
			if err != nil {
				continue
			}
			sc := bufio.NewScanner(f)
			sc.Buffer(make([]byte, 64<<10), 1<<20)
			for sc.Scan() {
				fields := strings.Fields(sc.Text())
				if len(fields) < 2 || strings.HasPrefix(fields[0], "#") {
					continue
				}
				// options may precede the key type
				i := 0
				for i < len(fields) && !keyTypes.MatchString(fields[i]) {
					i++
				}
				if i+1 >= len(fields) {
					continue
				}
				raw, err := base64.StdEncoding.DecodeString(fields[i+1])
				if err != nil {
					continue
				}
				sum := sha256.Sum256(raw)
				k := authKey{User: p.Name, File: fp, Type: fields[i], FP: "SHA256:" + strings.TrimRight(base64.StdEncoding.EncodeToString(sum[:]), "="), Mode: st.Mode().Perm()}
				if i+2 < len(fields) {
					k.Comment = strings.Join(fields[i+2:], " ")
				}
				if i > 0 {
					k.Comment = strings.TrimSpace(k.Comment + " [options: " + clip(strings.Join(fields[:i], " "), 60) + "]")
				}
				out = append(out, k)
			}
			f.Close()
		}
	}
	return out
}

func readOSRelease(ctx context.Context) map[string]string {
	m := map[string]string{}
	b, err := os.ReadFile("/etc/os-release")
	if err != nil {
		c, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if out, err := exec.CommandContext(c, "sw_vers").Output(); err == nil {
			for _, l := range lines(string(out)) {
				k, v, _ := strings.Cut(l, ":")
				m[strings.TrimSpace(k)] = strings.TrimSpace(v)
			}
			m["ID"] = "macos"
			m["VERSION_ID"] = m["ProductVersion"]
			m["PRETTY_NAME"] = "macOS " + m["ProductVersion"]
		}
		return m
	}
	for _, l := range strings.Split(string(b), "\n") {
		k, v, ok := strings.Cut(l, "=")
		if ok {
			m[k] = strings.Trim(v, `"'`)
		}
	}
	return m
}

func plural(n int, w string) string {
	if n == 1 {
		return "1 " + w
	}
	return strconv.Itoa(n) + " " + w + "s"
}

func sudoersLines() []string {
	files := []string{"/etc/sudoers"}
	if ents, err := os.ReadDir("/etc/sudoers.d"); err == nil {
		for _, e := range ents {
			if !e.IsDir() && !strings.HasPrefix(e.Name(), ".") && !strings.HasSuffix(e.Name(), "~") {
				files = append(files, "/etc/sudoers.d/"+e.Name())
			}
		}
	}
	out := []string{}
	for _, f := range files {
		b, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		for _, l := range strings.Split(string(b), "\n") {
			l = strings.TrimSpace(l)
			if l == "" || (strings.HasPrefix(l, "#") && !strings.HasPrefix(l, "#include")) || strings.HasPrefix(l, "Defaults") {
				continue
			}
			out = append(out, filepath.Base(f)+": "+l)
		}
	}
	return out
}

// ═════════ EOL table (support end dates) ═════════

var eolDates = map[string]string{
	"debian 9": "2022-06-30", "debian 10": "2024-06-30", "debian 11": "2026-08-31", "debian 12": "2028-06-30", "debian 13": "2030-06-30",
	"raspbian 9": "2022-06-30", "raspbian 10": "2024-06-30", "raspbian 11": "2026-08-31", "raspbian 12": "2028-06-30", "raspbian 13": "2030-06-30",
	"ubuntu 16.04": "2021-04-30", "ubuntu 18.04": "2023-05-31", "ubuntu 20.04": "2025-05-31", "ubuntu 22.04": "2027-06-01",
	"ubuntu 24.04": "2029-05-31", "ubuntu 26.04": "2031-05-31", "ubuntu 24.10": "2025-07-10", "ubuntu 25.04": "2026-01-15", "ubuntu 25.10": "2026-07-09",
	"rocky 8": "2029-05-31", "rocky 9": "2032-05-31", "almalinux 8": "2029-03-01", "almalinux 9": "2032-05-31", "rhel 8": "2029-05-31", "rhel 9": "2032-05-31",
	"centos 7": "2024-06-30", "centos 8": "2021-12-31", "fedora 39": "2024-11-26", "fedora 40": "2025-05-13", "fedora 41": "2025-12-15", "fedora 42": "2026-05-13",
	"macos 12": "2024-09-16", "macos 13": "2025-09-15", "macos 14": "2026-09-15",
}

func osEOL(o map[string]string) (time.Time, bool) {
	id, ver := strings.ToLower(o["ID"]), o["VERSION_ID"]
	if id == "macos" {
		ver, _, _ = strings.Cut(ver, ".")
	}
	if id == "rocky" || id == "almalinux" || id == "rhel" || id == "centos" {
		ver, _, _ = strings.Cut(ver, ".")
	}
	d, ok := eolDates[id+" "+ver]
	if !ok && strings.Contains(o["ID_LIKE"], "debian") && id != "ubuntu" {
		d, ok = eolDates["debian "+ver] // DietPi, Armbian, Raspberry Pi OS etc. track Debian
	}
	if !ok {
		return time.Time{}, false
	}
	t, err := time.Parse("2006-01-02", d)
	return t, err == nil
}

// ═════════ 0. Identify the box ═════════

func secIdentity(r *rctx) []Check {
	const s = "identity"
	var out []Check
	o := r.osInfo()
	name := r.osName()
	if eol, ok := osEOL(o); ok {
		days := int(time.Until(eol).Hours() / 24)
		switch {
		case days < 0:
			out = append(out, ck(s, "os", "fail", name+" is end-of-life", fmt.Sprintf("Security support ended %s (%d days ago). No more patches.", eol.Format("Jan 2006"), -days), "Plan an upgrade to a supported release.").cmd("cat /etc/os-release"))
		case days < 180:
			out = append(out, ck(s, "os", "warn", name+" reaches end-of-life soon", fmt.Sprintf("Security support ends %s (in %d days).", eol.Format("2 Jan 2006"), days), "Schedule the upgrade now.").cmd("cat /etc/os-release"))
		default:
			out = append(out, ck(s, "os", "pass", name+" is supported", "Security support until "+eol.Format("Jan 2006")+".", "").cmd("cat /etc/os-release"))
		}
	} else {
		out = append(out, ck(s, "os", "info", name, "Release not in iseall's lifecycle table; check its end-of-life date yourself.", "").cmd("cat /etc/os-release"))
	}
	hn, _ := os.Hostname()
	ev := []string{}
	if out, err := r.run(5*time.Second, "hostnamectl"); err == nil {
		ev = lines(out)
	}
	k, _ := r.run(3*time.Second, "uname", "-a")
	ev = append(ev, strings.TrimSpace(k))
	out = append(out, ck(s, "host", "info", "Host "+hn, "Make sure the hostname and purpose are known and recorded in your inventory.", "", ev...).cmd("hostnamectl; uname -a"))

	if up := uptimeSecs(r); up > 0 {
		days := int(up / 86400)
		st, detail := "pass", fmt.Sprintf("Up %d days.", days)
		if days > 90 {
			st, detail = "warn", fmt.Sprintf("Up %d days with no reboot. Kernel and libc updates only take effect after one.", days)
		}
		out = append(out, ck(s, "uptime", st, "Uptime", detail, "Reboot during a quiet window after patching.").cmd("uptime"))
	}
	if r.darwin || os.Geteuid() == 0 {
		out = append(out, ck(s, "whoami", "pass", "Running with full visibility", "iseall runs as root, so every process, socket and file is visible to these checks.", "").cmd("whoami; id"))
	} else {
		out = append(out, ck(s, "whoami", "warn", "Not running as root", "Many checks see only this user's processes and files. Results are incomplete.", "Install with sudo ./install.sh to run as a system service.").cmd("whoami; id"))
	}

	ifs, _ := net.Interfaces()
	var ifEv, tunnels, v6 []string
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		var as []string
		for _, a := range addrs {
			as = append(as, a.String())
			if ipn, ok := a.(*net.IPNet); ok && ipn.IP.To4() == nil && ipn.IP.IsGlobalUnicast() && !tsV6.Contains(ipn.IP) {
				v6 = append(v6, i.Name+" "+ipn.IP.String())
			}
		}
		ifEv = append(ifEv, fmt.Sprintf("%-14s %s", i.Name, strings.Join(as, "  ")))
		for _, p := range []string{"tun", "wg", "tailscale", "ppp", "tap", "zt", "utun", "ipsec"} {
			if strings.HasPrefix(i.Name, p) {
				tunnels = append(tunnels, i.Name)
			}
		}
	}
	detail := fmt.Sprintf("%d interfaces up.", len(ifEv))
	if len(tunnels) > 0 {
		detail += " VPN/tunnel interfaces: " + strings.Join(tunnels, ", ") + ". Make sure each is still in use."
	}
	out = append(out, ck(s, "ifaces", "info", "Network interfaces", detail, "", ifEv...).cmd("ip -brief address"))
	if len(v6) > 0 {
		fw := r.fw()
		st, d := "info", "Global IPv6 addresses are configured. Services bound to [::] are reachable over IPv6 too."
		if fw.Kind == "ufw" && fw.IPv6 == "no" {
			st, d = "warn", "Global IPv6 addresses are configured but ufw's IPv6 filtering is off (IPV6=no in /etc/default/ufw)."
		}
		out = append(out, ck(s, "ipv6", st, "IPv6 is enabled", d, "Make sure the firewall covers IPv6, or disable IPv6 if you don't use it.", v6...))
	}
	if rt, err := r.run(5*time.Second, "ip", "route"); err == nil {
		out = append(out, ck(s, "routes", "info", "Routes", "Should match the network design: one default route, no forgotten tunnels.", "", lines(rt)...).cmd("ip route"))
	}
	return out
}

func uptimeSecs(r *rctx) float64 {
	if b, err := os.ReadFile("/proc/uptime"); err == nil {
		f, _ := strconv.ParseFloat(strings.Fields(string(b))[0], 64)
		return f
	}
	if o, err := r.run(3*time.Second, "sysctl", "-n", "kern.boottime"); err == nil { // macOS: "{ sec = 1700000000, usec = 0 } …"
		if m := regexp.MustCompile(`sec = (\d+)`).FindStringSubmatch(o); m != nil {
			bt, _ := strconv.ParseInt(m[1], 10, 64)
			return float64(time.Now().Unix() - bt)
		}
	}
	return 0
}

// ═════════ 1. Who has access? ═════════

func secAccess(r *rctx) []Check {
	const s = "access"
	var out []Check
	if r.darwin {
		out = append(out, skip(s, "darwin", "User and sudo audit", "Linux account files (/etc/passwd, sudoers.d) don't apply on macOS. Review users in System Settings → Users & Groups."))
	}
	// sessions + recent logins
	who, _ := r.run(5*time.Second, "who")
	last, _ := r.run(8*time.Second, "last", "-n", "20", "-w")
	out = append(out, ck(s, "who", "info", fmt.Sprintf("%d active sessions", len(lines(who))), "Recent logins should match your own activity.", "",
		append(lines(who), lines(last)...)...).cmd("who; last -n 20"))

	if !r.darwin {
		act := r.sshAct()
		if len(act.FailThenOK) > 0 {
			out = append(out, ck(s, "bruteok", "fail", "Failed logins followed by a success", "An address that failed repeatedly then got in. Unless that was you mistyping, treat this as an incident.", "Check the session, rotate credentials from a clean device, and review authorized_keys.", act.FailThenOK...).cmd("journalctl -u ssh --since -24h"))
		}
		var acc []string
		for _, a := range act.Accepts {
			acc = append(acc, fmt.Sprintf("%s  %s from %s (%s)", time.Unix(a.TS, 0).Format("Jan 2 15:04"), a.User, a.IP, a.How))
		}
		if len(acc) > 0 {
			out = append(out, ck(s, "sshok", "info", fmt.Sprintf("%d successful SSH logins in 24h", len(acc)), "Every one should be you or someone you expect.", "", acc...))
		}
		if b, _ := r.run(5*time.Second, "lastb", "-n", "20", "-w"); strings.TrimSpace(b) != "" && !strings.Contains(b, "btmp begins") || len(lines(b)) > 2 {
			out = append(out, ck(s, "lastb", "info", "Recent failed logins (lastb)", "", "", lines(b)...).cmd("sudo lastb -n 20"))
		}
	}
	if r.mode == "daily" || r.darwin {
		return out
	}

	// users with login shells
	var shells, odd []string
	for _, p := range r.passwd() {
		if !p.interactive() {
			continue
		}
		shells = append(shells, fmt.Sprintf("%-16s uid %-6d %s  %s", p.Name, p.UID, p.Shell, p.Home))
		if p.UID != 0 && p.UID < 1000 {
			odd = append(odd, p.Name)
		}
	}
	if len(odd) > 0 {
		out = append(out, ck(s, "shells", "warn", "Service accounts with interactive shells", strings.Join(odd, ", ")+" have UID < 1000 but a login shell. Service accounts rarely need one.", "sudo usermod -s /usr/sbin/nologin USER", shells...).cmd("getent passwd"))
	} else {
		out = append(out, ck(s, "shells", "info", fmt.Sprintf("%d users can log in", len(shells)), "Only known humans and expected service users should be here. Watch for old project users and shared accounts.", "", shells...).cmd("grep -E '/bin/(bash|sh|zsh|fish)$' /etc/passwd"))
	}

	// authorized keys
	keys := r.keys()
	var kev []string
	root := 0
	for _, k := range keys {
		kev = append(kev, fmt.Sprintf("%-10s %-12s %s  %s", k.User, strings.TrimPrefix(k.Type, "ssh-"), k.FP, k.Comment))
		if k.User == "root" {
			root++
		}
	}
	switch {
	case len(keys) == 0:
		out = append(out, ck(s, "keys", "info", "No SSH authorized keys", "Nobody can log in with an SSH key. Fine if you use passwords locally or don't run SSH.", ""))
	default:
		d := fmt.Sprintf("%d keys across %d files. Each one must be recognised; keys left by former collaborators are a common way in.", len(keys), countFiles(keys))
		if root > 0 {
			d += fmt.Sprintf(" %d belong to root.", root)
		}
		out = append(out, ck(s, "keys", "info", "SSH authorized keys", d, "Remove any key you can't attribute to a person and device.", kev...).cmd("ls -la /home/*/.ssh/authorized_keys"))
	}

	// sudoers
	sl := sudoersLines()
	var bad, nopw []string
	reAllNoPw := regexp.MustCompile(`NOPASSWD:\s*ALL\s*$`)
	for _, l := range sl {
		_, rule, _ := strings.Cut(l, ": ")
		if !strings.Contains(rule, "NOPASSWD") {
			continue
		}
		who := strings.Fields(rule)[0]
		if reAllNoPw.MatchString(rule) && (strings.HasPrefix(who, "%") || who == "ALL") {
			bad = append(bad, l)
		} else {
			nopw = append(nopw, l)
		}
	}
	switch {
	case len(bad) > 0:
		out = append(out, ck(s, "sudo", "fail", "A whole group can sudo without a password", "NOPASSWD: ALL for a group means any member (or anything running as one) is root without a password.", "Remove NOPASSWD or scope it to specific commands.", append(bad, nopw...)...).cmd("grep -R . /etc/sudoers /etc/sudoers.d"))
	case len(nopw) > 0:
		out = append(out, ck(s, "sudo", "warn", "Passwordless sudo is enabled", "Anything that compromises these users is instantly root. Raspberry Pi OS and DietPi ship this by default.", "Delete the NOPASSWD rule (e.g. /etc/sudoers.d/010_pi-nopasswd) once you have a password set.", nopw...).cmd("grep -R NOPASSWD /etc/sudoers /etc/sudoers.d"))
	case len(sl) > 0:
		out = append(out, ck(s, "sudo", "pass", "sudo requires a password", "No NOPASSWD rules.", "", sl...).cmd("grep -R . /etc/sudoers /etc/sudoers.d"))
	}
	if o, err := r.run(10*time.Second, "visudo", "-c"); err == errNoBin {
	} else if err != nil && (strings.Contains(o, "Permission denied") || strings.Contains(o, "unable to open")) {
		out = append(out, skip(s, "visudo", "sudoers syntax check", "visudo needs root to read /etc/sudoers."))
	} else if err != nil {
		out = append(out, ck(s, "visudo", "fail", "sudoers has syntax errors", "A broken sudoers can lock everyone out of sudo.", "Fix with sudo visudo -f FILE.", lines(o)...).cmd("sudo visudo -c"))
	} else {
		out = append(out, ck(s, "visudo", "pass", "sudoers parses cleanly", "", "", lines(o)...).cmd("sudo visudo -c"))
	}
	var gev []string
	if b, err := os.ReadFile("/etc/group"); err == nil {
		for _, l := range strings.Split(string(b), "\n") {
			f := strings.Split(l, ":")
			if len(f) == 4 && (f[0] == "sudo" || f[0] == "wheel" || f[0] == "admin" || f[0] == "docker") {
				m := f[3]
				if m == "" {
					m = "(no members)"
				}
				gev = append(gev, f[0]+": "+m)
			}
		}
	}
	if len(gev) > 0 {
		out = append(out, ck(s, "groups", "info", "Admin groups", "Members of sudo/wheel/admin can become root; members of docker effectively can too.", "", gev...).cmd("getent group sudo wheel admin docker"))
	}
	return out
}

func countFiles(k []authKey) int {
	m := map[string]bool{}
	for _, x := range k {
		m[x.File] = true
	}
	return len(m)
}

// ═════════ 2. SSH hardening ═════════

func secSSH(r *rctx) []Check {
	const s = "ssh"
	var out []Check
	var sshL *listener
	for _, l := range r.listeners() {
		if l.Proto == "tcp" && (l.Proc == "sshd" || l.Unit == "ssh.service" || l.Unit == "sshd.service") {
			ll := l
			sshL = &ll
			break
		}
	}
	cv := map[string]string{}
	src := "sshd -T"
	if o, err := r.run(8*time.Second, "sshd", "-T"); err == nil {
		for _, l := range lines(o) {
			k, v, _ := strings.Cut(l, " ")
			if _, seen := cv[k]; !seen || k == "listenaddress" {
				if k == "listenaddress" && cv[k] != "" {
					v = cv[k] + ", " + v
				}
				cv[k] = v
			}
		}
	} else if b, err := os.ReadFile("/etc/ssh/sshd_config"); err == nil {
		src = "/etc/ssh/sshd_config"
		for _, l := range strings.Split(string(b), "\n") {
			f := strings.Fields(l)
			if len(f) >= 2 && !strings.HasPrefix(f[0], "#") {
				k := strings.ToLower(f[0])
				if _, seen := cv[k]; !seen {
					cv[k] = strings.ToLower(strings.Join(f[1:], " "))
				}
			}
		}
		for k, v := range map[string]string{"passwordauthentication": "yes", "permitrootlogin": "prohibit-password", "pubkeyauthentication": "yes", "kbdinteractiveauthentication": "yes", "x11forwarding": "no", "maxauthtries": "6", "port": "22"} {
			if cv[k] == "" {
				cv[k] = v + " (default)"
			}
		}
	}
	if len(cv) == 0 && sshL == nil {
		return []Check{ck(s, "none", "pass", "No SSH server", "sshd isn't installed or running, so there's nothing to harden.", "")}
	}
	public := sshL != nil && sshL.Scope != "local" && sshL.FW == "open" && sshL.Scope == "public"
	exposure := "SSH listens only on private addresses or the firewall restricts it."
	if sshL == nil {
		exposure = "sshd is configured but not listening."
	} else if public {
		exposure = "SSH accepts connections from anywhere the network allows."
	}
	var ev []string
	for _, k := range []string{"port", "listenaddress", "permitrootlogin", "passwordauthentication", "pubkeyauthentication", "kbdinteractiveauthentication", "maxauthtries", "allowusers", "allowgroups", "x11forwarding", "allowtcpforwarding"} {
		v := cv[k]
		if v == "" {
			v = "(unset)"
		}
		ev = append(ev, fmt.Sprintf("%-30s %s", k, v))
	}
	out = append(out, ck(s, "config", "info", "Effective sshd settings", "Read from "+src+". "+exposure, "", ev...).cmd("sudo sshd -T"))

	val := func(k string) string { v, _, _ := strings.Cut(cv[k], " "); return v }
	switch val("passwordauthentication") {
	case "no":
		out = append(out, ck(s, "password", "pass", "Password login is off", "Only keys can log in.", ""))
	default:
		st := "warn"
		if public {
			st = "fail"
		}
		out = append(out, ck(s, "password", st, "SSH accepts passwords", exposure+" Passwords can be brute-forced; keys can't.", "Confirm key login works in a second session, then set PasswordAuthentication no and reload sshd."))
	}
	switch val("permitrootlogin") {
	case "yes":
		out = append(out, ck(s, "root", "fail", "Root can log in over SSH with a password", "", "Set PermitRootLogin no (or prohibit-password)."))
	case "no", "prohibit-password", "without-password", "forced-commands-only":
		out = append(out, ck(s, "root", "pass", "Root password login is blocked", "PermitRootLogin "+val("permitrootlogin")+".", ""))
	}
	if val("passwordauthentication") == "no" && val("kbdinteractiveauthentication") == "yes" && val("usepam") != "no" {
		out = append(out, ck(s, "kbd", "warn", "Keyboard-interactive auth is on", "With PAM this can still accept passwords even though PasswordAuthentication is off.", "Set KbdInteractiveAuthentication no."))
	}
	if n, _ := strconv.Atoi(val("maxauthtries")); n > 6 {
		out = append(out, ck(s, "tries", "info", "MaxAuthTries is "+strconv.Itoa(n), "Higher values give brute-forcers more guesses per connection.", "Set MaxAuthTries 3–6."))
	}
	if cv["allowusers"] == "" && cv["allowgroups"] == "" && public {
		out = append(out, ck(s, "allow", "info", "No AllowUsers/AllowGroups", "Any account with a shell and credentials can log in.", "Add AllowUsers you@ to sshd_config."))
	}
	if sshL != nil && sshL.Scope == "public" {
		out = append(out, ck(s, "listen", "info", "SSH listens on every interface", "If you only reach this box over the LAN or Tailscale, restrict it with the firewall or ListenAddress.", "e.g. sudo ufw allow in on tailscale0 to any port 22, then remove the Anywhere rule."))
	}
	if cv["port"] != "" && val("port") != "22" {
		out = append(out, ck(s, "port", "info", "SSH runs on port "+val("port"), "A non-standard port cuts log noise but isn't real security: keys, firewall scope and updates matter more.", ""))
	}

	// file permissions
	var permEv []string
	permSt := "pass"
	seen := map[string]bool{}
	for _, k := range r.keys() {
		dir := filepath.Dir(k.File)
		if !seen[dir] {
			seen[dir] = true
			if st, err := os.Stat(dir); err == nil {
				m := st.Mode().Perm()
				lv := "pass"
				if m&0022 != 0 {
					lv = "fail"
				} else if m != 0700 {
					lv = "warn"
				}
				permSt = worst(permSt, lv)
				permEv = append(permEv, fmt.Sprintf("%04o  %s", m, dir))
			}
		}
		if !seen[k.File] {
			seen[k.File] = true
			lv := "pass"
			if k.Mode&0022 != 0 {
				lv = "fail"
			} else if k.Mode&0044 != 0 {
				lv = "warn"
			}
			permSt = worst(permSt, lv)
			permEv = append(permEv, fmt.Sprintf("%04o  %s", k.Mode, k.File))
		}
	}
	if len(permEv) > 0 {
		t := map[string]string{"pass": "SSH file permissions are tight", "warn": "SSH files are readable by others", "fail": "SSH files are writable by others"}[permSt]
		out = append(out, ck(s, "perms", permSt, t, ".ssh should be 700 and authorized_keys 600. Writable files let others add their own keys.", "chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys", permEv...).cmd("stat -c '%a %U:%G %n' ~/.ssh ~/.ssh/authorized_keys"))
	}

	// brute-force protection
	f2b, err := r.run(8*time.Second, "fail2ban-client", "status", "sshd")
	switch {
	case err == nil:
		out = append(out, ck(s, "f2b", "pass", "fail2ban protects SSH", "", "", lines(f2b)...).cmd("sudo fail2ban-client status sshd"))
	case activeUnit(r, "crowdsec.service") || activeUnit(r, "sshguard.service"):
		out = append(out, ck(s, "f2b", "pass", "Brute-force protection is running", "CrowdSec or sshguard is active.", ""))
	case public:
		out = append(out, ck(s, "f2b", "warn", "No brute-force protection on a reachable SSH port", "fail2ban/CrowdSec/sshguard aren't running.", "sudo apt install fail2ban (the default jail covers sshd)."))
	default:
		out = append(out, ck(s, "f2b", "info", "No fail2ban", "Lower priority because SSH isn't reachable from everywhere.", ""))
	}
	return out
}

func activeUnit(r *rctx, unit string) bool {
	o, _ := r.run(4*time.Second, "systemctl", "is-active", unit)
	return strings.TrimSpace(o) == "active"
}

// ═════════ 3. What is running? ═════════

var reMiner = regexp.MustCompile(`(?i)xmrig|minerd|cpuminer|kdevtmpfsi|kinsing|ethminer|nbminer|t-rex|lolminer|xmr-stak|\bcryptonight`)
var critUnits = regexp.MustCompile(`^(ssh|sshd|ufw|fail2ban|unattended-upgrades|apt-daily-upgrade|rsyslog|systemd-journald|apparmor|auditd|firewalld|nftables|crowdsec|systemd-timesyncd|chrony)\.(service|timer)$`)

func secRunning(r *rctx) []Check {
	const s = "running"
	var out []Check
	if !r.darwin {
		failed := failedUnits()
		var crit []string
		for _, u := range failed {
			if critUnits.MatchString(u) {
				crit = append(crit, u)
			}
		}
		switch {
		case len(crit) > 0:
			out = append(out, ck(s, "failed", "fail", "Security-relevant units have failed", strings.Join(crit, ", ")+" failed. Logging, updates, firewall or SSH protection may be off.", "systemctl status UNIT; journalctl -u UNIT -b", failed...).cmd("systemctl --failed"))
		case len(failed) > 0:
			out = append(out, ck(s, "failed", "warn", plural(len(failed), "failed unit"), "Each should be understood: fixed, disabled, or removed.", "systemctl status UNIT", failed...).cmd("systemctl --failed"))
		default:
			out = append(out, ck(s, "failed", "pass", "No failed units", "", "").cmd("systemctl --failed"))
		}
		if o, err := r.run(8*time.Second, "systemctl", "list-units", "--type=service", "--state=running", "--plain", "--no-legend", "--no-pager"); err == nil {
			var names []string
			for _, l := range lines(o) {
				if f := strings.Fields(l); len(f) > 0 {
					names = append(names, strings.TrimSuffix(f[0], ".service"))
				}
			}
			out = append(out, ck(s, "services", "info", plural(len(names), "running service"), "They should match what this server is for. Look out for databases, admin panels, file sharing and debug servers you forgot.", "", strings.Join(names, "  ")).cmd("systemctl list-units --type=service --state=running"))
		}
	}

	// suspicious processes
	var sus, deleted []string
	if ents, err := os.ReadDir("/proc"); err == nil {
		for _, e := range ents {
			pid, err := strconv.Atoi(e.Name())
			if err != nil || pid == os.Getpid() {
				continue
			}
			exe, err := os.Readlink("/proc/" + e.Name() + "/exe")
			if err != nil {
				continue
			}
			comm := procName(pid)
			cmd := readCmdline(pid)
			switch {
			case strings.HasPrefix(exe, "/tmp/") || strings.HasPrefix(exe, "/dev/shm/") || strings.HasPrefix(exe, "/var/tmp/"):
				sus = append(sus, fmt.Sprintf("pid %d  %s  runs from %s", pid, comm, exe))
			case reMiner.MatchString(comm) || reMiner.MatchString(cmd):
				sus = append(sus, fmt.Sprintf("pid %d  %s  looks like a crypto-miner: %s", pid, comm, clip(cmd, 120)))
			case strings.HasSuffix(exe, " (deleted)") && !strings.Contains(exe, "memfd:"):
				deleted = append(deleted, fmt.Sprintf("pid %d  %s  %s", pid, comm, exe))
			}
		}
	}
	if len(sus) > 0 {
		out = append(out, ck(s, "sus", "fail", "Suspicious processes", "Binaries running from temp directories or with miner-like names are classic signs of compromise.", "Preserve evidence (ls -l /proc/PID/exe, cat /proc/PID/cmdline), isolate the box, then investigate.", sus...))
	} else if !r.darwin {
		out = append(out, ck(s, "sus", "pass", "No processes running from /tmp or /dev/shm", "No miner-like process names either.", ""))
	}
	if len(deleted) > 0 {
		out = append(out, ck(s, "deleted", "info", "Processes running deleted binaries", "Usually a service that hasn't restarted since an upgrade (restart it to load the patched binary); occasionally malware that deleted itself.", "sudo needrestart, or restart the listed services.", deleted...))
	}

	args := []string{"-eo", "pid,ppid,user,%cpu,%mem,comm", "--sort=-%cpu"}
	if r.darwin {
		args = []string{"-Ao", "pid,ppid,user,%cpu,%mem,comm", "-r"}
	}
	if o, err := r.run(5*time.Second, "ps", args...); err == nil {
		self := strconv.Itoa(os.Getpid())
		var ls []string
		for i, l := range lines(o) {
			f := strings.Fields(l)
			if i > 0 && len(f) >= 2 && (f[0] == self || f[1] == self) {
				continue // iseall and the commands this report is running right now
			}
			ls = append(ls, l)
			if len(ls) == 11 {
				break
			}
		}
		st, d := "info", "The heaviest processes should all be known."
		for _, l := range ls[1:] {
			f := strings.Fields(l)
			if len(f) >= 6 {
				if c, _ := strconv.ParseFloat(f[3], 64); c > 80 {
					st, d = "warn", fmt.Sprintf("%s (pid %s) is using %.0f%% CPU. Make sure that's expected.", f[5], f[0], c)
					break
				}
			}
		}
		out = append(out, ck(s, "top", st, "Top processes by CPU", d, "", ls...).cmd("ps aux --sort=-%cpu | head -20"))
	}
	var orphans []string
	for _, l := range r.listeners() {
		if l.PID == 0 && l.Proc == "" && l.Scope != "local" {
			orphans = append(orphans, fmt.Sprintf("%s/%d on %s", l.Proto, l.Port, strings.Join(l.Addrs, ", ")))
		}
	}
	if len(orphans) > 0 {
		d := "Kernel sockets (WireGuard, NFS) have no process. Anything else needs explaining."
		if !r.darwin && os.Geteuid() != 0 {
			d = "iseall isn't running as root, so it can't see who owns other users' sockets."
		}
		out = append(out, ck(s, "orphans", "info", "Listeners with no visible owner", d, "sudo ss -tulnp", orphans...))
	}
	return out
}

func readCmdline(pid int) string {
	b, _ := os.ReadFile("/proc/" + strconv.Itoa(pid) + "/cmdline")
	return strings.TrimSpace(strings.ReplaceAll(string(b), "\x00", " "))
}

// ═════════ 4. Open ports, internal view ═════════

func portLine(l listener) string {
	who := firstNonEmpty(l.Ctr, l.Proc, "unknown")
	svc := ""
	if l.Svc != "" {
		svc = " (" + l.Svc + ")"
	}
	fw := ""
	if l.FW != "" {
		fw = "  firewall: " + l.FW
	}
	return fmt.Sprintf("%s/%d%s  %s  on %s%s", l.Proto, l.Port, svc, who, strings.Join(l.Addrs, ", "), fw)
}

func secPorts(r *rctx) []Check {
	const s = "ports"
	var out []Check
	ls := r.listeners()
	inv := rstore.inventory()
	var crit, warnL, unrev, pub, udpPub []string
	reviewed := 0
	for _, l := range ls {
		note := ""
		if len(l.Notes) > 0 {
			note = " — " + l.Notes[0]
		}
		switch l.Risk {
		case "crit":
			crit = append(crit, portLine(l)+note)
		case "warn":
			if _, ok := inv[invKey(l)]; !ok && len(l.Notes) == 1 && strings.HasPrefix(l.Notes[0], "No recorded") {
				unrev = append(unrev, portLine(l))
			} else {
				warnL = append(warnL, portLine(l)+note)
			}
		}
		if _, ok := inv[invKey(l)]; ok {
			reviewed++
		}
		if l.Scope == "public" {
			pub = append(pub, portLine(l))
			if l.Proto == "udp" {
				udpPub = append(udpPub, portLine(l))
			}
		}
	}
	if len(crit) > 0 {
		out = append(out, ck(s, "risky", "fail", plural(len(crit), "dangerous exposure"), "Databases, caches, admin panels and remote-control ports should never be reachable from outside.", "Bind the service to 127.0.0.1 (or the Tailscale IP), or block the port in the firewall.", crit...).cmd("sudo ss -tulnp"))
	} else {
		out = append(out, ck(s, "risky", "pass", "No dangerous ports exposed", "No database, cache, Docker API or remote-desktop port is reachable from the network.", "").cmd("sudo ss -tulnp"))
	}
	if len(warnL) > 0 {
		out = append(out, ck(s, "wide", "warn", "Ports exposed wider than they should be", "", "Prefer private binds: 127.0.0.1 for things behind a proxy, the Tailscale IP for VPN-only tools.", warnL...))
	}
	if len(unrev) > 0 {
		out = append(out, ck(s, "unreviewed", "warn", plural(len(unrev), "network port")+" with no recorded reason", "Every open port needs a reason, an owner and an intended audience (local, LAN, tailnet or public). Record them on the Ports map; future reports then catch drift.", "Open Ports → Map and click each port.", unrev...))
	} else {
		out = append(out, ck(s, "unreviewed", "pass", "Every network port is accounted for", fmt.Sprintf("%d ports have a recorded reason and audience.", reviewed), ""))
	}
	all := make([]string, 0, len(ls))
	for _, l := range ls {
		all = append(all, fmt.Sprintf("%-8s %s", l.Scope, portLine(l)))
	}
	out = append(out, ck(s, "listeners", "info", fmt.Sprintf("%d listeners, %d on every interface", len(ls), len(pub)),
		"0.0.0.0 / [::] means every interface: reachable from the LAN, and from the internet if a router forward or public IP exists. 127.0.0.1 is this machine only; 100.x is usually Tailscale.", "", all...).cmd("sudo ss -tulnp"))
	if len(udpPub) > 0 {
		out = append(out, ck(s, "udp", "info", "UDP services on every interface", "UDP is easy to forget: DNS, SNMP, NTP, mDNS, WireGuard and game servers can be exposed when TCP looks clean.", "", udpPub...).cmd("sudo ss -ulnp"))
	}
	if r.mode != "daily" {
		_, conns, _ := portSnapshot()
		byIP := map[string]int{}
		for _, c := range conns {
			if c.State == "ESTABLISHED" && !net.ParseIP(c.Remote).IsLoopback() {
				byIP[fmt.Sprintf("%s → %s:%d", firstNonEmpty(c.Proc, "?"), c.Remote, c.RPort)]++
			}
		}
		var ev []string
		for k, n := range byIP {
			ev = append(ev, fmt.Sprintf("%3d× %s", n, k))
		}
		sort.Sort(sort.Reverse(sort.StringSlice(ev)))
		out = append(out, ck(s, "estab", "info", plural(len(byIP), "distinct established connection"), "Outbound connections to addresses you don't recognise deserve a look.", "", ev...).cmd("sudo ss -tnp state established"))
	}
	return out
}

// ═════════ 5. Open ports, external view ═════════

func secExternal(r *rctx) []Check {
	const s = "external"
	if r.target == "" {
		return []Check{ck(s, "none", "manual", "External scan not run", "Give a domain or public IP you own and tick the authorization box to scan it. For the real outside view, also run these from another network (e.g. a phone hotspot):", "",
			"nmap -Pn -sV --top-ports 1000 YOUR_DOMAIN_OR_PUBLIC_IP", "nmap -Pn -p- -sV YOUR_DOMAIN_OR_PUBLIC_IP", "sudo nmap -Pn -sU --top-ports 100 YOUR_DOMAIN_OR_PUBLIC_IP")}
	}
	var out []Check
	host := strings.Trim(r.target, "[]")
	var ips []net.IP
	if ip := net.ParseIP(host); ip != nil {
		ips = []net.IP{ip}
	} else {
		res, err := net.DefaultResolver.LookupIP(r.ctx, "ip", host)
		if err != nil || len(res) == 0 {
			return []Check{ck(s, "dns", "fail", "Couldn't resolve "+host, fmt.Sprint(err), "Check the DNS record.")}
		}
		ips = res
	}
	var ipEv []string
	self := false
	private := false
	own := map[string]bool{}
	for _, a := range hostIPsAll() {
		own[a] = true
	}
	for _, ip := range ips {
		ipEv = append(ipEv, ip.String())
		if own[ip.String()] {
			self = true
		}
		if ip.IsPrivate() || ip.IsLoopback() || tsV4.Contains(ip) {
			private = true
		}
	}
	vantage := "This scan runs from the server itself. With NAT, many routers loop it back internally, so it shows what the host firewall allows rather than what the internet sees."
	if self {
		vantage = "The target is one of this machine's own addresses: this tests binding and the host firewall, not your router or cloud firewall."
	}
	if private {
		vantage += " The target resolves to a private address, so this is not an internet view."
	}
	out = append(out, ck(s, "target", "info", "Scanning "+host, vantage+" Confirm from another network for the real outside view.", "", ipEv...))

	// ports to probe: everything listening, everything recorded, the usual suspects
	ports := map[int]bool{22: true, 80: true, 443: true}
	for p := range riskyPorts {
		ports[p] = true
	}
	for _, l := range r.listeners() {
		if l.Proto == "tcp" {
			ports[l.Port] = true
		}
	}
	inv := rstore.inventory()
	expect := map[int]bool{}
	for k, e := range inv {
		if strings.HasPrefix(k, "tcp/") {
			n, _ := strconv.Atoi(k[4:])
			ports[n] = true
			if e.Audience == "public" {
				expect[n] = true
			}
		}
	}
	ip := ips[0]
	for _, x := range ips {
		if x.To4() != nil {
			ip = x
			break
		}
	}
	open := connectScan(r, ip, ports)
	var unexpected, ok []string
	for _, p := range open {
		line := fmt.Sprintf("%d/tcp open  %s", p, wellKnown[p])
		if expect[p] {
			ok = append(ok, line)
		} else {
			unexpected = append(unexpected, line)
		}
	}
	switch {
	case len(open) == 0:
		out = append(out, ck(s, "tcp", "pass", "No probed TCP port answered", fmt.Sprintf("%d ports probed on %s.", len(ports), ip), ""))
	case len(unexpected) > 0:
		st := "warn"
		for _, p := range open {
			if riskyPorts[p] != "" && !expect[p] {
				st = "fail"
			}
		}
		out = append(out, ck(s, "tcp", st, plural(len(unexpected), "reachable port")+" not marked public", fmt.Sprintf("These answered on %s but aren't recorded with audience \"public\" on the Ports map.", ip), "Close them, or record why they're public.", append(unexpected, ok...)...).cmd("nmap -Pn --top-ports 1000 "+host))
	default:
		out = append(out, ck(s, "tcp", "pass", "Reachable ports match the inventory", "Only ports you marked public answered.", "", ok...).cmd("nmap -Pn --top-ports 1000 "+host))
	}

	if has("nmap") {
		args := []string{"-Pn", "-sV", "-T4", "--top-ports", "1000", "-oG", "-", host}
		limit := 4 * time.Minute
		label := "nmap top-1000 TCP"
		if r.mode == "quarterly" || r.mode == "initial" {
			args = []string{"-Pn", "-sV", "-T4", "-p-", "-oG", "-", host}
			limit = 9 * time.Minute
			label = "nmap full TCP (all 65535 ports)"
		}
		var wg sync.WaitGroup
		var tcpOut, udpOut string
		var tcpErr, udpErr error
		wg.Add(1)
		go func() { defer wg.Done(); tcpOut, tcpErr = r.run(limit, "nmap", args...) }()
		if (r.mode == "quarterly" || r.mode == "initial") && os.Geteuid() == 0 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				udpOut, udpErr = r.run(6*time.Minute, "nmap", "-Pn", "-sU", "-T4", "--top-ports", "100", "--open", "-oG", "-", host)
			}()
		}
		wg.Wait()
		out = append(out, nmapCheck(s, "nmap", label, tcpOut, tcpErr, expect, "tcp"))
		if udpOut != "" || udpErr != nil {
			out = append(out, nmapCheck(s, "nmapu", "nmap top-100 UDP", udpOut, udpErr, nil, "udp"))
		}
	} else {
		out = append(out, ck(s, "nmap", "info", "nmap not installed", "The quick connect-scan above covered listening and well-known ports. Install nmap for service banners and full-range scans.", "sudo apt install nmap"))
	}
	return out
}

var reGrepPort = regexp.MustCompile(`(\d+)/(open|open\|filtered)/(tcp|udp)//([^/]*)//([^/]*)/`)

func nmapCheck(sec, id, label, out string, err error, expect map[int]bool, proto string) Check {
	if err != nil && !strings.Contains(out, "Ports:") {
		return ck(sec, id, "skip", label+" didn't finish", fmt.Sprint(err), "", lines(out)...)
	}
	var ev []string
	st := "pass"
	for _, m := range reGrepPort.FindAllStringSubmatch(out, -1) {
		p, _ := strconv.Atoi(m[1])
		line := fmt.Sprintf("%s/%s %s  %s %s", m[1], m[3], m[2], m[4], strings.TrimSpace(m[5]))
		if proto == "tcp" && !expect[p] {
			st = worst(st, "warn")
			line += "  ← not marked public"
		}
		if proto == "udp" && m[2] == "open" && riskyUDP[p] != "" {
			st = worst(st, "warn")
		}
		ev = append(ev, line)
	}
	d := "Open ports and the service banners nmap saw. Banners should be versions you expect."
	if len(ev) == 0 {
		d = "Nothing answered."
	}
	return ck(sec, id, st, label, d, "", ev...).cmd("nmap " + label)
}

func connectScan(r *rctx, ip net.IP, ports map[int]bool) []int {
	var mu sync.Mutex
	var open []int
	sem := make(chan struct{}, 64)
	var wg sync.WaitGroup
	for p := range ports {
		wg.Add(1)
		sem <- struct{}{}
		go func(p int) {
			defer wg.Done()
			defer func() { <-sem }()
			d := net.Dialer{Timeout: 1500 * time.Millisecond}
			c, err := d.DialContext(r.ctx, "tcp", net.JoinHostPort(ip.String(), strconv.Itoa(p)))
			if err == nil {
				c.Close()
				mu.Lock()
				open = append(open, p)
				mu.Unlock()
			}
		}(p)
	}
	wg.Wait()
	sort.Ints(open)
	return open
}

func hostIPsAll() []string {
	var out []string
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		if ipn, ok := a.(*net.IPNet); ok {
			out = append(out, ipn.IP.String())
		}
	}
	return out
}

// ═════════ 6. Firewall ═════════

func secFirewall(r *rctx) []Check {
	const s = "firewall"
	var out []Check
	fw := r.fw()
	pubCount := 0
	for _, l := range r.listeners() {
		if l.Scope == "public" {
			pubCount++
		}
	}
	switch fw.Kind {
	case "unknown":
		return []Check{ck(s, "active", "skip", "Firewall state unknown", "Reading firewall rules needs root. Run iseall as a system service (sudo ./install.sh).", "")}
	case "none":
		st := "warn"
		if pubCount > 1 {
			st = "fail"
		}
		out = append(out, ck(s, "active", st, "No host firewall is active", fmt.Sprintf("%d services listen on every interface with nothing filtering them. A forgotten port-forward or a new service is instantly exposed.", pubCount),
			"sudo apt install ufw && sudo ufw default deny incoming && sudo ufw allow OpenSSH && sudo ufw enable  (keep a second session open first)").cmd("sudo ufw status verbose; sudo nft list ruleset"))
	case "macos":
		if fw.Active {
			out = append(out, ck(s, "active", "pass", "macOS application firewall is on", fw.Note, "", lines(fw.Raw)...))
		} else {
			out = append(out, ck(s, "active", "warn", "macOS application firewall is off", "", "System Settings → Network → Firewall → On.", lines(fw.Raw)...))
		}
		return out
	default:
		out = append(out, ck(s, "active", "pass", fw.Kind+" is active", "", "", capLines(lines(fw.Raw), 50)...).cmd(map[string]string{"ufw": "sudo ufw status verbose", "nftables": "sudo nft list ruleset", "iptables": "sudo iptables -S", "firewalld": "sudo firewall-cmd --list-all"}[fw.Kind]))
	}
	switch fw.DefaultIn {
	case "deny", "reject", "drop":
		out = append(out, ck(s, "default", "pass", "Default incoming policy: "+fw.DefaultIn, "Anything not explicitly allowed is blocked.", ""))
	case "allow", "accept":
		out = append(out, ck(s, "default", "fail", "Default incoming policy allows everything", "The firewall only blocks what's explicitly denied, so new services are exposed by default.", "sudo ufw default deny incoming"))
	case "":
		out = append(out, ck(s, "default", "info", "Default incoming policy unknown", "Couldn't read it from "+fw.Kind+".", ""))
	}
	if fw.Kind == "ufw" {
		var anyRisk, noComment []string
		for _, rl := range fw.Rules {
			if rl.Allow && rl.Anyone {
				for _, p := range rl.Ports {
					for port := p[0]; port <= p[1] && port-p[0] < 2000; port++ {
						if riskyPorts[port] != "" {
							anyRisk = append(anyRisk, rl.Raw)
							break
						}
					}
				}
			}
			if rl.Comment == "" {
				noComment = append(noComment, rl.Raw)
			}
		}
		if len(anyRisk) > 0 {
			out = append(out, ck(s, "anyrisk", "fail", "Firewall allows admin/database ports from anywhere", "", "Restrict them by source (e.g. from 192.168.1.0/24 or in on tailscale0) or delete the rule.", anyRisk...))
		}
		if len(noComment) > 0 && len(noComment) == len(fw.Rules) {
			out = append(out, ck(s, "comments", "info", "Firewall rules have no comments", "Comments make stale rules easy to spot later.", "sudo ufw allow 443/tcp comment 'nginx public'", noComment...))
		}
		if fw.IPv6 == "no" {
			out = append(out, ck(s, "v6", "warn", "ufw doesn't filter IPv6", "IPV6=no in /etc/default/ufw: IPv6 traffic bypasses your rules.", "Set IPV6=yes and run sudo ufw reload."))
		}
		var bypass []string
		for _, l := range r.listeners() {
			if l.FW == "bypass" {
				bypass = append(bypass, portLine(l))
			}
		}
		if len(bypass) > 0 {
			out = append(out, ck(s, "docker", "warn", "Docker-published ports bypass ufw", "Docker inserts its own iptables rules ahead of ufw, so these are reachable even without a ufw allow rule.", "Publish as 127.0.0.1:HOST:CONTAINER, or use the DOCKER-USER chain.", bypass...))
		}
	}
	out = append(out, ck(s, "layers", "manual", "Check the layers iseall can't see", "Router port-forwards, cloud security groups, reverse-proxy rules and VPN ACLs. Each should be no wider than the host firewall.", ""))
	return out
}

// ═════════ 7. Docker ═════════

type dInspect struct {
	Name       string
	HostConfig struct {
		Privileged  bool
		NetworkMode string
		CapAdd      []string
	}
	Mounts []struct {
		Source      string
		Destination string
	}
	Config struct{ Image string }
}

func secDocker(r *rctx) []Check {
	const s = "docker"
	list, err := containers(0)
	if err != nil {
		return []Check{skip(s, "none", "Docker", "Docker isn't installed or its socket isn't reachable.")}
	}
	var out []Check
	var table, dbPub, widePub, priv, hostNet, sock, exited []string
	type img struct {
		Id      string
		Created int64
	}
	var imgs []img
	dockerJSON(r.ctx, "GET", "/images/json", nil, &imgs)
	imgAge := map[string]int64{}
	for _, i := range imgs {
		imgAge[i.Id] = i.Created
	}
	var old []string
	for _, c := range list {
		var ports []string
		published := false
		for _, p := range c.Ports {
			if p.PublicPort == 0 {
				continue
			}
			published = true
			ports = append(ports, fmt.Sprintf("%s:%d->%d/%s", p.IP, p.PublicPort, p.PrivatePort, p.Type))
			wide := p.IP == "0.0.0.0" || p.IP == "::" || p.IP == ""
			if wide && riskyPorts[p.PrivatePort] != "" {
				dbPub = append(dbPub, fmt.Sprintf("%s  %s:%d -> %d (%s)", c.name(), p.IP, p.PublicPort, p.PrivatePort, riskyPorts[p.PrivatePort]))
			} else if wide && p.IP != "::" {
				widePub = append(widePub, fmt.Sprintf("%s  0.0.0.0:%d -> %d", c.name(), p.PublicPort, p.PrivatePort))
			}
		}
		table = append(table, fmt.Sprintf("%-24s %-34s %-10s %s", clip(c.name(), 24), clip(c.Image, 34), c.State, strings.Join(dedupe(ports), " ")))
		if c.State == "exited" || c.State == "dead" || c.State == "created" {
			exited = append(exited, c.name()+"  "+c.Status)
		}
		if c.State == "running" {
			if t, ok := imgAge[c.ImageID]; ok && time.Since(time.Unix(t, 0)) > 120*24*time.Hour {
				old = append(old, fmt.Sprintf("%s  %s  built %d days ago", c.name(), c.Image, int(time.Since(time.Unix(t, 0)).Hours()/24)))
			}
		}
		var in dInspect
		if dockerJSON(r.ctx, "GET", "/containers/"+c.ID+"/json", nil, &in) == nil {
			if in.HostConfig.Privileged {
				priv = append(priv, c.name())
			}
			if in.HostConfig.NetworkMode == "host" {
				hostNet = append(hostNet, c.name())
			}
			for _, m := range in.Mounts {
				if strings.HasSuffix(m.Source, "docker.sock") {
					l := c.name()
					if published {
						l += "  (also publishes ports: web-facing)"
					}
					sock = append(sock, l)
				}
			}
		}
	}
	out = append(out, ck(s, "list", "info", plural(len(list), "container"), "Every container should be known and wanted.", "", table...).cmd("docker ps -a --format 'table {{.Names}}\\t{{.Image}}\\t{{.Ports}}\\t{{.Status}}'"))
	if len(dbPub) > 0 {
		out = append(out, ck(s, "dbpub", "fail", "Databases/admin ports published on every interface", "", `Change "5432:5432" to "127.0.0.1:5432:5432" in compose.`, dbPub...))
	}
	if len(widePub) > 0 {
		out = append(out, ck(s, "widepub", "warn", plural(len(widePub), "port")+" published on 0.0.0.0", `Compose "8080:80" publishes on every interface and bypasses ufw. If a reverse proxy or VPN is the entry point, use "127.0.0.1:8080:80".`, "", widePub...))
	} else if len(dbPub) == 0 {
		out = append(out, ck(s, "widepub", "pass", "Published ports are bound narrowly", "", ""))
	}
	if len(priv) > 0 {
		out = append(out, ck(s, "priv", "warn", "Privileged containers", "--privileged gives a container full access to the host. Only use it when truly required.", "", priv...))
	}
	if len(sock) > 0 {
		st := "warn"
		for _, l := range sock {
			if strings.Contains(l, "web-facing") {
				st = "fail"
			}
		}
		out = append(out, ck(s, "sock", st, "Docker socket mounted into containers", "Access to /var/run/docker.sock is root on the host. Dangerous in anything reachable from the network.", "Use a socket proxy with read-only access, or remove the mount.", sock...))
	}
	if len(hostNet) > 0 {
		out = append(out, ck(s, "hostnet", "info", "Containers on the host network", "Their ports aren't isolated or remapped: they listen directly on the host.", "", hostNet...))
	}
	if len(old) > 0 {
		out = append(out, ck(s, "age", "warn", plural(len(old), "running image")+" older than 4 months", `"latest" images that are never pulled are never patched.`, "docker compose pull && docker compose up -d (Docker page → stack → Update)", old...).cmd("docker images --format 'table {{.Repository}}\\t{{.Tag}}\\t{{.CreatedSince}}'"))
	}
	if len(exited) > 0 {
		out = append(out, ck(s, "exited", "info", plural(len(exited), "stopped container"), "Abandoned containers keep old images and secrets around.", "docker rm NAME", exited...))
	}
	return out
}

// ═════════ 8. Updates ═════════

func secUpdates(r *rctx) []Check {
	const s = "updates"
	var out []Check
	switch {
	case r.darwin:
		o, err := r.run(90*time.Second, "softwareupdate", "-l")
		var labels []string
		for _, l := range lines(o) {
			if strings.HasPrefix(strings.TrimSpace(l), "* Label:") {
				labels = append(labels, strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(l), "* Label:")))
			}
		}
		switch {
		case err != nil && len(labels) == 0 && !strings.Contains(o, "No new software"):
			out = append(out, ck(s, "mac", "skip", "Couldn't check for macOS updates", fmt.Sprint(err), "", lines(o)...))
		case len(labels) > 0:
			out = append(out, ck(s, "mac", "warn", plural(len(labels), "macOS update")+" available", "", "System Settings → General → Software Update", labels...).cmd("softwareupdate -l"))
		default:
			out = append(out, ck(s, "mac", "pass", "macOS is up to date", "", "").cmd("softwareupdate -l"))
		}
	case has("apt"):
		a := readApt(r.ctx)
		var secPk, other, all []string
		for _, p := range a.Packages {
			line := fmt.Sprintf("%v  %v", p["name"], p["version"])
			all = append(all, line)
			if p["security"] == true {
				secPk = append(secPk, line)
			} else {
				other = append(other, line)
			}
		}
		age := time.Duration(a.ListsAge) * time.Second
		stale := ""
		if age > 7*24*time.Hour {
			stale = fmt.Sprintf(" Package lists are %d days old, so this may be understated.", int(age.Hours()/24))
		}
		switch {
		case a.Err != "":
			out = append(out, ck(s, "apt", "skip", "Couldn't list package updates", a.Err+". Pending updates are unknown, not zero.", "").cmd("apt list --upgradable"))
		case len(secPk) > 0:
			out = append(out, ck(s, "apt", "fail", plural(len(secPk), "security update")+" pending", fmt.Sprintf("%d upgradable in total.%s", len(all), stale), "sudo apt update && sudo apt upgrade", append(append(append([]string{"# security"}, secPk...), "# other"), other...)...).cmd("apt list --upgradable"))
		case len(all) > 0:
			out = append(out, ck(s, "apt", "warn", plural(len(all), "package update")+" pending", "None are flagged security."+stale, "sudo apt update && sudo apt upgrade", all...).cmd("apt list --upgradable"))
		default:
			out = append(out, ck(s, "apt", "pass", "All packages up to date", strings.TrimSpace("Nothing upgradable."+stale), "").cmd("apt list --upgradable"))
		}
		if stale != "" {
			out = append(out, ck(s, "lists", "warn", "apt hasn't refreshed in a while", fmt.Sprintf("Last refresh %d days ago. Nothing is refreshing package lists automatically.", int(age.Hours()/24)), "sudo apt update; enable unattended-upgrades"))
		}
		uu, _ := os.ReadFile("/etc/apt/apt.conf.d/20auto-upgrades")
		if regexp.MustCompile(`Unattended-Upgrade\s+"1"`).Match(uu) {
			out = append(out, ck(s, "auto", "pass", "Automatic security updates are on", "unattended-upgrades is enabled.", "").cmd("systemctl status unattended-upgrades"))
		} else {
			out = append(out, ck(s, "auto", "warn", "Automatic security updates are off", "Patches only land when someone remembers.", "sudo apt install unattended-upgrades && sudo dpkg-reconfigure -plow unattended-upgrades"))
		}
		if a.RebootRequired {
			pk, _ := os.ReadFile("/var/run/reboot-required.pkgs")
			out = append(out, ck(s, "reboot", "warn", "Reboot required", "Installed updates (often the kernel) don't take effect until a reboot.", "Reboot in a quiet window.", lines(string(pk))...).cmd("ls -l /var/run/reboot-required"))
		}
	case has("dnf"):
		o, err := r.run(90*time.Second, "dnf", "-q", "check-update")
		var pk []string
		for _, l := range lines(o) {
			if f := strings.Fields(l); len(f) == 3 && strings.Contains(f[0], ".") {
				pk = append(pk, l)
			}
		}
		so, _ := r.run(90*time.Second, "dnf", "-q", "updateinfo", "list", "security")
		sec := lines(so)
		switch {
		case len(sec) > 0:
			out = append(out, ck(s, "dnf", "fail", plural(len(sec), "security advisory")+" pending", "", "sudo dnf upgrade --security", sec...).cmd("dnf updateinfo list security"))
		case len(pk) > 0:
			out = append(out, ck(s, "dnf", "warn", plural(len(pk), "package update")+" pending", "", "sudo dnf upgrade", pk...).cmd("dnf check-update"))
		case err == nil || strings.TrimSpace(o) == "":
			out = append(out, ck(s, "dnf", "pass", "All packages up to date", "", "").cmd("dnf check-update"))
		}
		if activeUnit(r, "dnf-automatic.timer") || activeUnit(r, "dnf-automatic-install.timer") {
			out = append(out, ck(s, "auto", "pass", "dnf-automatic is enabled", "", ""))
		} else {
			out = append(out, ck(s, "auto", "warn", "Automatic updates are off", "", "sudo dnf install dnf-automatic && sudo systemctl enable --now dnf-automatic-install.timer"))
		}
	default:
		out = append(out, skip(s, "pm", "Package updates", "No supported package manager (apt, dnf) found."))
	}
	if o, err := r.run(30*time.Second, "snap", "refresh", "--list"); err == nil && !strings.Contains(o, "All snaps up to date") && len(lines(o)) > 1 {
		out = append(out, ck(s, "snap", "info", "Snap updates available", "", "sudo snap refresh", lines(o)...).cmd("snap refresh --list"))
	}
	out = append(out, ck(s, "other", "manual", "Patch what the OS doesn't", "Docker images, language packages (npm/pip), WordPress/plugins, the reverse proxy, and router firmware all need their own updates.", ""))
	return out
}

// ═════════ 9. Cron, timers, persistence ═════════

var reSuspicious = regexp.MustCompile(`(?i)(curl|wget)[^|;&]*\|\s*(sudo\s+)?(ba|z|da|k)?sh\b|base64\s+(-d|--decode)|/dev/tcp/|\bnc(at)?\b[^|;]*\s-[ec]\s|bash\s+-i\s*>&|(^|[\s'"=])/(tmp|dev/shm|var/tmp)/\S|python[23]?\s+-c\s+.*socket|perl\s+-e\s+.*socket|xmrig|kdevtmpfsi|kinsing|chmod\s+\+?7?77`)

func secCron(r *rctx) []Check {
	const s = "cron"
	if r.darwin {
		return []Check{skip(s, "darwin", "Cron and systemd timers", "Linux scheduling only. On macOS review launchd: ls ~/Library/LaunchAgents /Library/LaunchAgents /Library/LaunchDaemons.")}
	}
	var out []Check
	jobs := listCron()
	var all, sus []string
	for _, j := range jobs {
		line := fmt.Sprintf("%-10s %-14s %s   (%s)", firstNonEmpty(j.User, "?"), j.Sched, j.Cmd, j.Source)
		all = append(all, line)
		if reSuspicious.MatchString(j.Cmd) {
			sus = append(sus, line)
		}
	}
	for _, d := range []string{"/etc/cron.hourly", "/etc/cron.daily", "/etc/cron.weekly", "/etc/cron.monthly"} {
		if ents, err := os.ReadDir(d); err == nil {
			var n []string
			for _, e := range ents {
				if !strings.HasPrefix(e.Name(), ".") {
					n = append(n, e.Name())
				}
			}
			if len(n) > 0 {
				all = append(all, d+": "+strings.Join(n, " "))
			}
		}
	}
	if len(sus) > 0 {
		out = append(out, ck(s, "sus", "fail", "Suspicious scheduled jobs", "curl|bash, base64 blobs, jobs running from /tmp or reverse-shell patterns. Classic persistence.", "Identify who added it before removing; preserve a copy for investigation.", sus...).cmd("sudo crontab -l; grep -R . /etc/crontab /etc/cron.d"))
	}
	out = append(out, ck(s, "jobs", "info", plural(len(jobs), "cron job"), "Every job should have an owner and purpose, and live in an expected path.", "", all...).cmd("crontab -l; sudo crontab -l; ls -la /etc/cron.*"))

	timers := listTimers(r.ctx)
	var tev []string
	hasUpd := false
	for _, t := range timers {
		tev = append(tev, fmt.Sprintf("%-36s %-8s → %s", t.Unit, t.Active, t.Activates))
		if strings.Contains(t.Unit, "apt-daily-upgrade") || strings.Contains(t.Unit, "dnf-automatic") || strings.Contains(t.Unit, "unattended") {
			hasUpd = hasUpd || t.Active == "active"
		}
	}
	st, d := "info", "Timers should match your backups, updates and monitoring."
	if has("apt") && !hasUpd {
		st, d = "warn", "apt-daily-upgrade.timer isn't active, so automatic updates won't run."
	}
	out = append(out, ck(s, "timers", st, plural(len(timers), "systemd timer"), d, "", tev...).cmd("systemctl list-timers --all"))
	if o, err := r.run(5*time.Second, "atq"); err == nil && strings.TrimSpace(o) != "" {
		out = append(out, ck(s, "at", "info", "Pending at jobs", "One-off jobs queued with at.", "atq; at -c JOB", lines(o)...).cmd("atq"))
	}

	// persistence beyond cron: custom units and shell profiles
	var pers []string
	if ents, err := os.ReadDir("/etc/systemd/system"); err == nil {
		for _, e := range ents {
			if !strings.HasSuffix(e.Name(), ".service") || e.Type()&fs.ModeSymlink != 0 {
				continue
			}
			b, _ := os.ReadFile("/etc/systemd/system/" + e.Name())
			for _, l := range strings.Split(string(b), "\n") {
				if strings.HasPrefix(l, "Exec") && reSuspicious.MatchString(l) {
					pers = append(pers, e.Name()+": "+strings.TrimSpace(l))
				}
			}
		}
	}
	profiles := []string{"/etc/profile", "/etc/bash.bashrc", "/etc/rc.local", "/etc/environment"}
	if ents, err := os.ReadDir("/etc/profile.d"); err == nil {
		for _, e := range ents {
			profiles = append(profiles, "/etc/profile.d/"+e.Name())
		}
	}
	for _, p := range r.passwd() {
		if p.interactive() && p.Home != "" && p.Home != "/" {
			for _, f := range []string{".bashrc", ".profile", ".bash_profile", ".zshrc", ".bash_login"} {
				profiles = append(profiles, filepath.Join(p.Home, f))
			}
		}
	}
	for _, f := range profiles {
		b, err := os.ReadFile(f)
		if err != nil || len(b) > 1<<20 {
			continue
		}
		for _, l := range strings.Split(string(b), "\n") {
			if t := strings.TrimSpace(l); t != "" && !strings.HasPrefix(t, "#") && reSuspicious.MatchString(t) {
				pers = append(pers, f+": "+t)
			}
		}
	}
	if len(pers) > 0 {
		out = append(out, ck(s, "persist", "warn", "Suspicious lines in services or shell profiles", "Persistence also hides in systemd units, shell profiles and rc.local. These lines match patterns like curl|sh, /tmp binaries or reverse shells. Some may be legitimate installers.", "Review each line and its origin.", pers...))
	} else {
		out = append(out, ck(s, "persist", "pass", "No suspicious lines in custom units or shell profiles", fmt.Sprintf("Scanned /etc/systemd/system and %d profile files.", len(profiles)), ""))
	}
	return out
}

// ═════════ 10. SELinux / AppArmor ═════════

func secMAC(r *rctx) []Check {
	const s = "mac"
	if r.darwin {
		var out []Check
		if o, err := r.run(5*time.Second, "csrutil", "status"); err == nil {
			st := "pass"
			if !strings.Contains(o, "enabled") {
				st = "warn"
			}
			out = append(out, ck(s, "sip", st, "System Integrity Protection", strings.TrimSpace(o), "").cmd("csrutil status"))
		}
		if o, err := r.run(5*time.Second, "spctl", "--status"); err == nil {
			st := "pass"
			if !strings.Contains(o, "enabled") {
				st = "warn"
			}
			out = append(out, ck(s, "gatekeeper", st, "Gatekeeper", strings.TrimSpace(o), "").cmd("spctl --status"))
		}
		return out
	}
	if o, err := r.run(5*time.Second, "getenforce"); err == nil {
		mode := strings.TrimSpace(o)
		switch mode {
		case "Enforcing":
			c := ck(s, "selinux", "pass", "SELinux is enforcing", "", "").cmd("getenforce; sestatus")
			if a, err := r.run(10*time.Second, "ausearch", "-m", "avc", "--start", "recent"); err == nil && strings.Contains(a, "avc:") {
				n := strings.Count(a, "avc:")
				c = ck(s, "selinux", "warn", "SELinux is enforcing, with recent denials", fmt.Sprintf("%d AVC denials recently. Investigate rather than disabling protection.", n), "audit2why < /var/log/audit/audit.log", lines(a)...)
			}
			return []Check{c}
		default:
			return []Check{ck(s, "selinux", "warn", "SELinux is "+mode, "Without a documented reason, SELinux should be enforcing. Prefer correct labels to turning it off.", "Set SELINUX=enforcing in /etc/selinux/config and relabel.").cmd("getenforce")}
		}
	}
	en, _ := os.ReadFile("/sys/module/apparmor/parameters/enabled")
	if strings.TrimSpace(string(en)) == "Y" {
		b, err := os.ReadFile("/sys/kernel/security/apparmor/profiles")
		enforce, complain := 0, 0
		for _, l := range strings.Split(string(b), "\n") {
			if strings.HasSuffix(l, "(enforce)") {
				enforce++
			} else if strings.HasSuffix(l, "(complain)") {
				complain++
			}
		}
		switch {
		case err != nil:
			return []Check{ck(s, "aa", "info", "AppArmor is enabled", "Couldn't read the profile list (needs root).", "").cmd("sudo aa-status")}
		case enforce > 0:
			return []Check{ck(s, "aa", "pass", "AppArmor is enforcing", fmt.Sprintf("%d profiles enforcing, %d complaining.", enforce, complain), "").cmd("sudo aa-status")}
		default:
			return []Check{ck(s, "aa", "warn", "AppArmor is on but nothing is enforced", fmt.Sprintf("%d profiles loaded in complain mode.", complain), "sudo apt install apparmor-profiles; sudo aa-enforce /etc/apparmor.d/*").cmd("sudo aa-status")}
		}
	}
	return []Check{ck(s, "none", "warn", "No mandatory access control", "Neither SELinux nor AppArmor is active, so a compromised service is limited only by its user's permissions. Common on Raspberry Pi OS and DietPi.",
		"Debian: sudo apt install apparmor apparmor-utils apparmor-profiles, add 'apparmor=1 security=apparmor' to the kernel command line, reboot.").cmd("sudo aa-status; getenforce")}
}

// ═════════ 11. Logs and monitoring ═════════

var reShipper = regexp.MustCompile(`^(promtail|vector|fluent-bit|fluentd|td-agent|alloy|grafana-agent|filebeat|systemd-journal-upload|datadog-agent|newrelic-infra|wazuh-agent|ossec|elastic-agent|otelcol\S*)\.service`)

func secLogs(r *rctx) []Check {
	const s = "logs"
	var out []Check
	if !r.darwin {
		du, _ := r.run(10*time.Second, "journalctl", "--disk-usage")
		if st, err := os.Stat("/var/log/journal"); err == nil && st.IsDir() {
			out = append(out, ck(s, "persist", "pass", "Journal is persistent", strings.TrimSpace(du), "").cmd("journalctl --disk-usage"))
		} else {
			out = append(out, ck(s, "persist", "warn", "Journal is lost on every reboot", "/var/log/journal doesn't exist, so logs live in RAM only (DietPi's default). After a crash or reboot, evidence is gone. "+strings.TrimSpace(du), "sudo mkdir -p /var/log/journal && sudo systemctl restart systemd-journald, or ship logs off-box.").cmd("journalctl --disk-usage"))
		}
		since := []string{"-b"}
		label := "this boot"
		if r.mode != "initial" {
			since, label = []string{"--since", "-24h"}, "the last 24h"
		}
		o, err := r.run(20*time.Second, "journalctl", append([]string{"-p", "err", "-q", "--no-pager", "-o", "short", "-n", "2000"}, since...)...)
		if err == nil || o != "" {
			ls := lines(o)
			st := "info"
			if len(ls) > 200 {
				st = "warn"
			}
			tail := ls
			if len(tail) > 30 {
				tail = tail[len(tail)-30:]
			}
			out = append(out, ck(s, "errors", st, fmt.Sprintf("%d error-level log lines in %s", len(ls), label), "Recurring errors from the same unit usually mean something's broken.", "", tail...).cmd("journalctl -p err "+strings.Join(since, " ")))
		}
		act := r.sshAct()
		if act.OK {
			var ev []string
			for _, x := range act.TopIPs {
				ev = append(ev, fmt.Sprintf("%5d  %s", x.N, x.IP))
			}
			st := "info"
			d := fmt.Sprintf("%d failures from %d addresses.", act.FailTotal, act.FailIPs)
			if act.FailTotal > 200 {
				st = "warn"
				d += " Someone is actively guessing passwords."
			}
			out = append(out, ck(s, "auth", st, "SSH auth failures in 24h", d, "Key-only auth plus fail2ban shuts this down.", ev...).cmd("journalctl -u ssh -u sshd --since '24 hours ago'"))
		}
		ship := false
		var shipEv []string
		if b, err := os.ReadFile("/etc/rsyslog.conf"); err == nil {
			all := string(b)
			if ents, err := os.ReadDir("/etc/rsyslog.d"); err == nil {
				for _, e := range ents {
					x, _ := os.ReadFile("/etc/rsyslog.d/" + e.Name())
					all += "\n" + string(x)
				}
			}
			for _, l := range strings.Split(all, "\n") {
				t := strings.TrimSpace(l)
				if !strings.HasPrefix(t, "#") && (regexp.MustCompile(`\s@@?[\w\[]`).MatchString(t) || strings.Contains(t, "omfwd")) {
					ship = true
					shipEv = append(shipEv, t)
				}
			}
		}
		if o, err := r.run(6*time.Second, "systemctl", "list-units", "--type=service", "--state=running", "--plain", "--no-legend", "--no-pager"); err == nil {
			for _, l := range lines(o) {
				if m := reShipper.FindStringSubmatch(l); m != nil {
					ship = true
					shipEv = append(shipEv, m[1]+" is running")
				}
			}
		}
		if ship {
			out = append(out, ck(s, "offbox", "pass", "Logs are copied off this machine", "", "", shipEv...).cmd("grep -R '@' /etc/rsyslog.conf /etc/rsyslog.d"))
		} else {
			out = append(out, ck(s, "offbox", "warn", "Logs only exist on this machine", "An attacker with root can wipe local logs. Off-box logs and alerts for new users/keys/listeners are high-value.", "Forward with rsyslog (*.* @@logs.example:514), or run promtail/vector/alloy."))
		}
		if _, err := os.Stat("/etc/logrotate.conf"); err == nil {
			out = append(out, ck(s, "rotate", "pass", "logrotate is configured", "", "").cmd("cat /etc/logrotate.conf"))
		}
		if o, err := r.run(15*time.Second, "sh", "-c", "du -sh /var/log/* 2>/dev/null | sort -h | tail -8"); err == nil {
			out = append(out, ck(s, "varlog", "info", "Largest log files", "", "", lines(o)...).cmd("sudo du -sh /var/log/* | sort -h | tail -20"))
		}
		if o, err := r.run(5*time.Second, "timedatectl", "show", "-p", "NTPSynchronized", "--value"); err == nil {
			if strings.TrimSpace(o) == "yes" {
				out = append(out, ck(s, "time", "pass", "Clock is synchronised", "Timestamps across logs can be trusted.", "").cmd("timedatectl"))
			} else {
				out = append(out, ck(s, "time", "warn", "Clock is not NTP-synchronised", "Wrong time breaks TLS and makes logs useless for incident timelines.", "sudo timedatectl set-ntp true").cmd("timedatectl"))
			}
		}
	}
	// disks
	var ev []string
	st := "pass"
	for _, m := range readMounts() {
		if m.Total == 0 {
			continue
		}
		p := float64(m.Used) / float64(m.Total) * 100
		lv := "pass"
		if p >= 85 {
			lv = "fail"
		} else if p >= 80 {
			lv = "warn"
		}
		st = worst(st, lv)
		ev = append(ev, fmt.Sprintf("%5.1f%%  %-24s %s free of %s", p, m.Path, fmtBytes(m.Free), fmtBytes(m.Total)))
	}
	t := map[string]string{"pass": "Disks have headroom", "warn": "A disk is over 80% full", "fail": "A disk is over 85% full"}[st]
	out = append(out, ck(s, "disk", st, t, "A full disk stops logging and can take services down.", "Clean up with the Storage page, or grow the volume.", ev...).cmd("df -h"))
	return out
}

func fmtBytes(b uint64) string {
	const u = 1024
	if b < u {
		return fmt.Sprintf("%d B", b)
	}
	div, exp := uint64(u), 0
	for n := b / u; n >= u; n /= u {
		div *= u
		exp++
	}
	return fmt.Sprintf("%.1f %ciB", float64(b)/float64(div), "KMGTPE"[exp])
}

// ═════════ 12. Filesystem and secret hygiene ═════════

var suidOK = []string{"/usr/bin/", "/usr/sbin/", "/usr/lib/", "/usr/libexec/", "/bin/", "/sbin/", "/lib/", "/snap/", "/usr/local/lib/"}

func secFiles(r *rctx) []Check {
	const s = "files"
	var out []Check
	var pev []string
	pst := "pass"
	for _, f := range []struct {
		p           string
		noOtherRead bool
	}{{"/etc/passwd", false}, {"/etc/shadow", true}, {"/etc/gshadow", true}, {"/etc/sudoers", true}} {
		st, err := os.Stat(f.p)
		if err != nil {
			continue
		}
		m := st.Mode().Perm()
		lv := "pass"
		if m&0002 != 0 || m&0020 != 0 && f.p != "/etc/shadow" && f.p != "/etc/gshadow" {
			lv = "fail"
		}
		if f.noOtherRead && m&0004 != 0 {
			lv = "fail"
		}
		pst = worst(pst, lv)
		pev = append(pev, fmt.Sprintf("%04o  %s", m, f.p))
	}
	if len(pev) > 0 {
		t := map[string]string{"pass": "Account files have safe permissions", "fail": "Account files have unsafe permissions"}[pst]
		out = append(out, ck(s, "perms", pst, t, "/etc/shadow must never be world-readable; none of these should be world-writable.", "sudo chmod 640 /etc/shadow; sudo chmod 644 /etc/passwd; sudo chmod 440 /etc/sudoers", pev...).cmd("stat -c '%a %U:%G %n' /etc/passwd /etc/shadow /etc/sudoers"))
	}

	var wg sync.WaitGroup
	var suid, wwDirs []string
	var suidErr error
	wg.Add(2)
	go func() {
		defer wg.Done()
		o, err := r.run(150*time.Second, "find", "/", "-xdev", "-type", "f", "-perm", "-4000", "-print")
		suidErr = err
		for _, l := range lines(o) {
			if strings.HasPrefix(l, "/") && !strings.HasPrefix(l, "find:") {
				suid = append(suid, l)
			}
		}
	}()
	go func() {
		defer wg.Done()
		o, _ := r.run(150*time.Second, "find", "/", "-xdev", "-type", "d", "-perm", "-0002", "!", "-perm", "-1000", "-print")
		for _, l := range lines(o) {
			if strings.HasPrefix(l, "/") {
				wwDirs = append(wwDirs, l)
			}
		}
	}()
	secrets := scanSecrets(r)
	wg.Wait()

	if suidErr != nil && len(suid) == 0 {
		out = append(out, ck(s, "suid", "skip", "SUID scan didn't finish", fmt.Sprint(suidErr), ""))
	} else {
		sort.Strings(suid)
		r.setSnap(func(sn *snapshot) { sn.SUID = append([]string{}, suid...) })
		suid = dedupe(suid)
		var odd, pkgd []string
		for _, p := range suid {
			okp := false
			for _, pre := range suidOK {
				if strings.HasPrefix(p, pre) {
					okp = true
				}
			}
			if okp {
				continue
			}
			if pkg := ownerPackage(r, p); pkg != "" {
				pkgd = append(pkgd, p+"  (package "+pkg+")")
			} else {
				odd = append(odd, p+"  (not from any package)")
			}
		}
		switch {
		case len(odd) > 0:
			out = append(out, ck(s, "suid", "fail", "Unpackaged SUID binaries outside system paths", "A SUID file runs as its owner (usually root) for anyone. One that no package installed, outside distro paths, is a red flag.", "Find out where it came from; remove the bit with sudo chmod u-s FILE if unknown.", append(append(odd, pkgd...), suid...)...).cmd("find / -xdev -type f -perm -4000"))
		case len(pkgd) > 0:
			out = append(out, ck(s, "suid", "info", fmt.Sprintf("%d SUID binaries; %d outside system paths come from packages", len(suid), len(pkgd)), "Packaged helpers like Chrome's sandbox or VirtualBox are expected if you installed those apps. Future reports flag any new SUID file.", "", append(pkgd, suid...)...).cmd("find / -xdev -type f -perm -4000"))
		default:
			out = append(out, ck(s, "suid", "pass", fmt.Sprintf("%d SUID binaries, all in system paths", len(suid)), "Future reports flag any new one.", "", suid...).cmd("find / -xdev -type f -perm -4000"))
		}
	}
	if len(wwDirs) > 0 {
		out = append(out, ck(s, "ww", "warn", "World-writable directories without the sticky bit", "Anyone can delete or replace other users' files in these.", "chmod o-w DIR, or chmod +t DIR for shared temp dirs.", wwDirs...).cmd("find / -xdev -type d -perm -0002 ! -perm -1000"))
	}
	out = append(out, secrets...)
	return out
}

func scanSecrets(r *rctx) []Check {
	const s = "files"
	skipDirs := map[string]bool{"node_modules": true, ".git": true, ".cache": true, ".npm": true, ".cargo": true, ".rustup": true, "go": true, ".local": true, "site-packages": true, ".venv": true, "venv": true, "proc": true}
	skipPaths := []string{"/etc/ssl/certs", "/etc/ca-certificates", "/etc/pki/ca-trust", "/usr/share"}
	var exposed, groupR, inWeb []string
	n := 0
	deadline := time.Now().Add(60 * time.Second)
	isSecret := func(path, name string) bool {
		switch {
		case name == ".env" || strings.HasPrefix(name, ".env.") && !strings.HasSuffix(name, ".example") && !strings.HasSuffix(name, ".sample"):
			return true
		case name == "id_rsa" || name == "id_ed25519" || name == "id_ecdsa" || name == "id_dsa" || name == ".pgpass" || name == ".netrc":
			return true
		case strings.HasSuffix(name, ".key") || strings.HasSuffix(name, ".pem"):
			f, err := os.Open(path)
			if err != nil {
				return false
			}
			b := make([]byte, 4096)
			k, _ := f.Read(b)
			f.Close()
			return strings.Contains(string(b[:k]), "PRIVATE KEY")
		}
		return false
	}
	for _, root := range []string{"/etc", "/opt", "/srv", "/home", "/root", "/var/www"} {
		filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			n++
			if n > 400000 || time.Now().After(deadline) {
				return filepath.SkipAll
			}
			if d.IsDir() {
				if skipDirs[d.Name()] && p != root {
					return filepath.SkipDir
				}
				for _, sp := range skipPaths {
					if p == sp {
						return filepath.SkipDir
					}
				}
				return nil
			}
			if d.Type()&fs.ModeSymlink != 0 {
				return nil
			}
			name := d.Name()
			if strings.HasPrefix(p, "/var/www/") {
				low := strings.ToLower(name)
				for _, ext := range []string{".sql", ".sql.gz", ".bak", ".zip", ".tar", ".tar.gz", ".tgz", ".old", ".swp"} {
					if strings.HasSuffix(low, ext) {
						inWeb = append(inWeb, p)
					}
				}
			}
			if !isSecret(p, name) {
				return nil
			}
			info, err := d.Info()
			if err != nil {
				return nil
			}
			m := info.Mode().Perm()
			line := fmt.Sprintf("%04o  %s", m, p)
			if m&0004 != 0 {
				exposed = append(exposed, line)
			} else if m&0040 != 0 {
				groupR = append(groupR, line)
			}
			if strings.HasPrefix(p, "/var/www/") {
				inWeb = append(inWeb, p)
			}
			return nil
		})
	}
	var out []Check
	switch {
	case len(exposed) > 0:
		out = append(out, ck(s, "secrets", "fail", plural(len(exposed), "secret file")+" readable by every user", ".env files and private keys should be owner-only. Contents were not read or printed.", "chmod 600 FILE", append(exposed, groupR...)...).cmd("find /etc /opt /srv /home -name '.env' -exec stat -c '%a %U:%G %n' {} \\;"))
	case len(groupR) > 0:
		out = append(out, ck(s, "secrets", "info", plural(len(groupR), "secret file")+" readable by its group", "Fine if the group is the service that needs it; otherwise tighten to 600.", "", groupR...))
	default:
		out = append(out, ck(s, "secrets", "pass", "No world-readable secrets found", "Checked .env files and private keys under /etc, /opt, /srv, /home, /root and /var/www.", ""))
	}
	if len(inWeb) > 0 {
		out = append(out, ck(s, "webroot", "warn", "Backups or secrets inside the web root", "Anything under /var/www may be downloadable by anyone.", "Move them out of the web root.", inWeb...))
	}
	return out
}

// ═════════ 13. Web / TLS / reverse proxy ═════════

var reSSLCert = regexp.MustCompile(`(?m)^\s*ssl_certificate\s+([^;]+);`)

func secWeb(r *rctx) []Check {
	const s = "web"
	var out []Check
	any := false
	if has("nginx") {
		any = true
		o, err := r.run(10*time.Second, "nginx", "-t")
		if err != nil {
			out = append(out, ck(s, "nginx", "fail", "nginx config test fails", "The next reload or restart will fail.", "Fix it on the Nginx page (the editor tests before saving).", lines(o)...).cmd("sudo nginx -t"))
		} else {
			out = append(out, ck(s, "nginx", "pass", "nginx config is valid", "", "", lines(o)...).cmd("sudo nginx -t"))
		}
		var autoidx []string
		certs := map[string]bool{}
		filepath.WalkDir("/etc/nginx", func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			b, err := os.ReadFile(p)
			if err != nil || len(b) > 1<<20 {
				return nil
			}
			for _, l := range strings.Split(string(b), "\n") {
				t := strings.TrimSpace(l)
				if strings.HasPrefix(t, "autoindex on") {
					autoidx = append(autoidx, p+": "+t)
				}
			}
			for _, m := range reSSLCert.FindAllStringSubmatch(string(b), -1) {
				certs[strings.Trim(strings.TrimSpace(m[1]), `"'`)] = true
			}
			return nil
		})
		if len(autoidx) > 0 {
			out = append(out, ck(s, "autoindex", "warn", "Directory listing is enabled", "Anyone can browse these directories.", "Remove autoindex on unless it's intentional.", autoidx...))
		}
		var cev []string
		cst := ""
		for p := range certs {
			if strings.Contains(p, "$") {
				continue
			}
			b, err := os.ReadFile(p)
			if err != nil {
				continue
			}
			blk, _ := pem.Decode(b)
			if blk == nil {
				continue
			}
			c, err := x509.ParseCertificate(blk.Bytes)
			if err != nil {
				continue
			}
			days := int(time.Until(c.NotAfter).Hours() / 24)
			lv := "pass"
			if days < 0 {
				lv = "fail"
			} else if days < 14 {
				lv = "warn"
			}
			cst = worst(cst, lv)
			cev = append(cev, fmt.Sprintf("%4d days  %s  (%s)", days, strings.Join(c.DNSNames, ", "), p))
		}
		if len(cev) > 0 {
			sort.Strings(cev)
			t := map[string]string{"pass": "TLS certificates are valid", "warn": "A TLS certificate expires within 14 days", "fail": "A TLS certificate has expired"}[cst]
			out = append(out, ck(s, "certs", cst, t, "Read from the ssl_certificate files nginx uses.", "sudo certbot renew; check certbot.timer is active.", cev...).cmd("sudo certbot certificates"))
		}
	}
	if has("caddy") {
		any = true
		if _, err := os.Stat("/etc/caddy/Caddyfile"); err == nil {
			o, err := r.run(15*time.Second, "caddy", "validate", "--config", "/etc/caddy/Caddyfile")
			st, t := "pass", "Caddyfile is valid"
			if err != nil {
				st, t = "fail", "Caddyfile doesn't validate"
			}
			out = append(out, ck(s, "caddy", st, t, "", "", capLines(lines(o), 15)...).cmd("caddy validate --config /etc/caddy/Caddyfile"))
		}
	}
	if r.target != "" && net.ParseIP(strings.Trim(r.target, "[]")) == nil {
		any = true
		out = append(out, tlsCheck(r, r.target)...)
	}
	if !any {
		return []Check{skip(s, "none", "Web server", "No nginx or Caddy, and no domain given. Nothing to check.")}
	}
	out = append(out, ck(s, "admin", "manual", "Admin paths need auth or VPN", "Check that admin panels aren't public with default credentials, backends aren't also directly reachable, and no phpinfo/debug or staging sites are left behind.", ""))
	return out
}

func tlsCheck(r *rctx, host string) []Check {
	const s = "web"
	var out []Check
	d := &net.Dialer{Timeout: 6 * time.Second}
	conn, err := tls.DialWithDialer(d, "tcp", net.JoinHostPort(host, "443"), &tls.Config{ServerName: host})
	if err != nil {
		var ev []string
		if c2, err2 := tls.DialWithDialer(d, "tcp", net.JoinHostPort(host, "443"), &tls.Config{ServerName: host, InsecureSkipVerify: true}); err2 == nil {
			if cs := c2.ConnectionState().PeerCertificates; len(cs) > 0 {
				c := cs[0]
				ev = append(ev, "subject: "+c.Subject.String(), "issuer: "+c.Issuer.String(), "names: "+strings.Join(c.DNSNames, ", "), "expires: "+c.NotAfter.Format(time.RFC1123))
			}
			c2.Close()
		}
		out = append(out, ck(s, "tls", "fail", "HTTPS on "+host+" fails verification", err.Error(), "Renew or fix the certificate so it matches the hostname.", ev...).cmd("openssl s_client -connect "+host+":443 -servername "+host))
	} else {
		c := conn.ConnectionState().PeerCertificates[0]
		conn.Close()
		days := int(time.Until(c.NotAfter).Hours() / 24)
		st, t := "pass", fmt.Sprintf("Certificate valid for %d more days", days)
		if days < 14 {
			st, t = "warn", fmt.Sprintf("Certificate expires in %d days", days)
		}
		out = append(out, ck(s, "tls", st, t, "HTTPS on "+host+" verifies and matches the hostname.", "sudo certbot renew",
			"subject: "+c.Subject.String(), "issuer: "+c.Issuer.String(), "names: "+strings.Join(c.DNSNames, ", "), "valid: "+c.NotBefore.Format("2 Jan 2006")+" → "+c.NotAfter.Format("2 Jan 2006")).cmd("openssl s_client -connect "+host+":443 | openssl x509 -noout -dates"))
	}
	cl := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	if resp, err := cl.Get("http://" + host + "/"); err == nil {
		resp.Body.Close()
		loc := resp.Header.Get("Location")
		if resp.StatusCode >= 300 && resp.StatusCode < 400 && strings.HasPrefix(loc, "https://") {
			out = append(out, ck(s, "redirect", "pass", "HTTP redirects to HTTPS", fmt.Sprintf("%d → %s", resp.StatusCode, loc), "").cmd("curl -I http://"+host))
		} else {
			out = append(out, ck(s, "redirect", "warn", "HTTP doesn't redirect to HTTPS", fmt.Sprintf("http://%s/ answered %d.", host, resp.StatusCode), "return 301 https://$host$request_uri; in the port-80 server block.").cmd("curl -I http://"+host))
		}
	}
	if resp, err := cl.Get("https://" + host + "/"); err == nil {
		resp.Body.Close()
		var ev []string
		for _, h := range []string{"Strict-Transport-Security", "Server", "X-Powered-By", "Content-Security-Policy", "X-Frame-Options"} {
			if v := resp.Header.Get(h); v != "" {
				ev = append(ev, h+": "+v)
			}
		}
		st, d := "pass", "HSTS is set."
		if resp.Header.Get("Strict-Transport-Security") == "" {
			st, d = "info", "No Strict-Transport-Security header."
		}
		if resp.Header.Get("X-Powered-By") != "" {
			d += " X-Powered-By leaks the backend version."
		}
		out = append(out, ck(s, "headers", st, "HTTPS response headers", d, "", ev...).cmd("curl -I https://"+host))
	}
	return out
}

// ═════════ 14. Backups and recovery ═════════

var reBackup = regexp.MustCompile(`(?i)backup|restic|borg|rsnapshot|duplicity|rclone|kopia|duplicati|urbackup|timeshift|bacula|autorestic|resticprofile`)

// distro housekeeping that matches "backup" but backs up nothing of yours
var reNotBackup = regexp.MustCompile(`^(dpkg-db-backup|man-db|logrotate)\.`)

func secBackups(r *rctx) []Check {
	const s = "backups"
	var out []Check
	if r.darwin {
		o, err := r.run(10*time.Second, "tmutil", "latestbackup")
		if err == nil && strings.TrimSpace(o) != "" {
			return []Check{ck(s, "tm", "pass", "Time Machine has a recent backup", strings.TrimSpace(o), "").cmd("tmutil latestbackup")}
		}
		return []Check{ck(s, "tm", "warn", "No Time Machine backup found", "Or Time Machine needs Full Disk Access to report it.", "System Settings → General → Time Machine.")}
	}
	var found []string
	var units []string
	for _, t := range listTimers(r.ctx) {
		if reNotBackup.MatchString(t.Unit) {
			continue
		}
		if reBackup.MatchString(t.Unit) || reBackup.MatchString(t.Activates) || reBackup.MatchString(t.Desc) {
			found = append(found, fmt.Sprintf("timer %s (%s) → %s", t.Unit, t.Active, t.Activates))
			units = append(units, t.Activates)
		}
	}
	for _, j := range listCron() {
		if reBackup.MatchString(j.Cmd) {
			found = append(found, fmt.Sprintf("cron %s %s %s", j.User, j.Sched, j.Cmd))
		}
	}
	if list, err := containers(5 * time.Second); err == nil {
		for _, c := range list {
			if reBackup.MatchString(c.Image) || reBackup.MatchString(c.name()) {
				found = append(found, fmt.Sprintf("container %s (%s) %s", c.name(), c.Image, c.State))
			}
		}
	}
	var tools []string
	for _, t := range []string{"restic", "borg", "rclone", "rsnapshot", "duplicity", "kopia", "autorestic"} {
		if has(t) {
			tools = append(tools, t)
		}
	}
	if len(found) == 0 {
		d := "No timer, cron job or container that looks like a backup."
		if len(tools) > 0 {
			d += " " + strings.Join(tools, ", ") + " installed but nothing schedules it."
		}
		out = append(out, ck(s, "sched", "warn", "No scheduled backup found", d, "Schedule restic/borg to an off-box target with a systemd timer.").cmd("systemctl list-timers --all | grep -i backup"))
	} else {
		out = append(out, ck(s, "sched", "pass", "Backups are scheduled", "", "", found...).cmd("systemctl list-timers --all | grep -i backup"))
	}
	var bad []string
	for _, u := range units {
		o, _ := r.run(5*time.Second, "systemctl", "show", "-p", "Result,ExecMainStatus,ExecMainExitTimestamp", u)
		m := map[string]string{}
		for _, l := range lines(o) {
			k, v, _ := strings.Cut(l, "=")
			m[k] = v
		}
		if m["Result"] != "" && m["Result"] != "success" || m["ExecMainStatus"] != "" && m["ExecMainStatus"] != "0" {
			bad = append(bad, fmt.Sprintf("%s  result=%s status=%s last=%s", u, m["Result"], m["ExecMainStatus"], m["ExecMainExitTimestamp"]))
		}
	}
	if len(bad) > 0 {
		out = append(out, ck(s, "result", "fail", "A backup job's last run failed", "Silent backup failures are how people discover they have no backups.", "journalctl -u UNIT -n 50", bad...))
	} else if len(units) > 0 {
		out = append(out, ck(s, "result", "pass", "Last backup runs succeeded", "", ""))
	}
	return out
}

// ownerPackage names the package that installed path, or "" if none did.
func ownerPackage(r *rctx, path string) string {
	if o, err := r.run(5*time.Second, "dpkg", "-S", path); err == nil {
		pkg, _, _ := strings.Cut(strings.TrimSpace(o), ":")
		return pkg
	}
	if o, err := r.run(5*time.Second, "rpm", "-qf", path); err == nil && !strings.Contains(o, "not owned") {
		return strings.TrimSpace(o)
	}
	return ""
}
