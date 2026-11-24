//go:build darwin

package main

import (
	"bufio"
	"encoding/binary"
	"math"
	"net"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

// macOS collectors. No cgo: everything comes from sysctl, the routing socket, getfsstat,
// and a single long-lived `iostat` child for CPU usage (Darwin has no cheap per-tick CPU counters
// outside the Mach API, which needs cgo).

// sysctlRaw returns a sysctl value padded back to size bytes
// (syscall.Sysctl strips one trailing NUL, which corrupts binary integers ending in 0x00).
func sysctlRaw(name string, size int) []byte {
	s, err := syscall.Sysctl(name)
	if err != nil {
		return nil
	}
	b := []byte(s)
	for len(b) < size {
		b = append(b, 0)
	}
	return b
}

func sysctlUint(name string) uint64 {
	b := sysctlRaw(name, 8)
	if len(b) < 8 {
		return 0
	}
	return binary.LittleEndian.Uint64(b[:8])
}

func sysctlStr(name string) string {
	s, _ := syscall.Sysctl(name)
	return strings.TrimRight(s, "\x00")
}

func bootTime() int64 {
	b := sysctlRaw("kern.boottime", 16)
	if len(b) < 8 {
		return 0
	}
	return int64(binary.LittleEndian.Uint64(b[:8]))
}

func readSysInfo() SysInfo {
	si := SysInfo{Platform: "darwin", Arch: runtime.GOARCH, Cores: runtime.NumCPU(), Version: version}
	si.Hostname, _ = os.Hostname()
	si.Hostname = strings.TrimSuffix(si.Hostname, ".local")
	si.OS = strings.TrimSpace("macOS " + sysctlStr("kern.osproductversion"))
	si.Kernel = sysctlStr("kern.osrelease")
	si.Model = sysctlStr("hw.model")
	si.CPUModel = sysctlStr("machdep.cpu.brand_string")
	si.MemTotal = memTotal()
	si.BootTime = bootTime()
	_, err := os.Stat(dockerSock)
	si.Docker = err == nil
	si.IPs = hostIPs()
	return si
}

func memTotal() uint64 { return sysctlUint("hw.memsize") }

// ---------- CPU: streamed from `iostat -n0 -w 1` ----------

var cpuBusy atomic.Uint64 // math.Float64bits of the latest busy %

func runIostat() {
	for {
		cmd := exec.Command("/usr/sbin/iostat", "-n0", "-w", "1")
		out, err := cmd.StdoutPipe()
		if err == nil && cmd.Start() == nil {
			sc := bufio.NewScanner(out)
			first := true
			for sc.Scan() {
				f := strings.Fields(sc.Text())
				if len(f) < 3 {
					continue
				}
				us, e1 := strconv.ParseFloat(f[0], 64)
				sy, e2 := strconv.ParseFloat(f[1], 64)
				if e1 != nil || e2 != nil {
					continue // header line
				}
				if first { // first row is the since-boot average
					first = false
					continue
				}
				cpuBusy.Store(math.Float64bits(us + sy))
			}
			cmd.Wait()
		}
		time.Sleep(5 * time.Second)
	}
}

// ---------- disk I/O: IOBlockStorageDriver statistics via ioreg (every 5s) ----------

var reIoBytes = regexp.MustCompile(`"Bytes \((Read|Write)\)"=(\d+)`)

func readDiskBytes() (rd, wr uint64, ok bool) {
	out, err := exec.Command("/usr/sbin/ioreg", "-c", "IOBlockStorageDriver", "-r", "-w0", "-d1").Output()
	if err != nil {
		return 0, 0, false
	}
	for _, m := range reIoBytes.FindAllSubmatch(out, -1) {
		n, _ := strconv.ParseUint(string(m[2]), 10, 64)
		if string(m[1]) == "Read" {
			rd += n
		} else {
			wr += n
		}
	}
	return rd, wr, true
}

// ---------- network: per-interface byte counters from the routing socket ----------

var ifNames = struct {
	sync.Mutex
	m  map[int]string
	at time.Time
}{}

func ifName(idx int) string {
	ifNames.Lock()
	defer ifNames.Unlock()
	if ifNames.m == nil || time.Since(ifNames.at) > time.Minute || ifNames.m[idx] == "" {
		ifNames.m = map[int]string{}
		ifs, _ := net.Interfaces()
		for _, i := range ifs {
			ifNames.m[i.Index] = i.Name
		}
		ifNames.at = time.Now()
	}
	return ifNames.m[idx]
}

func readIfCounters() map[string][2]uint64 {
	rib, err := syscall.RouteRIB(syscall.NET_RT_IFLIST, 0)
	if err != nil {
		return nil
	}
	msgs, err := syscall.ParseRoutingMessage(rib)
	if err != nil {
		return nil
	}
	out := map[string][2]uint64{}
	for _, m := range msgs {
		im, ok := m.(*syscall.InterfaceMessage)
		if !ok {
			continue
		}
		name := ifName(int(im.Header.Index))
		if name == "" || name == "lo0" {
			continue
		}
		out[name] = [2]uint64{uint64(im.Header.Data.Ibytes), uint64(im.Header.Data.Obytes)}
	}
	return out
}

// if_data counters are 32-bit on Darwin; tolerate one wrap between samples.
func delta32(cur, prev uint64) uint64 {
	if cur >= prev {
		return cur - prev
	}
	return cur + (1 << 32) - prev
}

// isVirtualIface: only en* are real NICs on a Mac (utun = VPN/Tailscale, bridge/awdl/llw/anpi/ap/gif/stf are virtual).
func isVirtualIface(name string) bool { return !strings.HasPrefix(name, "en") }

// ---------- sampler ----------

type sampler struct {
	prevT    time.Time
	prevNet  map[string][2]uint64
	diskAt   time.Time
	diskPrev [2]uint64
	diskRate [2]float64
	boot     int64
}

var lastProcCount atomic.Int64

func newSampler() *sampler {
	go runIostat()
	return &sampler{prevNet: map[string][2]uint64{}, boot: bootTime()}
}

func (s *sampler) sample() Sample {
	now := time.Now()
	dt := now.Sub(s.prevT).Seconds()
	first := s.prevT.IsZero()
	s.prevT = now
	smp := Sample{T: now.UnixMilli(), Thr: -1}

	smp.CPU = round1(math.Float64frombits(cpuBusy.Load()))

	// memory, Activity-Monitor style: used = total - free - file cache - purgeable
	ps := sysctlUint("hw.pagesize")
	if ps == 0 {
		ps = uint64(os.Getpagesize())
	}
	smp.MemT = memTotal()
	free := (sysctlUint("vm.page_free_count") + sysctlUint("vm.page_speculative_count")) * ps
	cached := (sysctlUint("vm.page_pageable_external_count") + sysctlUint("vm.page_purgeable_count")) * ps
	if free+cached <= smp.MemT {
		smp.MemU = smp.MemT - free - cached
	}
	smp.MemC = cached
	if b := sysctlRaw("vm.swapusage", 32); len(b) >= 24 {
		smp.SwapT = binary.LittleEndian.Uint64(b[0:8])
		smp.SwapU = binary.LittleEndian.Uint64(b[16:24])
	}

	// struct loadavg { fixpt_t ldavg[3]; long fscale; }
	if b := sysctlRaw("vm.loadavg", 24); len(b) >= 24 {
		fscale := float64(binary.LittleEndian.Uint64(b[16:24]))
		if fscale > 0 {
			for i := 0; i < 3; i++ {
				smp.Load[i] = math.Round(float64(binary.LittleEndian.Uint32(b[i*4:]))/fscale*100) / 100
			}
		}
	}
	if s.boot > 0 {
		smp.Up = float64(now.Unix() - s.boot)
	}
	smp.Procs = int(lastProcCount.Load())

	if cur := readIfCounters(); cur != nil {
		for name, c := range cur {
			p, ok := s.prevNet[name]
			if !ok || first || dt <= 0 {
				continue
			}
			r := IfRate{Name: name, Rx: math.Round(float64(delta32(c[0], p[0])) / dt), Tx: math.Round(float64(delta32(c[1], p[1])) / dt)}
			if r.Rx > 0 || r.Tx > 0 || !isVirtualIface(name) {
				smp.Net = append(smp.Net, r)
			}
			if !isVirtualIface(name) {
				smp.Rx += r.Rx
				smp.Tx += r.Tx
			}
		}
		s.prevNet = cur
	}

	if now.Sub(s.diskAt) >= 5*time.Second {
		if rd, wr, ok := readDiskBytes(); ok {
			if !s.diskAt.IsZero() {
				el := now.Sub(s.diskAt).Seconds()
				if rd >= s.diskPrev[0] && wr >= s.diskPrev[1] {
					s.diskRate = [2]float64{math.Round(float64(rd-s.diskPrev[0]) / el), math.Round(float64(wr-s.diskPrev[1]) / el)}
				}
			}
			s.diskPrev = [2]uint64{rd, wr}
			s.diskAt = now
		}
	}
	smp.DR, smp.DW = s.diskRate[0], s.diskRate[1]
	smp.Disk = []IfRate{{Name: "disk", Rx: smp.DR, Tx: smp.DW}}
	return smp
}

// ---------- filesystems ----------

var macFS = map[string]bool{"apfs": true, "hfs": true, "exfat": true, "msdos": true, "ntfs": true, "smbfs": true, "nfs": true, "afpfs": true}

func readMounts() []Mount {
	n, err := syscall.Getfsstat(nil, 2 /* MNT_NOWAIT: never block on a dead network mount */)
	if err != nil || n == 0 {
		return nil
	}
	buf := make([]syscall.Statfs_t, n)
	n, err = syscall.Getfsstat(buf, 2)
	if err != nil {
		return nil
	}
	var out []Mount
	for _, st := range buf[:n] {
		fs := cstr(st.Fstypename[:])
		path := cstr(st.Mntonname[:])
		if !macFS[fs] || strings.HasPrefix(path, "/System/Volumes/") || strings.HasPrefix(path, "/Library/Developer/") || strings.HasPrefix(path, "/private/var/") {
			continue
		}
		bs := uint64(st.Bsize)
		m := Mount{Dev: cstr(st.Mntfromname[:]), Path: path, FS: fs, RO: st.Flags&0x1 != 0}
		m.Total = st.Blocks * bs
		m.Free = st.Bavail * bs
		// APFS volumes share their container: "used" is everything that isn't available.
		m.Used = m.Total - m.Free
		if fs != "apfs" {
			m.Used = (st.Blocks - st.Bfree) * bs
		}
		if st.Files > 0 && st.Files < 1<<40 {
			m.Inode = round1(float64(st.Files-st.Ffree) * 100 / float64(st.Files))
		}
		out = append(out, m)
	}
	return out
}

func readBlockDevs() []BlockDev { return []BlockDev{} }
