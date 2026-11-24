package main

import (
	"math"
	"net"
	"os"
	"strings"
)

// Platform-neutral types and helpers; collectors live in sys_linux.go / sys_darwin.go.

type SysInfo struct {
	Hostname string   `json:"hostname"`
	Platform string   `json:"platform"`
	OS       string   `json:"os"`
	Kernel   string   `json:"kernel"`
	Arch     string   `json:"arch"`
	Model    string   `json:"model"`
	CPUModel string   `json:"cpuModel"`
	Cores    int      `json:"cores"`
	MemTotal uint64   `json:"memTotal"`
	BootTime int64    `json:"bootTime"`
	IsPi     bool     `json:"isPi"`
	Docker   bool     `json:"docker"`
	Version  string   `json:"version"`
	IPs      []string `json:"ips"`
}

func hostIPs() []string {
	var out []string
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagLoopback != 0 || i.Flags&net.FlagUp == 0 || isVirtualIface(i.Name) {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			if ipn, ok := a.(*net.IPNet); ok && ipn.IP.To4() != nil {
				out = append(out, ipn.IP.String())
			}
		}
	}
	return out
}

func cstr[T int8 | uint8](b []T) string {
	var sb strings.Builder
	for _, c := range b {
		if c == 0 {
			break
		}
		sb.WriteByte(byte(c))
	}
	return sb.String()
}

func readTrim(p string) string {
	b, _ := os.ReadFile(p)
	return strings.TrimSpace(string(b))
}

type IfRate struct {
	Name string  `json:"n"`
	Rx   float64 `json:"rx"`
	Tx   float64 `json:"tx"`
}

type Sample struct {
	T       int64      `json:"t"`
	CPU     float64    `json:"cpu"`
	IOWait  float64    `json:"iow"`
	Cores   []float64  `json:"cores"`
	MemT    uint64     `json:"memT"`
	MemU    uint64     `json:"memU"`
	MemC    uint64     `json:"memC"`
	SwapT   uint64     `json:"swapT"`
	SwapU   uint64     `json:"swapU"`
	Load    [3]float64 `json:"load"`
	Temp    float64    `json:"temp"`
	Freq    int        `json:"freq"`
	Rx      float64    `json:"rx"`
	Tx      float64    `json:"tx"`
	DR      float64    `json:"dr"`
	DW      float64    `json:"dw"`
	Up      float64    `json:"up"`
	Procs   int        `json:"procs"`
	Running int        `json:"run"`
	Thr     int64      `json:"thr"`
	Net     []IfRate   `json:"net"`
	Disk    []IfRate   `json:"disk"`
}

func round1(f float64) float64 { return math.Round(f*10) / 10 }

func pct(dBusy, dTotal uint64) float64 {
	if dTotal == 0 {
		return 0
	}
	return round1(float64(dBusy) * 100 / float64(dTotal))
}

type Mount struct {
	Dev   string  `json:"dev"`
	Path  string  `json:"path"`
	FS    string  `json:"fs"`
	Total uint64  `json:"total"`
	Used  uint64  `json:"used"`
	Free  uint64  `json:"free"`
	Inode float64 `json:"inode"`
	RO    bool    `json:"ro"`
	Err   string  `json:"err,omitempty"`
}

func unescapeMount(s string) string {
	if !strings.Contains(s, `\`) {
		return s
	}
	return strings.NewReplacer(`\040`, " ", `\011`, "\t", `\012`, "\n", `\134`, `\`).Replace(s)
}

type BlockDev struct {
	Name  string   `json:"name"`
	Size  uint64   `json:"size"`
	Model string   `json:"model"`
	Rota  bool     `json:"rota"`
	Rem   bool     `json:"rem"`
	Parts []string `json:"parts"`
}
