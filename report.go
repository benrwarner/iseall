package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Security report: runs the server security checklist (initial audit plus the daily / weekly / monthly /
// quarterly routines) on demand. Every check is read-only: nothing here changes the system.

type Check struct {
	ID       string   `json:"id"`
	Sec      string   `json:"sec"`
	Title    string   `json:"title"`
	Status   string   `json:"status"` // pass | warn | fail | info | skip | manual
	Detail   string   `json:"detail,omitempty"`
	Fix      string   `json:"fix,omitempty"`
	Cmd      string   `json:"cmd,omitempty"` // the checklist command this check answers
	Evidence []string `json:"evidence,omitempty"`
	At       int64    `json:"at,omitempty"` // manual items: when last confirmed
}

type Report struct {
	ID       string         `json:"id"`
	Mode     string         `json:"mode"`
	Host     string         `json:"host"`
	OS       string         `json:"os"`
	Target   string         `json:"target,omitempty"`
	Started  int64          `json:"started"`
	Finished int64          `json:"finished"`
	Root     bool           `json:"root"`
	Counts   map[string]int `json:"counts"`
	Sections []string       `json:"sections"`
	Checks   []Check        `json:"checks"`
	Ports    []listener     `json:"ports"`
	Firewall fwSummary      `json:"firewall"`
	Raw      []rawOut       `json:"raw,omitempty"` // real command output, for the agent brief
}

// modeSections maps each routine in the checklist to the sections it covers. "changes" and "manual" always run.
var modeSections = map[string][]string{
	"initial":   {"identity", "access", "ssh", "running", "ports", "external", "firewall", "docker", "updates", "cron", "mac", "logs", "files", "web", "backups"},
	"daily":     {"access", "running", "ports", "logs"},
	"weekly":    {"running", "ports", "docker", "updates", "cron", "backups"},
	"monthly":   {"access", "ssh", "external", "firewall", "logs", "web", "backups"},
	"quarterly": {"identity", "access", "ports", "external", "firewall", "mac", "files", "backups"},
}

var modeEvery = map[string]time.Duration{"daily": 24 * time.Hour, "weekly": 7 * 24 * time.Hour, "monthly": 31 * 24 * time.Hour, "quarterly": 92 * 24 * time.Hour}

// ---------- job ----------

type jobState struct {
	Running bool     `json:"running"`
	Mode    string   `json:"mode,omitempty"`
	Started int64    `json:"started,omitempty"`
	Done    []string `json:"done"`
	Total   int      `json:"total"`
	Error   string   `json:"error,omitempty"`
}

var job = struct {
	sync.Mutex
	s jobState
}{}

func currentJob() jobState {
	job.Lock()
	defer job.Unlock()
	s := job.s
	s.Done = append([]string{}, job.s.Done...)
	return s
}

func startReport(mode, target string) error {
	job.Lock()
	defer job.Unlock()
	if job.s.Running {
		return errors.New("a report is already running")
	}
	secs := modeSections[mode]
	job.s = jobState{Running: true, Mode: mode, Started: time.Now().Unix(), Done: []string{}, Total: len(secs) + 2}
	go runReport(mode, target, secs)
	return nil
}

func jobDone(sec string) {
	job.Lock()
	job.s.Done = append(job.s.Done, sec)
	job.Unlock()
}

func runReport(mode, target string, secs []string) {
	defer func() {
		if e := recover(); e != nil {
			job.Lock()
			job.s.Running, job.s.Error = false, fmt.Sprint("report crashed: ", e)
			job.Unlock()
		}
	}()
	// quarterly external scans can take minutes; everything else is bounded much tighter per command
	limit := 4 * time.Minute
	if target != "" && (mode == "quarterly" || mode == "initial") {
		limit = 14 * time.Minute
	}
	ctx, cancel := context.WithTimeout(context.Background(), limit)
	defer cancel()
	invalidateFirewall()
	rc := newRctx(ctx, mode, target)
	rep := &Report{ID: newID(), Mode: mode, Target: target, Started: time.Now().Unix(), Root: os.Geteuid() == 0, Sections: append([]string{"changes"}, secs...)}
	rep.Sections = append(rep.Sections, "manual")
	if h, err := os.Hostname(); err == nil {
		rep.Host = h
	}
	rep.OS = rc.osName()

	results := make([][]Check, len(secs))
	var wg sync.WaitGroup
	var raw []rawOut
	wg.Add(1)
	go func() {
		defer wg.Done()
		defer func() { recover() }()
		raw = collectRaw(rc)
	}()
	for i, s := range secs {
		wg.Add(1)
		go func(i int, s string) {
			defer wg.Done()
			defer func() {
				if e := recover(); e != nil {
					results[i] = []Check{{ID: s + "-crash", Sec: s, Title: "Section failed to run", Status: "skip", Detail: fmt.Sprint(e)}}
				}
				jobDone(s)
			}()
			results[i] = sections[s](rc)
		}(i, s)
	}
	wg.Wait()

	snap := rc.snapshot()
	rstore.mu.Lock()
	prev := rstore.Baseline
	rstore.mu.Unlock()
	checks := diffChecks(prev, snap)
	jobDone("changes")
	for _, r := range results {
		checks = append(checks, r...)
	}
	checks = append(checks, manualChecks(mode)...)
	jobDone("manual")

	rep.Checks = checks
	rep.Raw = raw
	rep.Counts = map[string]int{}
	for _, c := range checks {
		rep.Counts[c.Status]++
	}
	rep.Ports = rc.listeners()
	rep.Firewall = rc.fw().summary()
	rep.Finished = time.Now().Unix()

	rstore.mu.Lock()
	rstore.Baseline = mergeSnap(prev, snap)
	rstore.Reports = append([]*Report{rep}, rstore.Reports...)
	if len(rstore.Reports) > keepReports {
		rstore.Reports = rstore.Reports[:keepReports]
	}
	err := rstore.saveLocked()
	rstore.mu.Unlock()

	job.Lock()
	job.s.Running = false
	if err != nil {
		job.s.Error = "report finished but could not be saved: " + err.Error()
	}
	job.Unlock()
}

func newID() string {
	b := make([]byte, 6)
	rand.Read(b)
	return time.Now().Format("20060102-150405") + "-" + hex.EncodeToString(b[:3])
}

// ---------- shared, lazily computed facts ----------

type rctx struct {
	ctx    context.Context
	mode   string
	target string
	darwin bool

	listeners func() []listener
	fw        func() *fwInfo
	passwd    func() []pwEnt
	sshAct    func() sshActivity
	keys      func() []authKey
	osInfo    func() map[string]string

	snapMu sync.Mutex
	snap   snapshot
}

func newRctx(ctx context.Context, mode, target string) *rctx {
	r := &rctx{ctx: ctx, mode: mode, target: target, darwin: runtime.GOOS == "darwin"}
	r.fw = sync.OnceValue(func() *fwInfo { return firewallState() })
	r.listeners = sync.OnceValue(func() []listener {
		l, _, _ := portSnapshot()
		assessListeners(l, r.fw(), rstore.inventory())
		return l
	})
	r.passwd = sync.OnceValue(readPasswd)
	r.sshAct = sync.OnceValue(func() sshActivity { return readSSHActivity(ctx, "-24h") })
	r.keys = sync.OnceValue(func() []authKey { return readAuthKeys(r.passwd()) })
	r.osInfo = sync.OnceValue(func() map[string]string { return readOSRelease(ctx) })
	return r
}

func (r *rctx) osName() string {
	o := r.osInfo()
	if o["PRETTY_NAME"] != "" {
		return o["PRETTY_NAME"]
	}
	return runtime.GOOS
}

// run executes a command with its own timeout; a missing binary returns errNoBin.
var errNoBin = errors.New("not installed")

func (r *rctx) run(timeout time.Duration, name string, args ...string) (string, error) {
	if _, err := exec.LookPath(name); err != nil {
		return "", errNoBin
	}
	ctx, cancel := context.WithTimeout(r.ctx, timeout)
	defer cancel()
	var out []byte
	var err error
	if heavyBins[name] {
		out, err = runHeavy(ctx, name, args...)
	} else {
		out, err = exec.CommandContext(ctx, name, args...).CombinedOutput()
	}
	if ctx.Err() == context.DeadlineExceeded {
		return string(out), fmt.Errorf("timed out after %s", timeout)
	}
	return string(out), err
}

// Package managers are by far the hungriest commands iseall runs (apt list is ~50 MB), and the
// service's cgroup is capped at 96 MB including its children. On a machine without swap, two at
// once got the whole service OOM-killed mid-report. So they run one at a time, and a result
// under a minute old is shared (a report asks for apt list twice: the Updates check and the agent brief).
var heavyBins = map[string]bool{"apt": true, "apt-get": true, "dnf": true, "snap": true, "softwareupdate": true}

var heavy = struct {
	sync.Mutex
	res map[string]heavyRes
}{res: map[string]heavyRes{}}

type heavyRes struct {
	out []byte
	err error
	at  time.Time
}

func runHeavy(ctx context.Context, name string, args ...string) ([]byte, error) {
	key := name + "\x00" + strings.Join(args, "\x00")
	heavy.Lock()
	defer heavy.Unlock()
	if r, ok := heavy.res[key]; ok && r.err == nil && time.Since(r.at) < time.Minute {
		return r.out, nil
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	out, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	heavy.res[key] = heavyRes{out, err, time.Now()}
	return out, err
}

func has(name string) bool { _, err := exec.LookPath(name); return err == nil }

func ck(sec, id, status, title, detail, fix string, ev ...string) Check {
	return Check{ID: sec + "-" + id, Sec: sec, Title: title, Status: status, Detail: detail, Fix: fix, Evidence: capLines(ev, 60)}
}

func (c Check) cmd(s string) Check { c.Cmd = s; return c }

func capLines(ls []string, n int) []string {
	var out []string
	for _, l := range ls {
		l = strings.TrimRight(l, " \t\r")
		if l == "" {
			continue
		}
		if len(l) > 220 {
			l = l[:217] + "…"
		}
		out = append(out, l)
		if len(out) == n {
			out = append(out, fmt.Sprintf("… %d more", len(ls)-n))
			break
		}
	}
	return out
}

func lines(s string) []string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return strings.Split(s, "\n")
}

func skip(sec, id, title, why string) Check { return ck(sec, id, "skip", title, why, "") }

func worst(a, b string) string {
	rank := map[string]int{"": 0, "pass": 1, "info": 1, "warn": 2, "fail": 3}
	if rank[b] > rank[a] {
		return b
	}
	return a
}

// ---------- per-port assessment (shared by the Ports map and the report) ----------

var riskyPorts = map[int]string{21: "FTP", 23: "Telnet", 25: "SMTP", 53: "DNS", 111: "RPC", 135: "MS-RPC", 139: "NetBIOS", 445: "SMB",
	2375: "Docker API (no TLS)", 2376: "Docker API", 3306: "MySQL/MariaDB", 3389: "RDP", 5432: "PostgreSQL", 5900: "VNC", 6379: "Redis",
	6443: "Kubernetes API", 8080: "admin/dev panel", 8443: "admin panel", 9000: "admin panel", 9200: "Elasticsearch", 10250: "kubelet",
	11211: "Memcached", 27017: "MongoDB"}
var riskyUDP = map[int]string{161: "SNMP", 111: "RPC", 11211: "Memcached", 1900: "SSDP", 53: "DNS"}

func invKey(l listener) string { return l.Proto + "/" + strconv.Itoa(l.Port) }

func assessListeners(ls []listener, fw *fwInfo, inv map[string]invEntry) {
	for i := range ls {
		l := &ls[i]
		l.Notes = nil
		if l.Scope != "local" {
			l.FW = fw.reach(l.Proto, l.Port)
			if l.Pub && fw.Kind == "ufw" && fw.Active && l.Scope == "public" {
				l.FW = "bypass" // Docker writes its own iptables rules ahead of ufw's
			}
		} else {
			l.FW = ""
		}
		risky := riskyPorts[l.Port]
		if l.Proto == "udp" {
			risky = riskyUDP[l.Port]
		}
		reachable := l.Scope != "local" && l.FW != "blocked"
		wide := l.Scope == "public"
		level := ""
		add := func(lv, note string) { level = worst(level, lv); l.Notes = append(l.Notes, note) }

		e, reviewed := inv[invKey(*l)]
		// a client's random UDP port (QUIC, mDNS responders, WebRTC) isn't a service anyone set up
		ephemeral := l.Proto == "udp" && l.Port >= 32768 && risky == "" && wellKnown[l.Port] == "" && !reviewed
		switch {
		case l.Port == 2375 && l.Scope != "local":
			add("fail", "Unauthenticated Docker API reachable from the network: anyone who can connect owns this machine")
		case risky != "" && wide && (l.FW == "open" || l.FW == "bypass") && !(reviewed && e.Audience == "public"):
			add("fail", risky+" is listening on every interface and the firewall lets it through")
		case risky != "" && wide && l.FW == "restricted":
			add("warn", risky+" is bound to every interface; the firewall only lets some sources in. Binding to 127.0.0.1 or the Tailscale IP is safer")
		case risky != "" && wide && l.FW == "" && !(reviewed && e.Audience == "public"):
			what := "iseall can't tell whether " + fw.Kind + " blocks it"
			if fw.Kind == "unknown" {
				what = "iseall couldn't read the firewall (needs root)"
			}
			add("warn", risky+" is bound to every interface and "+what+". Verify with an external scan")
		case risky != "" && wide && !reachable:
			add("warn", risky+" is bound to every interface; the firewall blocks it now, but binding to 127.0.0.1 removes the risk")
		}
		if l.FW == "bypass" {
			add("warn", "Published by Docker: reachable even though ufw has no rule for it. Publish as 127.0.0.1:"+strconv.Itoa(l.Port)+":… instead")
		}
		if reviewed {
			if scopeRank[l.Scope] > scopeRank[e.Audience] {
				lv := "fail"
				if !reachable || l.FW == "" || (l.FW == "restricted" && e.Audience != "local") {
					lv = "warn"
				}
				add(lv, fmt.Sprintf("Meant for %s, but bound to %s", audienceName(e.Audience), audienceName(l.Scope)))
			}
		} else if ephemeral {
			l.Notes = append(l.Notes, "Ephemeral UDP port, probably a client socket (browser QUIC/WebRTC, mDNS). Usually harmless")
		} else if l.Scope != "local" {
			add("warn", "No recorded reason or audience: say why it's open and who it's for")
		}
		if level == "" && (reviewed || l.Scope != "local") && !ephemeral {
			level = "pass"
		}
		l.Risk = map[string]string{"fail": "crit", "warn": "warn", "pass": "ok"}[level]
	}
}

func audienceName(a string) string {
	return map[string]string{"local": "this machine only", "vpn": "the tailnet/VPN", "lan": "the LAN", "public": "every interface"}[a]
}

// ---------- snapshot & diff ----------

func (r *rctx) setSnap(fn func(s *snapshot)) {
	r.snapMu.Lock()
	fn(&r.snap)
	r.snapMu.Unlock()
}

// snapshot collects the cheap state every run tracks; heavier fields (SUID) were filled in by their sections.
func (r *rctx) snapshot() snapshot {
	users := []string{}
	for _, p := range r.passwd() {
		if p.interactive() {
			users = append(users, fmt.Sprintf("%s (uid %d, %s)", p.Name, p.UID, p.Shell))
		}
	}
	keys := []string{}
	for _, k := range r.keys() {
		keys = append(keys, k.User+" "+k.Type+" "+k.FP+" "+k.Comment)
	}
	listen := []string{}
	for _, l := range r.listeners() {
		if len(l.Notes) > 0 && strings.HasPrefix(l.Notes[0], "Ephemeral") {
			continue // random client ports change every run
		}
		listen = append(listen, fmt.Sprintf("%s/%d %s %s", l.Proto, l.Port, l.Scope, firstNonEmpty(l.Ctr, l.Proc, "?")))
	}
	cron := []string{}
	for _, j := range listCron() {
		cron = append(cron, strings.TrimSpace(j.User+" "+j.Sched+" "+j.Cmd))
	}
	r.snapMu.Lock()
	s := r.snap
	r.snapMu.Unlock()
	s.At = time.Now().Unix()
	if !r.darwin {
		s.Users, s.Keys, s.Cron = users, keys, cron
		s.Sudoers = sudoersLines()
		if out, err := r.run(10*time.Second, "systemctl", "list-unit-files", "--state=enabled", "--no-legend", "--plain", "--no-pager"); err == nil {
			s.Units = []string{}
			for _, l := range lines(out) {
				if f := strings.Fields(l); len(f) > 0 {
					s.Units = append(s.Units, f[0])
				}
			}
		}
	}
	s.Listen = listen
	fw := r.fw()
	s.Firewall = []string{fw.hash()}
	if fw.Kind == "ufw" {
		for _, x := range fw.Rules {
			s.Firewall = append(s.Firewall, x.Raw)
		}
	}
	for _, p := range []*[]string{&s.Users, &s.Keys, &s.Sudoers, &s.Listen, &s.Cron, &s.Units, &s.SUID} {
		if *p != nil {
			sort.Strings(*p)
			*p = dedupe(*p)
		}
	}
	return s
}

func dedupe(s []string) []string {
	out := s[:0]
	for i, v := range s {
		if i == 0 || v != s[i-1] {
			out = append(out, v)
		}
	}
	return out
}

func firstNonEmpty(v ...string) string {
	for _, s := range v {
		if s != "" {
			return s
		}
	}
	return ""
}

func mergeSnap(prev *snapshot, cur snapshot) *snapshot {
	if prev == nil {
		return &cur
	}
	m := cur
	carry := func(dst *[]string, old []string) {
		if *dst == nil {
			*dst = old
		}
	}
	carry(&m.Users, prev.Users)
	carry(&m.Keys, prev.Keys)
	carry(&m.Sudoers, prev.Sudoers)
	carry(&m.Listen, prev.Listen)
	carry(&m.Cron, prev.Cron)
	carry(&m.Units, prev.Units)
	carry(&m.SUID, prev.SUID)
	carry(&m.Firewall, prev.Firewall)
	return &m
}

func setDiff(old, cur []string) (added, removed []string) {
	o := map[string]bool{}
	for _, v := range old {
		o[v] = true
	}
	c := map[string]bool{}
	for _, v := range cur {
		c[v] = true
		if !o[v] {
			added = append(added, v)
		}
	}
	for _, v := range old {
		if !c[v] {
			removed = append(removed, v)
		}
	}
	return
}

func diffChecks(prev *snapshot, cur snapshot) []Check {
	const sec = "changes"
	if prev == nil {
		return []Check{ck(sec, "baseline", "info", "Baseline recorded",
			"This is the first report on this machine. Users, SSH keys, sudo rules, listening ports, cron jobs, enabled units, SUID files and firewall rules were recorded; the next report flags anything that changed.", "")}
	}
	since := " since the last report (" + time.Unix(prev.At, 0).Format("2 Jan 15:04") + ")"
	type item struct {
		id, what, failLv string
		old, cur         []string
		fix              string
	}
	items := []item{
		{"users", "Login users", "fail", prev.Users, cur.Users, "Unknown user with a shell? Treat as an incident: check `last`, the journal and how it was created."},
		{"keys", "SSH authorized keys", "fail", prev.Keys, cur.Keys, "Every key must be recognised. Remove unknown keys from ~/.ssh/authorized_keys and rotate credentials from a clean device."},
		{"sudoers", "sudo rules", "fail", prev.Sudoers, cur.Sudoers, "Review /etc/sudoers and /etc/sudoers.d; run `sudo visudo -c`."},
		{"listen", "Listening ports", "warn", prev.Listen, cur.Listen, "Every new listener needs a reason, an owner and an intended audience. Record it on the Ports map."},
		{"cron", "Cron jobs", "warn", prev.Cron, cur.Cron, "Every scheduled job needs an owner and purpose. Unknown root jobs are a classic persistence trick."},
		{"units", "Enabled systemd units", "warn", prev.Units, cur.Units, "Persistence can hide in systemd services: check new units' ExecStart."},
		{"suid", "SUID binaries", "fail", prev.SUID, cur.SUID, "A new SUID file outside distro paths is a red flag. Check its package with `dpkg -S` / `rpm -qf`."},
		{"firewall", "Firewall rules", "warn", prev.Firewall, cur.Firewall, "Firewall changes should match your own change log."},
	}
	var out []Check
	quiet := []string{}
	for _, it := range items {
		if it.old == nil || it.cur == nil {
			continue
		}
		add, rem := setDiff(it.old, it.cur)
		if it.id == "firewall" { // the hash line just says "something changed"; show rules only
			add, rem = dropHash(add), dropHash(rem)
			if len(add) == 0 && len(rem) == 0 && it.old[0] != it.cur[0] {
				add = []string{"ruleset changed (" + it.cur[0] + ")"}
			}
		}
		if len(add) == 0 && len(rem) == 0 {
			quiet = append(quiet, strings.ToLower(it.what))
			continue
		}
		ev := []string{}
		for _, a := range add {
			ev = append(ev, "+ "+a)
		}
		for _, r := range rem {
			ev = append(ev, "− "+r)
		}
		lv := "warn"
		if len(add) > 0 {
			lv = it.failLv
		}
		detail := fmt.Sprintf("%d added, %d removed%s. If you didn't make this change, treat it as an incident until explained.", len(add), len(rem), since)
		out = append(out, ck(sec, it.id, lv, it.what+" changed", detail, it.fix, ev...))
	}
	if len(quiet) > 0 {
		out = append(out, ck(sec, "same", "pass", "No change in "+joinAnd(quiet), "Compared with the report of "+time.Unix(prev.At, 0).Format("2 Jan 2006 15:04")+".", ""))
	}
	return out
}

func dropHash(s []string) []string {
	var out []string
	for _, v := range s {
		if strings.Contains(v, " ") { // rule lines have spaces; the leading hash line ("ufw:1a2b…") doesn't
			out = append(out, v)
		}
	}
	return out
}

func joinAnd(s []string) string {
	if len(s) <= 1 {
		return strings.Join(s, "")
	}
	return strings.Join(s[:len(s)-1], ", ") + " and " + s[len(s)-1]
}

// ---------- manual items: things only a person can confirm ----------

type manualItem struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	How   string   `json:"how"`
	Modes []string `json:"modes"`
}

var manualItems = []manualItem{
	{"inventory", "Inventory is written down", "Hostname, OS, purpose, owner, public IP/domain, LAN IP, Tailscale IP, expected users, services and ports.", []string{"initial", "quarterly"}},
	{"recovery", "Console / provider recovery access works", "Before firewall or SSH changes, keep a second session open and confirm you can get in without SSH (keyboard+screen, cloud console, KVM).", []string{"initial", "quarterly"}},
	{"router", "Router port-forwards and UPnP reviewed", "Only intended ports are forwarded; UPnP is off or understood. iseall can't see your router.", []string{"initial", "monthly"}},
	{"cloud", "Cloud security group / provider firewall reviewed", "It should be no wider than the host firewall. Skip if this box isn't in a cloud.", []string{"initial", "monthly"}},
	{"restore", "A backup restore was tested", "A backup is not real until a restore has worked. Restore one file or database to a scratch location.", []string{"initial", "monthly", "quarterly"}},
	{"offbox", "At least one backup copy lives off this machine", "Ideally one the server itself cannot delete (ransomware / accidental rm).", []string{"initial"}},
	{"external", "External scan run from another network", "e.g. from a phone hotspot: nmap -Pn -sV --top-ports 1000 YOUR_PUBLIC_IP. Results should match the ports you marked public.", []string{"initial", "monthly", "quarterly"}},
	{"dns", "DNS records and subdomains reviewed", "No stale A/AAAA/CNAME records pointing at this server or at decommissioned services.", []string{"monthly", "quarterly"}},
	{"logs-review", "Logs reviewed for scans and admin-path probing", "404 storms, /wp-admin, /.env, /phpmyadmin probes, auth patterns.", []string{"monthly"}},
	{"creds", "Stale credentials and API tokens rotated", "Remove access for former collaborators; rotate tokens that are old or widely shared.", []string{"quarterly"}},
	{"eol", "OS lifecycle and upgrade plan reviewed", "Know when this release goes end-of-life and when you'll upgrade.", []string{"quarterly"}},
	{"alerts", "Alerts exist for logins, new keys/users and new listeners", "Alerting on successful SSH login, new user/key, sudoers change, new port, failed backup, disk > 85%, cert expiry < 14 days.", []string{"initial", "daily"}},
	{"changes", "Today's changes are in the change log", "Date, change, reason, how it was verified, rollback step.", []string{"daily", "weekly"}},
}

var manualIDs = func() map[string]bool {
	m := map[string]bool{}
	for _, it := range manualItems {
		m[it.ID] = true
	}
	return m
}()

func manualChecks(mode string) []Check {
	att := rstore.attestations()
	var out []Check
	for _, it := range manualItems {
		if !contains(it.Modes, mode) {
			continue
		}
		c := ck("manual", it.ID, "manual", it.Title, it.How, "")
		c.ID = it.ID
		if at, ok := att[it.ID]; ok {
			c.At = at
			fresh := true
			if d, ok := modeEvery[mode]; ok {
				fresh = time.Since(time.Unix(at, 0)) < d
			}
			if fresh {
				c.Status = "pass"
			}
		}
		out = append(out, c)
	}
	return out
}
