package main

import (
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

type procInfo struct {
	PID     int     `json:"pid"`
	PPID    int     `json:"ppid"`
	Name    string  `json:"name"`
	User    string  `json:"user"`
	State   string  `json:"st"`
	CPU     float64 `json:"cpu"`
	RSS     uint64  `json:"rss"`
	Threads int     `json:"thr"`
	Nice    int     `json:"ni"`
	Start   int64   `json:"start"`
	Cmd     string  `json:"cmd"`
	Kernel  bool    `json:"k,omitempty"`
	Ctr     string  `json:"ctr,omitempty"`
	Unit    string  `json:"unit,omitempty"`
}

// ---------- /etc/passwd ----------

var users = struct {
	sync.Mutex
	m     map[uint32]string
	mtime time.Time
}{}

func refreshUsers() {
	if st, err := os.Stat("/etc/passwd"); err == nil && st.ModTime() != users.mtime {
		users.mtime = st.ModTime()
		users.m = map[uint32]string{}
		b, _ := os.ReadFile("/etc/passwd")
		for _, l := range strings.Split(string(b), "\n") {
			f := strings.Split(l, ":")
			if len(f) > 3 {
				id, _ := strconv.ParseUint(f[2], 10, 32)
				users.m[uint32(id)] = f[0]
			}
		}
	}
}

func userName(uid uint32) string {
	users.Lock()
	defer users.Unlock()
	refreshUsers()
	if n, ok := users.m[uid]; ok {
		return n
	}
	return strconv.FormatUint(uint64(uid), 10)
}

func userExists(name string) bool {
	users.Lock()
	defer users.Unlock()
	refreshUsers()
	for _, n := range users.m {
		if n == name {
			return true
		}
	}
	return false
}

func (h *hub) handleProcs(w http.ResponseWriter, r *http.Request) {
	ps := listProcs(h.info.BootTime)
	mt := memTotal()
	writeJSON(w, r, map[string]any{"procs": ps, "memTotal": mt, "cores": h.info.Cores})
}

var signals = map[string]syscall.Signal{"TERM": syscall.SIGTERM, "KILL": syscall.SIGKILL, "HUP": syscall.SIGHUP,
	"INT": syscall.SIGINT, "STOP": syscall.SIGSTOP, "CONT": syscall.SIGCONT, "USR1": syscall.SIGUSR1, "USR2": syscall.SIGUSR2}

func handleSignal(w http.ResponseWriter, r *http.Request) {
	var req struct {
		PID  int    `json:"pid"`
		Sig  string `json:"sig"`
		Nice *int   `json:"nice"`
	}
	if readJSON(r, &req) != nil || req.PID <= 1 || req.PID == os.Getpid() {
		httpErr(w, 400, "refusing to signal that process")
		return
	}
	if req.Nice != nil {
		if err := syscall.Setpriority(syscall.PRIO_PROCESS, req.PID, *req.Nice); err != nil {
			httpErr(w, 500, err.Error())
			return
		}
		ok(w, r)
		return
	}
	sig, found := signals[req.Sig]
	if !found {
		httpErr(w, 400, "unknown signal")
		return
	}
	if err := syscall.Kill(req.PID, sig); err != nil {
		httpErr(w, 500, err.Error())
		return
	}
	ok(w, r)
}
