package main

import (
	"context"
	"log"
	"net"
	"net/http"
	"os/exec"
	"strings"
	"time"
)

// -addr takes one or more comma-separated listen addresses. The host "tailscale" means this
// device's Tailscale IPv4, so a dashboard can be reachable from the tailnet and nowhere else:
//
//	-addr 127.0.0.1:8765,tailscale:8765
//
// Tailscale may come up after iseall at boot, so that listener keeps retrying in the background
// instead of failing the service.

func splitAddrs(s string) []string {
	var out []string
	for _, a := range strings.Split(s, ",") {
		if a = strings.TrimSpace(a); a != "" {
			out = append(out, a)
		}
	}
	return out
}

func isTailscaleAddr(a string) bool {
	h, _, err := net.SplitHostPort(a)
	return err == nil && strings.EqualFold(h, "tailscale")
}

// tailscaleIPv4 finds this device's tailnet address: from the tailscale interface on Linux,
// else from the CLI (macOS names the interface utunN).
func tailscaleIPv4() string {
	if ifs, err := net.Interfaces(); err == nil {
		for _, ifc := range ifs {
			if !strings.HasPrefix(ifc.Name, "tailscale") || ifc.Flags&net.FlagUp == 0 {
				continue
			}
			addrs, _ := ifc.Addrs()
			for _, a := range addrs {
				if n, ok := a.(*net.IPNet); ok && n.IP.To4() != nil {
					return n.IP.String()
				}
			}
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "tailscale", "ip", "-4").Output()
	if err != nil {
		return ""
	}
	ip := strings.TrimSpace(strings.SplitN(string(out), "\n", 2)[0])
	if net.ParseIP(ip) == nil {
		return ""
	}
	return ip
}

// serveAll binds every address and serves srv on each. A fixed address that can't be bound is fatal,
// as before; a "tailscale" one is retried every 10s until the tailnet is up. It blocks for good.
func serveAll(srv *http.Server, addrs []string, cert, key string) {
	serve := func(l net.Listener) {
		var err error
		if cert != "" && key != "" {
			err = srv.ServeTLS(l, cert, key)
		} else {
			err = srv.Serve(l)
		}
		log.Fatal(err)
	}
	for _, a := range addrs {
		if isTailscaleAddr(a) {
			_, port, _ := net.SplitHostPort(a)
			go func() {
				for warned := false; ; time.Sleep(10 * time.Second) {
					ip := tailscaleIPv4()
					if ip == "" {
						if !warned {
							log.Printf("waiting for Tailscale to come up before listening on %s", a)
							warned = true
						}
						continue
					}
					l, err := net.Listen("tcp", net.JoinHostPort(ip, port))
					if err != nil {
						if !warned {
							log.Printf("can't listen on Tailscale address %s:%s yet: %v", ip, port, err)
							warned = true
						}
						continue
					}
					log.Printf("listening on Tailscale address %s", l.Addr())
					serve(l)
				}
			}()
			continue
		}
		l, err := net.Listen("tcp", a)
		if err != nil {
			log.Fatal(err)
		}
		go serve(l)
	}
	select {}
}
