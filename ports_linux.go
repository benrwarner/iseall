//go:build linux

package main

import (
	"encoding/hex"
	"net"
	"os"
	"strconv"
	"strings"
)

func parseHexAddr(s string) (net.IP, int) {
	ipHex, portHex, ok := strings.Cut(s, ":")
	if !ok {
		return nil, 0
	}
	port, _ := strconv.ParseUint(portHex, 16, 16)
	b, err := hex.DecodeString(ipHex)
	if err != nil {
		return nil, 0
	}
	// the kernel prints each 32-bit word in host (little-endian) order
	for j := 0; j+4 <= len(b); j += 4 {
		b[j], b[j+1], b[j+2], b[j+3] = b[j+3], b[j+2], b[j+1], b[j]
	}
	ip := net.IP(b)
	if v4 := ip.To4(); v4 != nil {
		ip = v4
	}
	return ip, int(port)
}

func readSockets() []sockEnt {
	var out []sockEnt
	for _, proto := range []string{"tcp", "tcp6", "udp", "udp6"} {
		b, err := os.ReadFile("/proc/net/" + proto)
		if err != nil {
			continue
		}
		lines := strings.Split(string(b), "\n")
		for _, l := range lines[1:] {
			f := strings.Fields(l)
			if len(f) < 10 {
				continue
			}
			lip, lp := parseHexAddr(f[1])
			rip, rp := parseHexAddr(f[2])
			if lip == nil {
				continue
			}
			out = append(out, sockEnt{proto: strings.TrimSuffix(proto, "6"), lip: lip, lport: lp, rip: rip, rport: rp, state: f[3], inode: f[9]})
		}
	}
	return out
}

// inodeOwners walks /proc/*/fd once and maps socket inodes to pids.
func inodeOwners(want map[string]bool) map[string]int {
	res := make(map[string]int, len(want))
	ents, _ := os.ReadDir("/proc")
	for _, e := range ents {
		pid, err := strconv.Atoi(e.Name())
		if err != nil {
			continue
		}
		fdDir := "/proc/" + e.Name() + "/fd/"
		fds, err := os.ReadDir(fdDir)
		if err != nil {
			continue
		}
		for _, fd := range fds {
			l, err := os.Readlink(fdDir + fd.Name())
			if err != nil || !strings.HasPrefix(l, "socket:[") {
				continue
			}
			ino := l[8 : len(l)-1]
			if want[ino] {
				if _, seen := res[ino]; !seen {
					res[ino] = pid
				}
			}
		}
	}
	return res
}

func procName(pid int) string { return readTrim("/proc/" + strconv.Itoa(pid) + "/comm") }
