package main

import (
	"bytes"
	_ "embed"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"text/template"
	"time"
)

// Agent brief: a Markdown report built from a template and the real output of the checklist's commands,
// meant to be pasted into a coding agent for deeper analysis and a remediation plan.
//
// The built-in template lives in agent_report.md.tmpl. Drop a file called agent-report.md.tmpl next to
// iseall's config.json to override it without rebuilding.

//go:embed agent_report.md.tmpl
var agentTemplate string

type rawOut struct {
	Cmd    string `json:"cmd"`
	Why    string `json:"why"`
	Output string `json:"output"`
	Exit   int    `json:"exit"`
	Err    string `json:"err,omitempty"`
	Trunc  bool   `json:"trunc,omitempty"`
}

type rawSpec struct {
	why    string
	name   string
	args   []string
	filter func(string) string // optional post-processing, e.g. keep only interesting sshd -T keys
	limit  int                 // bytes kept; 0 = default
}

var reSSHDKeys = regexp.MustCompile(`(?m)^(port|listenaddress|permitrootlogin|passwordauthentication|pubkeyauthentication|kbdinteractiveauthentication|usepam|maxauthtries|allowusers|allowgroups|x11forwarding|allowtcpforwarding|permitemptypasswords|clientaliveinterval|logingracetime) .*$`)

func rawSpecs(darwin bool) []rawSpec {
	if darwin {
		return []rawSpec{
			{why: "OS version", name: "sw_vers"},
			{why: "Kernel", name: "uname", args: []string{"-a"}},
			{why: "Uptime and load", name: "uptime"},
			{why: "iseall's identity", name: "id"},
			{why: "Interfaces and addresses", name: "ifconfig", args: []string{"-a"}, limit: 6000},
			{why: "Routes", name: "netstat", args: []string{"-rn"}, limit: 4000},
			{why: "TCP listeners", name: "lsof", args: []string{"-nP", "-iTCP", "-sTCP:LISTEN"}},
			{why: "UDP sockets", name: "lsof", args: []string{"-nP", "-iUDP"}},
			{why: "Application firewall", name: "/usr/libexec/ApplicationFirewall/socketfilterfw", args: []string{"--getglobalstate"}},
			{why: "Stealth mode", name: "/usr/libexec/ApplicationFirewall/socketfilterfw", args: []string{"--getstealthmode"}},
			{why: "SSH (Remote Login) settings", name: "sshd", args: []string{"-T"}, filter: func(s string) string { return strings.Join(reSSHDKeys.FindAllString(s, -1), "\n") }},
			{why: "System Integrity Protection", name: "csrutil", args: []string{"status"}},
			{why: "Gatekeeper", name: "spctl", args: []string{"--status"}},
			{why: "Containers", name: "docker", args: []string{"ps", "-a", "--format", "table {{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Status}}"}},
			{why: "Disk usage", name: "df", args: []string{"-h"}},
			{why: "Recent logins", name: "last", args: []string{"-15"}},
			{why: "Latest Time Machine backup", name: "tmutil", args: []string{"latestbackup"}},
		}
	}
	return []rawSpec{
		{why: "Host identity", name: "hostnamectl"},
		{why: "Kernel", name: "uname", args: []string{"-a"}},
		{why: "Uptime and load", name: "uptime"},
		{why: "iseall's identity", name: "id"},
		{why: "Interfaces and addresses", name: "ip", args: []string{"-brief", "address"}},
		{why: "Routes", name: "ip", args: []string{"route"}},
		{why: "Every listening socket with its process", name: "ss", args: []string{"-tulnp"}, limit: 12000},
		{why: "Established TCP connections", name: "ss", args: []string{"-tnp", "state", "established"}, limit: 6000},
		{why: "Host firewall (ufw)", name: "ufw", args: []string{"status", "verbose"}},
		{why: "Host firewall (nftables)", name: "nft", args: []string{"list", "ruleset"}, limit: 10000},
		{why: "Host firewall (iptables INPUT)", name: "iptables", args: []string{"-S", "INPUT"}},
		{why: "Docker's iptables chain", name: "iptables", args: []string{"-S", "DOCKER-USER"}},
		{why: "Host firewall (firewalld)", name: "firewall-cmd", args: []string{"--list-all"}},
		{why: "Effective sshd settings", name: "sshd", args: []string{"-T"}, filter: func(s string) string { return strings.Join(reSSHDKeys.FindAllString(s, -1), "\n") }},
		{why: "Brute-force protection", name: "fail2ban-client", args: []string{"status", "sshd"}},
		{why: "Failed units", name: "systemctl", args: []string{"--failed", "--no-pager"}},
		{why: "Containers and published ports", name: "docker", args: []string{"ps", "-a", "--format", "table {{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Status}}"}},
		{why: "Pending package updates", name: "apt", args: []string{"list", "--upgradable"}, limit: 6000},
		{why: "Pending package updates", name: "dnf", args: []string{"-q", "check-update"}, limit: 6000},
		{why: "Scheduled timers", name: "systemctl", args: []string{"list-timers", "--all", "--no-pager"}, limit: 6000},
		{why: "AppArmor", name: "aa-status"},
		{why: "SELinux", name: "getenforce"},
		{why: "Error-level log lines this boot (last 60)", name: "journalctl", args: []string{"-p", "err", "-b", "--no-pager", "-n", "60", "-q"}, limit: 9000},
		{why: "Disk usage", name: "df", args: []string{"-hT"}},
		{why: "Recent logins", name: "last", args: []string{"-n", "15", "-w"}},
		{why: "Logged-in sessions", name: "who"},
	}
}

const rawLimit = 5000

// collectRaw runs the curated commands concurrently. Binaries that aren't installed are skipped.
func collectRaw(r *rctx) []rawOut {
	specs := rawSpecs(r.darwin)
	out := make([]*rawOut, len(specs))
	var wg sync.WaitGroup
	sem := make(chan struct{}, 6)
	for i, sp := range specs {
		if _, err := exec.LookPath(sp.name); err != nil {
			continue
		}
		wg.Add(1)
		go func(i int, sp rawSpec) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			o, err := r.run(15*time.Second, sp.name, sp.args...)
			ro := &rawOut{Cmd: strings.ReplaceAll(strings.TrimSpace(filepath.Base(sp.name)+" "+strings.Join(sp.args, " ")), "\t", `\t`), Why: sp.why}
			if ee, ok := err.(*exec.ExitError); ok {
				ro.Exit = ee.ExitCode()
			} else if err != nil {
				ro.Exit, ro.Err = -1, err.Error()
			}
			if sp.filter != nil && err == nil {
				o = sp.filter(o)
			}
			o = redact(strings.TrimRight(o, "\n"))
			lim := sp.limit
			if lim == 0 {
				lim = rawLimit
			}
			if len(o) > lim {
				o, ro.Trunc = o[:lim], true
			}
			ro.Output = o
			out[i] = ro
		}(i, sp)
	}
	wg.Wait()
	res := []rawOut{}
	for _, o := range out {
		if o != nil {
			res = append(res, *o)
		}
	}
	return res
}

// redact masks obvious secrets so the brief is safe to paste into a third-party tool.
var reSecret = regexp.MustCompile(`(?i)((?:pass(?:word|wd)?|secret|token|api[_-]?key|auth|credential|private[_-]?key)[\w.-]*\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)`)
var reURLCreds = regexp.MustCompile(`(://[^/\s:@]+:)[^@\s/]+@`)

func redact(s string) string {
	s = reSecret.ReplaceAllString(s, "${1}[redacted]")
	return reURLCreds.ReplaceAllString(s, "${1}[redacted]@")
}

// ---------- template data ----------

var secTitles = map[string][2]string{
	"changes": {"Δ", "Changes since last report"}, "identity": {"0", "Identify the box"}, "access": {"1", "Who has access?"},
	"ssh": {"2", "SSH hardening"}, "running": {"3", "What is running?"}, "ports": {"4", "Open ports: internal view"},
	"external": {"5", "Open ports: external view"}, "firewall": {"6", "Firewall & exposure layers"}, "docker": {"7", "Docker & containers"},
	"updates": {"8", "Updates & neglect"}, "cron": {"9", "Cron, timers & persistence"}, "mac": {"10", "SELinux / AppArmor"},
	"logs": {"11", "Logs & monitoring"}, "files": {"12", "Filesystem & secret hygiene"}, "web": {"13", "Web, TLS & reverse proxy"},
	"backups": {"14", "Backups & recovery"}, "manual": {"✓", "Things only the owner can confirm"},
}

var modeTitles = map[string]string{"initial": "Initial audit", "daily": "Daily", "weekly": "Weekly", "monthly": "Monthly", "quarterly": "Quarterly"}

type agentCheck struct {
	Check
	SecNum, SecTitle string
	Confirmed        string
}

type agentPort struct {
	listener
	Key      string
	Reason   string
	Audience string
	Owner    string
}

type agentData struct {
	R          *Report
	Version    string
	Generated  string
	ModeTitle  string
	Started    string
	Duration   string
	Problems   []agentCheck // fail + warn, worst first
	Manual     []agentCheck
	Passed     []agentCheck // pass + info
	Skipped    []agentCheck
	Changes    []agentCheck
	Ports      []agentPort
	NetPorts   int
	Unreviewed int
	Ephemeral  int
	Raw        []rawOut
	ChangeLog  []changeEntry
	Unknowns   []string
	Previous   *reportSummary
}

func buildAgentData(rep *Report) agentData {
	d := agentData{R: rep, Version: version, Generated: time.Now().Format("2006-01-02 15:04 MST"), ModeTitle: modeTitles[rep.Mode],
		Started: time.Unix(rep.Started, 0).Format("2006-01-02 15:04 MST"), Duration: fmtDurSecs(rep.Finished - rep.Started), Raw: rep.Raw}
	rstore.mu.Lock()
	inv := make(map[string]invEntry, len(rstore.Inventory))
	for k, v := range rstore.Inventory {
		inv[k] = v
	}
	att := make(map[string]int64, len(rstore.Attest))
	for k, v := range rstore.Attest {
		att[k] = v
	}
	d.ChangeLog = append([]changeEntry{}, rstore.Changes...)
	for i, x := range rstore.Reports {
		if x.ID == rep.ID && i+1 < len(rstore.Reports) {
			p := rstore.Reports[i+1]
			d.Previous = &reportSummary{p.ID, p.Mode, p.Started, p.Finished, p.Counts}
		}
	}
	rstore.mu.Unlock()
	if len(d.ChangeLog) > 20 {
		d.ChangeLog = d.ChangeLog[:20]
	}

	rank := map[string]int{"fail": 0, "warn": 1, "manual": 2, "info": 3, "pass": 4, "skip": 5}
	cs := append([]Check{}, rep.Checks...)
	sort.SliceStable(cs, func(i, j int) bool { return rank[cs[i].Status] < rank[cs[j].Status] })
	for _, c := range cs {
		ac := agentCheck{Check: c, SecNum: secTitles[c.Sec][0], SecTitle: secTitles[c.Sec][1]}
		if c.Sec == "manual" {
			if at, ok := att[c.ID]; ok {
				ac.Confirmed = time.Unix(at, 0).Format("2006-01-02")
				ac.Status = "pass"
			}
			d.Manual = append(d.Manual, ac)
			continue
		}
		if c.Sec == "changes" {
			d.Changes = append(d.Changes, ac)
			continue
		}
		switch c.Status {
		case "fail", "warn":
			d.Problems = append(d.Problems, ac)
		case "skip":
			d.Skipped = append(d.Skipped, ac)
		case "manual":
			d.Manual = append(d.Manual, ac)
		default:
			d.Passed = append(d.Passed, ac)
		}
	}
	for _, l := range rep.Ports {
		p := agentPort{listener: l, Key: invKey(l)}
		if e, ok := inv[p.Key]; ok {
			p.Reason, p.Audience, p.Owner = e.Reason, e.Audience, e.Owner
		}
		if len(l.Notes) > 0 && strings.HasPrefix(l.Notes[0], "Ephemeral") {
			d.Ephemeral++
			continue
		}
		if l.Scope != "local" {
			d.NetPorts++
			if p.Reason == "" {
				d.Unreviewed++
			}
		}
		d.Ports = append(d.Ports, p)
	}
	sort.SliceStable(d.Ports, func(i, j int) bool {
		a, b := d.Ports[i], d.Ports[j]
		if scopeRank[a.Scope] != scopeRank[b.Scope] {
			return scopeRank[a.Scope] > scopeRank[b.Scope]
		}
		return a.Port < b.Port
	})

	if !rep.Root {
		d.Unknowns = append(d.Unknowns, "iseall was not running as root: other users' processes, socket owners, firewall rules and some files were not visible.")
	}
	d.Unknowns = append(d.Unknowns,
		"Router port-forwards / UPnP and any cloud security group: iseall cannot see them.",
		"The true internet view: any scan here ran from the host itself (or not at all). A scan from another network is needed to confirm exposure.")
	if rep.Target == "" {
		d.Unknowns = append(d.Unknowns, "No public domain or IP was given, so TLS certificates and HTTP redirects of public sites were not checked from outside.")
	}
	if len(rep.Raw) == 0 {
		d.Unknowns = append(d.Unknowns, "This report predates raw command capture; run a new report to include raw outputs.")
	}
	return d
}

func fmtDurSecs(s int64) string {
	if s < 60 {
		return fmt.Sprintf("%ds", s)
	}
	return fmt.Sprintf("%dm%02ds", s/60, s%60)
}

// fence returns a code fence longer than any backtick run inside s, so pasted output can't break the Markdown.
func fence(s string) string {
	n, run := 3, 0
	for _, c := range s {
		if c == '`' {
			run++
			if run >= n {
				n = run + 1
			}
		} else {
			run = 0
		}
	}
	return strings.Repeat("`", n)
}

var agentFuncs = template.FuncMap{
	"fence": fence,
	"join":  strings.Join,
	"lines": func(s []string) string { return strings.Join(s, "\n") },
	"cell": func(s string) string {
		s = strings.ReplaceAll(s, "|", `\|`)
		return strings.ReplaceAll(s, "\n", " ")
	},
	"upper": strings.ToUpper,
	"tag": func(st string) string {
		return map[string]string{"fail": "FAIL", "warn": "WARN", "pass": "PASS", "info": "INFO", "manual": "TODO", "skip": "SKIP"}[st]
	},
	"aud": func(a string) string {
		if a == "" {
			return "—"
		}
		return map[string]string{"local": "this machine", "vpn": "tailnet/VPN", "lan": "LAN", "public": "public"}[a]
	},
	"scope": func(s string) string {
		return map[string]string{"local": "localhost", "vpn": "tailnet", "lan": "LAN", "public": "all interfaces"}[s]
	},
	"or": func(a, b string) string {
		if a != "" {
			return a
		}
		return b
	},
	"date": func(ts int64) string { return time.Unix(ts, 0).Format("2006-01-02 15:04") },
	"inc":  func(i int) int { return i + 1 },
}

func renderAgentReport(rep *Report) (string, error) {
	src, note := agentTemplate, ""
	if cfg.path != "" {
		if b, err := os.ReadFile(filepath.Join(filepath.Dir(cfg.path), "agent-report.md.tmpl")); err == nil {
			src = string(b)
		}
	}
	t, err := template.New("agent").Funcs(agentFuncs).Parse(src)
	if err != nil && src != agentTemplate {
		note = "<!-- custom agent-report.md.tmpl failed to parse (" + err.Error() + "); used the built-in template -->\n"
		t, err = template.New("agent").Funcs(agentFuncs).Parse(agentTemplate)
	}
	if err != nil {
		return "", err
	}
	var b bytes.Buffer
	if err := t.Execute(&b, buildAgentData(rep)); err != nil {
		return "", err
	}
	// collapse runs of blank lines left by template conditionals
	out := regexp.MustCompile(`\n{3,}`).ReplaceAllString(b.String(), "\n\n")
	return note + out, nil
}

func handleAgentReport(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	rstore.mu.Lock()
	var rep *Report
	for _, x := range rstore.Reports {
		if x.ID == id {
			rep = x
		}
	}
	rstore.mu.Unlock()
	if rep == nil {
		httpErr(w, 404, "report not found")
		return
	}
	md, err := renderAgentReport(rep)
	if err != nil {
		httpErr(w, 500, "template: "+err.Error())
		return
	}
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	name := fmt.Sprintf("iseall-brief-%s-%s.md", safeName(rep.Host), rep.ID)
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Write([]byte(md))
}

var reUnsafe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

func safeName(s string) string { return reUnsafe.ReplaceAllString(s, "-") }
