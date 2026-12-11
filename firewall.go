package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// fwRule is one parsed ufw rule. Ports empty with All=true means "every port" (e.g. "Anywhere on tailscale0").
type fwRule struct {
	Raw     string   `json:"raw"`
	Ports   [][2]int `json:"-"`
	Proto   string   `json:"-"` // tcp | udp | "" (both)
	All     bool     `json:"-"`
	Allow   bool     `json:"-"`
	Anyone  bool     `json:"-"` // from Anywhere, on any interface
	V6      bool     `json:"-"`
	Comment string   `json:"-"`
}

type fwInfo struct {
	Kind      string // ufw | nftables | iptables | firewalld | macos | none
	Active    bool
	DefaultIn string   // deny | reject | allow | drop | accept | ""
	IPv6      string   // yes | no | "" (ufw only)
	Rules     []fwRule // ufw only
	Raw       string   // ufw status verbose / nft ruleset / … for evidence and change tracking
	Note      string
}

type fwSummary struct {
	Kind      string `json:"kind"`
	Active    bool   `json:"active"`
	DefaultIn string `json:"defaultIn,omitempty"`
	Rules     int    `json:"rules"`
	Note      string `json:"note,omitempty"`
	Precise   bool   `json:"precise"` // per-port reachability is known (ufw)
}

func (f *fwInfo) summary() fwSummary {
	return fwSummary{Kind: f.Kind, Active: f.Active, DefaultIn: f.DefaultIn, Rules: len(f.Rules), Note: f.Note, Precise: f.Kind == "ufw" && f.Active}
}

func (f *fwInfo) hash() string {
	if f.Raw == "" {
		return f.Kind
	}
	s := sha256.Sum256([]byte(f.Raw))
	return f.Kind + ":" + hex.EncodeToString(s[:8])
}

var fwCache = struct {
	sync.Mutex
	v  *fwInfo
	at time.Time
}{}

// firewallState is cached for 30 s: ufw is a Python program and takes ~150 ms to start.
func firewallState() *fwInfo {
	fwCache.Lock()
	defer fwCache.Unlock()
	if fwCache.v != nil && time.Since(fwCache.at) < 30*time.Second {
		return fwCache.v
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	fwCache.v, fwCache.at = readFirewall(ctx), time.Now()
	return fwCache.v
}

func invalidateFirewall() { fwCache.Lock(); fwCache.at = time.Time{}; fwCache.Unlock() }

func cmdOut(ctx context.Context, name string, args ...string) (string, error) {
	if _, err := exec.LookPath(name); err != nil {
		return "", err
	}
	out, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	return string(out), err
}

func readFirewall(ctx context.Context) *fwInfo {
	if runtime.GOOS == "darwin" {
		f := &fwInfo{Kind: "macos"}
		out, err := cmdOut(ctx, "/usr/libexec/ApplicationFirewall/socketfilterfw", "--getglobalstate")
		if err == nil {
			f.Raw = out
			f.Active = strings.Contains(out, "enabled")
		}
		if st, _ := cmdOut(ctx, "/usr/libexec/ApplicationFirewall/socketfilterfw", "--getstealthmode"); strings.Contains(st, "enabled") {
			f.Note = "stealth mode on"
		}
		return f
	}
	if out, err := cmdOut(ctx, "ufw", "status", "verbose"); err == nil || strings.Contains(out, "Status:") {
		if f := parseUFW(ctx, out); f.Active {
			return f
		}
	}
	if out, err := cmdOut(ctx, "firewall-cmd", "--state"); err == nil && strings.TrimSpace(out) == "running" {
		f := &fwInfo{Kind: "firewalld", Active: true}
		f.Raw, _ = cmdOut(ctx, "firewall-cmd", "--list-all")
		if strings.Contains(f.Raw, "target: ACCEPT") {
			f.DefaultIn = "accept"
		} else {
			f.DefaultIn = "reject"
		}
		return f
	}
	if out, err := cmdOut(ctx, "nft", "list", "ruleset"); err == nil && strings.TrimSpace(out) != "" {
		f := &fwInfo{Kind: "nftables", Raw: out}
		for _, m := range reNftInput.FindAllStringSubmatch(out, -1) {
			f.Active = true
			if f.DefaultIn == "" || m[1] == "drop" {
				f.DefaultIn = m[1]
			}
		}
		if f.Active {
			return f
		}
	}
	if out, err := cmdOut(ctx, "iptables", "-S", "INPUT"); err == nil {
		f := &fwInfo{Kind: "iptables", Raw: out}
		if m := regexp.MustCompile(`-P INPUT (\w+)`).FindStringSubmatch(out); m != nil {
			f.DefaultIn = strings.ToLower(m[1])
		}
		n := strings.Count(out, "\n-A INPUT")
		f.Active = f.DefaultIn == "drop" || n > 0
		if f.Active {
			return f
		}
	}
	if os.Geteuid() != 0 {
		return &fwInfo{Kind: "unknown", Note: "needs root to read firewall rules"}
	}
	return &fwInfo{Kind: "none"}
}

var (
	reNftInput  = regexp.MustCompile(`type filter hook input priority [^;]+; policy (\w+);`)
	reUFWDef    = regexp.MustCompile(`Default: (\w+) \(incoming\)`)
	reUFWRule   = regexp.MustCompile(`^(.+?)\s{2,}(ALLOW|DENY|REJECT|LIMIT)(?: (IN|OUT|FWD))?\s{2,}(.+?)\s*(?:#\s*(.*))?$`)
	ufwAppPorts = map[string]string{"OpenSSH": "22/tcp", "Nginx Full": "80,443/tcp", "Nginx HTTP": "80/tcp", "Nginx HTTPS": "443/tcp",
		"Apache Full": "80,443/tcp", "Apache": "80/tcp", "Apache Secure": "443/tcp", "WWW Full": "80,443/tcp", "WWW": "80/tcp", "WWW Secure": "443/tcp",
		"CUPS": "631", "Samba": "137,138/udp|139,445/tcp", "Postfix": "25/tcp", "Bind9": "53"}
)

func parseUFW(ctx context.Context, out string) *fwInfo {
	f := &fwInfo{Kind: "ufw", Raw: out}
	f.Active = strings.Contains(out, "Status: active")
	if m := reUFWDef.FindStringSubmatch(out); m != nil {
		f.DefaultIn = m[1]
	}
	if b, err := os.ReadFile("/etc/default/ufw"); err == nil {
		if m := regexp.MustCompile(`(?m)^IPV6=(\w+)`).FindSubmatch(b); m != nil {
			f.IPv6 = strings.ToLower(string(m[1]))
		}
	}
	inTable := false
	for _, l := range strings.Split(out, "\n") {
		if strings.HasPrefix(l, "--") {
			inTable = true
			continue
		}
		if !inTable || strings.TrimSpace(l) == "" {
			continue
		}
		m := reUFWRule.FindStringSubmatch(l)
		if m == nil || m[3] == "OUT" || m[3] == "FWD" {
			continue
		}
		to, from := strings.TrimSpace(m[1]), strings.TrimSpace(m[4])
		r := fwRule{Raw: strings.TrimSpace(l), Allow: m[2] == "ALLOW" || m[2] == "LIMIT", Comment: m[5]}
		r.V6 = strings.Contains(to, "(v6)")
		to = strings.TrimSpace(strings.Replace(to, "(v6)", "", 1))
		onIface := strings.Contains(to, " on ")
		if i := strings.Index(to, " on "); i >= 0 {
			to = strings.TrimSpace(to[:i])
		}
		from = strings.TrimSpace(strings.Replace(from, "(v6)", "", 1))
		r.Anyone = from == "Anywhere" && !onIface
		// To can be "22/tcp", "80,443/tcp", "6000:6007/tcp", "8765", "Anywhere", "192.168.1.5 22/tcp", or an app profile name
		spec := to
		if f := strings.Fields(to); len(f) == 2 && strings.ContainsAny(f[0], ".:") && !strings.ContainsAny(f[1], ".") {
			spec = f[1] // destination address + port
		}
		if spec == "Anywhere" || strings.ContainsAny(spec, ".") && !strings.Contains(spec, "/") {
			r.All = true
		} else if !applyPortSpec(&r, spec) {
			ps, ok := ufwAppPorts[spec]
			if !ok {
				ps = ufwAppInfo(ctx, spec)
			}
			for _, part := range strings.Split(ps, "|") {
				rr := r
				if part != "" && applyPortSpec(&rr, part) {
					f.Rules = append(f.Rules, rr)
				}
			}
			continue
		}
		f.Rules = append(f.Rules, r)
	}
	return f
}

var reUFWAppPorts = regexp.MustCompile(`(?m)^\s+(\d[\d,:/a-z]*)\s*$`)

func ufwAppInfo(ctx context.Context, name string) string {
	out, err := cmdOut(ctx, "ufw", "app", "info", name)
	if err != nil {
		return ""
	}
	var parts []string
	for _, m := range reUFWAppPorts.FindAllStringSubmatch(out, -1) {
		parts = append(parts, m[1])
	}
	return strings.Join(parts, "|")
}

// applyPortSpec parses "80,443/tcp", "6000:6007/udp" or "8765" into r.
func applyPortSpec(r *fwRule, spec string) bool {
	ports, proto, _ := strings.Cut(spec, "/")
	r.Proto = proto
	for _, p := range strings.Split(ports, ",") {
		a, b, rng := strings.Cut(p, ":")
		lo, err := strconv.Atoi(a)
		if err != nil {
			return false
		}
		hi := lo
		if rng {
			if hi, err = strconv.Atoi(b); err != nil {
				return false
			}
		}
		r.Ports = append(r.Ports, [2]int{lo, hi})
	}
	return len(r.Ports) > 0
}

func (r *fwRule) matches(proto string, port int) bool {
	if r.Proto != "" && r.Proto != proto {
		return false
	}
	if r.All {
		return true
	}
	for _, p := range r.Ports {
		if port >= p[0] && port <= p[1] {
			return true
		}
	}
	return false
}

// reach says how the host firewall treats inbound traffic to proto/port:
// open (allowed from anywhere), restricted (allowed only from some sources/interfaces), blocked, or "" when unknown.
func (f *fwInfo) reach(proto string, port int) string {
	switch {
	case f.Kind == "unknown":
		return ""
	case f.Kind == "none" || !f.Active:
		return "open"
	case f.Kind != "ufw":
		if f.DefaultIn == "accept" || f.DefaultIn == "allow" {
			return "open"
		}
		return ""
	}
	res := ""
	for i := range f.Rules {
		r := &f.Rules[i]
		if !r.matches(proto, port) {
			continue
		}
		if !r.Allow {
			if r.Anyone && res == "" {
				return "blocked" // ufw is first-match: a deny from anywhere before any allow wins
			}
			continue
		}
		if r.Anyone {
			return "open"
		}
		res = "restricted"
	}
	if res != "" {
		return res
	}
	if f.DefaultIn == "allow" {
		return "open"
	}
	return "blocked"
}
