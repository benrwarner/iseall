//go:build darwin

package main

import (
	"context"
	"net"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Sockets on macOS come from lsof (no /proc). The sockEnt "inode" field carries the owning pid,
// so the shared handlePorts logic works unchanged. Without root lsof only sees this user's processes.

var lsofStates = map[string]string{"LISTEN": "0A", "ESTABLISHED": "01", "SYN_SENT": "02", "SYN_RECEIVED": "03", "FIN_WAIT_1": "04",
	"FIN_WAIT_2": "05", "TIME_WAIT": "06", "CLOSED": "07", "CLOSE_WAIT": "08", "LAST_ACK": "09", "CLOSING": "0B"}

var sockProcNames sync.Map // pid → command name seen by lsof

// splitLsofAddr parses lsof addresses: "*:5353", "127.0.0.1:631", "[::1]:631", "[fe80::1%lo0]:123".
func splitLsofAddr(s string, v6 bool) (net.IP, int) {
	i := strings.LastIndexByte(s, ':')
	if i < 0 {
		return nil, 0
	}
	host, ps := strings.Trim(s[:i], "[]"), s[i+1:]
	port, _ := strconv.Atoi(ps)
	if host == "*" {
		if v6 {
			return net.IPv6unspecified, port
		}
		return net.IPv4zero, port
	}
	host, _, _ = strings.Cut(host, "%")
	return net.ParseIP(host), port
}

func readSockets() []sockEnt {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	out, _ := exec.CommandContext(ctx, "/usr/sbin/lsof", "-nP", "-i", "-FpctPnT").Output()
	var res []sockEnt
	var pid, typ, proto, name, state string
	flush := func() {
		if name == "" || pid == "" {
			return
		}
		v6 := typ == "IPv6"
		e := sockEnt{proto: strings.ToLower(proto), inode: pid, rip: net.IPv4zero}
		local, remote, hasRemote := strings.Cut(name, "->")
		e.lip, e.lport = splitLsofAddr(local, v6)
		if hasRemote {
			e.rip, e.rport = splitLsofAddr(remote, v6)
		}
		if e.lip == nil || e.rip == nil || e.lport == 0 || (e.proto != "tcp" && e.proto != "udp") {
			return
		}
		switch {
		case e.proto == "udp":
			e.state = "07"
			if hasRemote {
				e.state = "01"
			}
		case lsofStates[state] != "":
			e.state = lsofStates[state]
		default:
			return
		}
		res = append(res, e)
	}
	for _, l := range strings.Split(string(out), "\n") {
		if l == "" {
			continue
		}
		v := l[1:]
		switch l[0] {
		case 'p':
			flush()
			pid, name = v, ""
		case 'c':
			if n, err := strconv.Atoi(pid); err == nil {
				sockProcNames.Store(n, v)
			}
		case 'f':
			flush()
			typ, proto, name, state = "", "", "", ""
		case 't':
			typ = v
		case 'P':
			proto = v
		case 'n':
			name = v
		case 'T':
			if s, ok := strings.CutPrefix(v, "ST="); ok {
				state = s
			}
		}
	}
	flush()
	return res
}

func inodeOwners(want map[string]bool) map[string]int {
	res := make(map[string]int, len(want))
	for k := range want {
		if n, err := strconv.Atoi(k); err == nil {
			res[k] = n
		}
	}
	return res
}

func procName(pid int) string {
	if v, ok := sockProcNames.Load(pid); ok {
		return v.(string)
	}
	return strings.TrimSpace(string(runPS("-p", strconv.Itoa(pid), "-o", "ucomm=")))
}
