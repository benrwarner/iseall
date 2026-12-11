package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// invEntry records why a port is open and who it is meant for (the checklist's golden rule).
type invEntry struct {
	Reason   string `json:"reason"`
	Audience string `json:"audience"` // local | vpn | lan | public
	Owner    string `json:"owner,omitempty"`
	At       int64  `json:"at"`
}

type changeEntry struct {
	At       int64  `json:"at"`
	Date     string `json:"date"`
	Change   string `json:"change"`
	Reason   string `json:"reason"`
	Verified string `json:"verified"`
	Rollback string `json:"rollback"`
}

// snapshot is what each run remembers so the next one can say what changed.
// A nil slice means "not collected in that run" and is carried forward.
type snapshot struct {
	At       int64    `json:"at"`
	Users    []string `json:"users"`
	Keys     []string `json:"keys"`
	Sudoers  []string `json:"sudoers"`
	Listen   []string `json:"listen"`
	Cron     []string `json:"cron"`
	Units    []string `json:"units"`
	SUID     []string `json:"suid"`
	Firewall []string `json:"firewall"`
}

type reportStore struct {
	mu        sync.Mutex
	path      string
	Inventory map[string]invEntry `json:"inventory"`
	Attest    map[string]int64    `json:"attest"`
	Changes   []changeEntry       `json:"changes"`
	Baseline  *snapshot           `json:"baseline,omitempty"`
	Target    string              `json:"target,omitempty"`
	Reports   []*Report           `json:"reports"` // newest first
}

const keepReports = 15

var rstore = &reportStore{Inventory: map[string]invEntry{}, Attest: map[string]int64{}}

func (s *reportStore) load() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if cfg.path == "" {
		return
	}
	s.path = filepath.Join(filepath.Dir(cfg.path), "report.json")
	b, err := os.ReadFile(s.path)
	if err != nil {
		return
	}
	if err := json.Unmarshal(b, s); err != nil {
		log.Printf("report store: %v", err)
	}
	if s.Inventory == nil {
		s.Inventory = map[string]invEntry{}
	}
	if s.Attest == nil {
		s.Attest = map[string]int64{}
	}
}

// saveLocked writes atomically; callers hold s.mu.
func (s *reportStore) saveLocked() error {
	if s.path == "" {
		return nil
	}
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	os.MkdirAll(filepath.Dir(s.path), 0700)
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *reportStore) inventory() map[string]invEntry {
	s.mu.Lock()
	defer s.mu.Unlock()
	m := make(map[string]invEntry, len(s.Inventory))
	for k, v := range s.Inventory {
		m[k] = v
	}
	return m
}

func (s *reportStore) attestations() map[string]int64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	m := make(map[string]int64, len(s.Attest))
	for k, v := range s.Attest {
		m[k] = v
	}
	return m
}

type reportSummary struct {
	ID       string         `json:"id"`
	Mode     string         `json:"mode"`
	Started  int64          `json:"started"`
	Finished int64          `json:"finished"`
	Counts   map[string]int `json:"counts"`
}

// ---------- HTTP ----------

func handleReport(w http.ResponseWriter, r *http.Request) {
	rstore.mu.Lock()
	sums := make([]reportSummary, 0, len(rstore.Reports))
	for _, x := range rstore.Reports {
		sums = append(sums, reportSummary{x.ID, x.Mode, x.Started, x.Finished, x.Counts})
	}
	var latest *Report
	if len(rstore.Reports) > 0 {
		latest = rstore.Reports[0]
	}
	changes := rstore.Changes
	if changes == nil {
		changes = []changeEntry{}
	}
	res := map[string]any{"reports": sums, "latest": latest, "inventory": rstore.Inventory, "attest": rstore.Attest,
		"changes": changes, "target": rstore.Target, "job": currentJob(), "manual": manualItems}
	writeJSON(w, r, res)
	rstore.mu.Unlock()
}

func handleReportGet(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	rstore.mu.Lock()
	defer rstore.mu.Unlock()
	for _, x := range rstore.Reports {
		if x.ID == id {
			writeJSON(w, r, x)
			return
		}
	}
	httpErr(w, 404, "report not found")
}

var reTarget = regexp.MustCompile(`^[a-zA-Z0-9.:\-\[\]]{1,253}$`)

func handleReportRun(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mode       string `json:"mode"`
		Target     string `json:"target"`
		Authorized bool   `json:"authorized"`
	}
	if err := readJSON(r, &req); err != nil {
		httpErr(w, 400, "bad request")
		return
	}
	if _, ok := modeSections[req.Mode]; !ok {
		httpErr(w, 400, "unknown mode")
		return
	}
	req.Target = strings.TrimSpace(req.Target)
	req.Target = strings.TrimSuffix(strings.TrimPrefix(strings.TrimPrefix(req.Target, "https://"), "http://"), "/")
	if req.Target != "" && (!reTarget.MatchString(req.Target) || strings.HasPrefix(req.Target, "-")) {
		httpErr(w, 400, "target must be a hostname or IP address")
		return
	}
	if req.Target != "" && !req.Authorized {
		httpErr(w, 400, "confirm you own or are authorized to scan this target")
		return
	}
	if err := startReport(req.Mode, req.Target); err != nil {
		httpErr(w, 409, err.Error())
		return
	}
	rstore.mu.Lock()
	if req.Target != "" {
		rstore.Target = req.Target
	}
	rstore.mu.Unlock()
	writeJSON(w, r, currentJob())
}

var reInvKey = regexp.MustCompile(`^(tcp|udp)/\d{1,5}$`)
var audiences = map[string]bool{"local": true, "vpn": true, "lan": true, "public": true}

func handleInventory(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Key      string `json:"key"`
		Reason   string `json:"reason"`
		Audience string `json:"audience"`
		Owner    string `json:"owner"`
	}
	if err := readJSON(r, &req); err != nil || !reInvKey.MatchString(req.Key) {
		httpErr(w, 400, "bad port key")
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	rstore.mu.Lock()
	defer rstore.mu.Unlock()
	if req.Reason == "" && req.Audience == "" {
		delete(rstore.Inventory, req.Key)
	} else {
		if !audiences[req.Audience] {
			httpErr(w, 400, "pick who this port is for")
			return
		}
		if req.Reason == "" {
			httpErr(w, 400, "say why this port is open")
			return
		}
		rstore.Inventory[req.Key] = invEntry{Reason: clip(req.Reason, 200), Audience: req.Audience, Owner: clip(strings.TrimSpace(req.Owner), 80), At: time.Now().Unix()}
	}
	if err := rstore.saveLocked(); err != nil {
		httpErr(w, 500, err.Error())
		return
	}
	ok(w, r)
}

func handleAttest(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID   string `json:"id"`
		Done bool   `json:"done"`
	}
	if err := readJSON(r, &req); err != nil || !manualIDs[req.ID] {
		httpErr(w, 400, "unknown item")
		return
	}
	rstore.mu.Lock()
	defer rstore.mu.Unlock()
	if req.Done {
		rstore.Attest[req.ID] = time.Now().Unix()
	} else {
		delete(rstore.Attest, req.ID)
	}
	rstore.saveLocked()
	ok(w, r)
}

func handleChangeLog(w http.ResponseWriter, r *http.Request) {
	var req struct {
		changeEntry
		Delete *int64 `json:"delete"`
	}
	if err := readJSON(r, &req); err != nil {
		httpErr(w, 400, "bad request")
		return
	}
	rstore.mu.Lock()
	defer rstore.mu.Unlock()
	if req.Delete != nil {
		out := rstore.Changes[:0]
		for _, c := range rstore.Changes {
			if c.At != *req.Delete {
				out = append(out, c)
			}
		}
		rstore.Changes = out
	} else {
		c := req.changeEntry
		c.Change = clip(strings.TrimSpace(c.Change), 300)
		if c.Change == "" {
			httpErr(w, 400, "describe the change")
			return
		}
		c.Date = clip(strings.TrimSpace(c.Date), 20)
		if c.Date == "" {
			c.Date = time.Now().Format("2006-01-02")
		}
		c.Reason, c.Verified, c.Rollback = clip(c.Reason, 300), clip(c.Verified, 200), clip(c.Rollback, 300)
		c.At = time.Now().UnixNano()
		rstore.Changes = append([]changeEntry{c}, rstore.Changes...)
		if len(rstore.Changes) > 200 {
			rstore.Changes = rstore.Changes[:200]
		}
	}
	rstore.saveLocked()
	ok(w, r)
}

func clip(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}
