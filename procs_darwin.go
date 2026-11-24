//go:build darwin

package main

import (
	"bufio"
	"bytes"
	"context"
	"net/http"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// macOS process list from ps(1): it reads every user's CPU time and RSS without root,
// costs ~20ms for a few hundred processes, and needs no cgo.

func cgroupTags(pid int) (ctrID, unit string) { return "", "" }

type macProcCache struct {
	exe  string
	secs float64
}

var procs = struct {
	sync.Mutex
	prev  map[int]macProcCache
	prevT time.Time
}{prev: map[int]macProcCache{}}

func runPS(args ...string) []byte {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	out, _ := exec.CommandContext(ctx, "/bin/ps", args...).Output()
	return out
}

// fieldsN splits off the first n whitespace-separated fields and returns the remainder untouched.
func fieldsN(s string, n int) ([]string, string) {
	out := make([]string, 0, n)
	for len(out) < n {
		s = strings.TrimLeft(s, " \t")
		if s == "" {
			return out, ""
		}
		i := strings.IndexAny(s, " \t")
		if i < 0 {
			return append(out, s), ""
		}
		out = append(out, s[:i])
		s = s[i:]
	}
	return out, strings.TrimLeft(s, " \t")
}

// parseClock turns ps "time"/"etime" ([[dd-]hh:]mm:ss[.cc]) into seconds.
func parseClock(s string) float64 {
	var days float64
	if d, rest, ok := strings.Cut(s, "-"); ok {
		days, _ = strconv.ParseFloat(d, 64)
		s = rest
	}
	var t float64
	for _, p := range strings.Split(s, ":") {
		v, _ := strconv.ParseFloat(p, 64)
		t = t*60 + v
	}
	return days*86400 + t
}

func exeNames() map[int]string {
	m := map[int]string{}
	sc := bufio.NewScanner(bytes.NewReader(runPS("-axo", "pid=,comm=")))
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		f, rest := fieldsN(sc.Text(), 1)
		if len(f) == 1 {
			pid, _ := strconv.Atoi(f[0])
			m[pid] = rest
		}
	}
	return m
}

func listProcs(bootTime int64) []procInfo {
	out := runPS("-axww", "-o", "pid=,ppid=,user=,stat=,nice=,rss=,time=,%cpu=,etime=,args=")
	exes := exeNames()
	procs.Lock()
	defer procs.Unlock()
	now := time.Now()
	dt := now.Sub(procs.prevT).Seconds()
	procs.prevT = now
	next := make(map[int]macProcCache, len(procs.prev))
	res := make([]procInfo, 0, 512)
	sc := bufio.NewScanner(bytes.NewReader(out))
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		f, args := fieldsN(sc.Text(), 9)
		if len(f) < 9 {
			continue
		}
		pid, err := strconv.Atoi(f[0])
		if err != nil {
			continue
		}
		ppid, _ := strconv.Atoi(f[1])
		nice, _ := strconv.Atoi(f[4])
		rss, _ := strconv.ParseUint(f[5], 10, 64)
		secs := parseClock(f[6])
		pcpu, _ := strconv.ParseFloat(f[7], 64)
		exe := exes[pid]
		name := filepath.Base(exe)
		if exe == "" {
			name, _, _ = strings.Cut(args, " ")
			name = filepath.Base(name)
		}
		st := f[3][:1]
		switch st {
		case "U":
			st = "D" // uninterruptible wait
		case "I":
			st = "S" // idle (>20s asleep)
		}
		if len(args) > 600 {
			args = args[:600] + "…"
		}
		p := procInfo{PID: pid, PPID: ppid, Name: name, User: f[2], State: st, Nice: nice, RSS: rss * 1024,
			Start: now.Unix() - int64(parseClock(f[8])), Cmd: args}
		// CPU% from the change in cumulative CPU time; ps's own %cpu is a decaying average and lags.
		if c, ok := procs.prev[pid]; ok && c.exe == exe && dt > 0 && secs >= c.secs {
			p.CPU = round1((secs - c.secs) / dt * 100)
		} else {
			p.CPU = pcpu
		}
		next[pid] = macProcCache{exe: exe, secs: secs}
		res = append(res, p)
	}
	procs.prev = next
	lastProcCount.Store(int64(len(res)))
	return res
}

func handleProcDetail(w http.ResponseWriter, r *http.Request) {
	pid, err := strconv.Atoi(r.PathValue("pid"))
	if err != nil {
		httpErr(w, 400, "bad pid")
		return
	}
	ps := strconv.Itoa(pid)
	d := map[string]any{"pid": pid}
	if a := strings.TrimSpace(string(runPS("-ww", "-p", ps, "-o", "args="))); a != "" {
		d["argv"] = strings.Fields(a)
	}
	d["exe"] = strings.TrimSpace(string(runPS("-p", ps, "-o", "comm=")))
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	if out, _ := exec.CommandContext(ctx, "/usr/sbin/lsof", "-nP", "-p", ps, "-Ffn").Output(); len(out) > 0 {
		fds := 0
		fd := ""
		for _, l := range strings.Split(string(out), "\n") {
			if l == "" {
				continue
			}
			switch l[0] {
			case 'f':
				fd = l[1:]
				if _, e := strconv.Atoi(fd); e == nil {
					fds++
				}
			case 'n':
				if fd == "cwd" {
					d["cwd"] = l[1:]
				}
			}
		}
		d["fds"] = fds
	}
	var kids []int
	sc := bufio.NewScanner(bytes.NewReader(runPS("-axo", "pid=,ppid=")))
	for sc.Scan() {
		f := strings.Fields(sc.Text())
		if len(f) == 2 && f[1] == ps {
			if k, err := strconv.Atoi(f[0]); err == nil {
				kids = append(kids, k)
			}
		}
	}
	d["children"] = kids
	writeJSON(w, r, d)
}
