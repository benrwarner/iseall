package main

import (
	"context"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const ufwSample = `Status: active
Logging: on (low)
Default: deny (incoming), allow (outgoing), disabled (routed)
New profiles: skip

To                         Action      From
--                         ------      ----
22/tcp                     ALLOW IN    Anywhere                   # ssh
80,443/tcp                 ALLOW IN    Anywhere
8765                       ALLOW IN    100.64.0.0/10
Anywhere on tailscale0     ALLOW IN    Anywhere
6000:6007/udp              ALLOW IN    192.168.1.0/24
5432                       DENY IN     Anywhere
22/tcp (v6)                ALLOW IN    Anywhere (v6)              # ssh
`

func TestParseUFW(t *testing.T) {
	f := parseUFW(context.Background(), ufwSample)
	if !f.Active || f.DefaultIn != "deny" {
		t.Fatalf("active=%v default=%q", f.Active, f.DefaultIn)
	}
	cases := []struct {
		proto string
		port  int
		want  string
	}{
		{"tcp", 22, "open"},
		{"tcp", 443, "open"},
		{"tcp", 80, "open"},
		{"udp", 443, "restricted"}, // only the tailscale0 rule matches udp
		{"tcp", 8765, "restricted"},
		{"udp", 6003, "restricted"},
		{"tcp", 5432, "restricted"}, // first match wins: the tailscale0 allow-all precedes the deny
		{"tcp", 3306, "restricted"}, // allowed on tailscale0 only
	}
	for _, c := range cases {
		if got := f.reach(c.proto, c.port); got != c.want {
			t.Errorf("reach(%s/%d) = %q, want %q", c.proto, c.port, got, c.want)
		}
	}
	if !strings.Contains(f.Rules[0].Comment, "ssh") {
		t.Errorf("comment not parsed: %+v", f.Rules[0])
	}
}

func TestReachNoFirewall(t *testing.T) {
	if got := (&fwInfo{Kind: "none"}).reach("tcp", 6379); got != "open" {
		t.Fatalf("got %q", got)
	}
	strict := parseUFW(context.Background(), "Status: active\nDefault: deny (incoming), allow (outgoing)\n\nTo  Action  From\n--  ------  ----\n")
	if got := strict.reach("tcp", 6379); got != "blocked" {
		t.Fatalf("got %q", got)
	}
	deny := parseUFW(context.Background(), "Status: active\nDefault: allow (incoming), allow (outgoing)\n\nTo  Action  From\n--  ------  ----\n5432                       DENY IN     Anywhere\n")
	if got := deny.reach("tcp", 5432); got != "blocked" {
		t.Fatalf("deny rule: got %q", got)
	}
	if got := deny.reach("tcp", 80); got != "open" {
		t.Fatalf("default allow: got %q", got)
	}
}

func TestScopeOf(t *testing.T) {
	for ip, want := range map[string]string{"0.0.0.0": "public", "::": "public", "127.0.0.1": "local", "::1": "local",
		"100.102.3.4": "vpn", "fd7a:115c:a1e0::1": "vpn", "192.168.1.10": "lan", "10.0.0.2": "lan"} {
		if got := scopeOf(net.ParseIP(ip)); got != want {
			t.Errorf("scopeOf(%s) = %s, want %s", ip, got, want)
		}
	}
}

func TestAssessListeners(t *testing.T) {
	none := &fwInfo{Kind: "none"}
	ufw := parseUFW(context.Background(), ufwSample)
	ls := []listener{
		{Proto: "tcp", Port: 6379, Scope: "public", Proc: "redis-server"}, // redis wide open, no firewall
		{Proto: "tcp", Port: 5432, Scope: "public", Proc: "postgres"},     // tested with ufw: blocked
		{Proto: "tcp", Port: 2375, Scope: "lan", Proc: "dockerd"},         // docker API on LAN
		{Proto: "tcp", Port: 8080, Scope: "local", Proc: "app"},           // local, unreviewed
		{Proto: "tcp", Port: 443, Scope: "public", Proc: "nginx"},         // reviewed public
		{Proto: "tcp", Port: 9000, Scope: "public", Proc: "portainer"},    // reviewed as vpn-only but bound wide
		{Proto: "tcp", Port: 3000, Scope: "public", Proc: "x", Pub: true}, // docker-published under ufw
	}
	inv := map[string]invEntry{"tcp/443": {Reason: "site", Audience: "public"}, "tcp/9000": {Reason: "admin", Audience: "vpn"}}

	a := append([]listener{}, ls...)
	assessListeners(a, none, inv)
	want := []string{"crit", "crit", "crit", "", "ok", "crit", "warn"}
	for i, l := range a {
		if l.Risk != want[i] {
			t.Errorf("no-fw %s/%d risk=%q want %q notes=%v", l.Proto, l.Port, l.Risk, want[i], l.Notes)
		}
	}

	b := append([]listener{}, ls...)
	assessListeners(b, ufw, inv)
	if b[1].FW != "restricted" || b[1].Risk != "warn" {
		t.Errorf("postgres under ufw: fw=%q risk=%q", b[1].FW, b[1].Risk)
	}
	if b[6].FW != "bypass" || b[6].Risk != "warn" {
		t.Errorf("docker-published under ufw: fw=%q risk=%q", b[6].FW, b[6].Risk)
	}
	if b[4].FW != "open" || b[4].Risk != "ok" {
		t.Errorf("nginx: fw=%q risk=%q", b[4].FW, b[4].Risk)
	}
}

func TestDiffChecks(t *testing.T) {
	if c := diffChecks(nil, snapshot{}); len(c) != 1 || c[0].Status != "info" {
		t.Fatalf("baseline: %+v", c)
	}
	prev := &snapshot{At: 1, Users: []string{"a"}, Keys: []string{"k1"}, Listen: []string{"tcp/22 public sshd"}, Firewall: []string{"ufw:aa", "22/tcp ALLOW IN Anywhere"}}
	cur := snapshot{Users: []string{"a", "evil"}, Keys: []string{"k1"}, Listen: []string{"tcp/22 public sshd", "tcp/4444 public nc"}, Firewall: []string{"ufw:bb", "22/tcp ALLOW IN Anywhere"}}
	got := map[string]string{}
	for _, c := range diffChecks(prev, cur) {
		got[c.ID] = c.Status
	}
	if got["changes-users"] != "fail" || got["changes-listen"] != "warn" || got["changes-firewall"] != "warn" || got["changes-same"] != "pass" {
		t.Fatalf("diff: %v", got)
	}
	m := mergeSnap(prev, snapshot{Users: []string{"a"}})
	if len(m.Keys) != 1 || len(m.Listen) != 1 {
		t.Fatalf("carry forward failed: %+v", m)
	}
}

func TestAuthKeyFingerprint(t *testing.T) {
	// known key + fingerprint from ssh-keygen -lf
	dir := t.TempDir()
	if err := mkdirWrite(dir+"/.ssh/authorized_keys", "command=\"x\" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl me@laptop\n# comment\n"); err != nil {
		t.Fatal(err)
	}
	ks := readAuthKeys([]pwEnt{{Name: "u", Home: dir, Shell: "/bin/bash"}})
	if len(ks) != 1 || ks[0].Type != "ssh-ed25519" || !strings.HasPrefix(ks[0].FP, "SHA256:") || !strings.HasPrefix(ks[0].Comment, "me@laptop") {
		t.Fatalf("%+v", ks)
	}
}

func TestOSEOL(t *testing.T) {
	if _, ok := osEOL(map[string]string{"ID": "dietpi", "ID_LIKE": "debian", "VERSION_ID": "12"}); !ok {
		t.Error("debian-like should map to debian")
	}
	if _, ok := osEOL(map[string]string{"ID": "macos", "VERSION_ID": "14.6.1"}); !ok {
		t.Error("macos major version lookup")
	}
}

func mkdirWrite(p, content string) error {
	if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
		return err
	}
	return os.WriteFile(p, []byte(content), 0600)
}

func TestAgentReportTemplate(t *testing.T) {
	rep := &Report{ID: "r1", Mode: "initial", Host: "box", OS: "Debian 12", Started: 1, Finished: 30, Root: true,
		Counts:   map[string]int{"fail": 1, "warn": 0, "pass": 1},
		Sections: []string{"changes", "ports", "manual"},
		Checks: []Check{
			{ID: "ports-risky", Sec: "ports", Title: "1 dangerous exposure", Status: "fail", Detail: "Redis is open", Fix: "bind 127.0.0.1", Cmd: "sudo ss -tulnp", Evidence: []string{"tcp/6379 redis on 0.0.0.0 ```"}},
			{ID: "ports-ok", Sec: "ports", Title: "fine", Status: "pass"},
			{ID: "restore", Sec: "manual", Title: "Restore tested", Status: "manual"},
		},
		Ports: []listener{{Proto: "tcp", Port: 6379, Addrs: []string{"0.0.0.0"}, Proc: "redis-server", PID: 42, Scope: "public", FW: "open", Risk: "crit", Notes: []string{"Redis | open"}}},
		Raw:   []rawOut{{Cmd: "ss -tulnp", Why: "listeners", Output: "tcp LISTEN 0 511 0.0.0.0:6379"}},
	}
	md, err := renderAgentReport(rep)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"# Server security brief: box", "| 6379/tcp | `0.0.0.0` | all interfaces | redis-server | 42 |", "Redis \\| open",
		"### 1. [FAIL] 1 dangerous exposure", "````text", "### `ss -tulnp`", "0.0.0.0:6379", "- [ ] **Restore tested**", "## Instructions for the agent"} {
		if !strings.Contains(md, want) {
			t.Errorf("brief missing %q", want)
		}
	}
	if strings.Contains(md, "<no value>") {
		t.Error("template printed <no value>")
	}
}

func TestRedact(t *testing.T) {
	in := "DB_PASSWORD=hunter2 api_key: abc123 url=https://bob:s3cret@host/x PasswordAuthentication no"
	out := redact(in)
	for _, leak := range []string{"hunter2", "abc123", "s3cret"} {
		if strings.Contains(out, leak) {
			t.Errorf("leaked %q in %q", leak, out)
		}
	}
	if !strings.Contains(out, "PasswordAuthentication no") {
		t.Errorf("over-redacted: %q", out)
	}
}
