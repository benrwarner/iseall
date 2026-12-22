<div align="center">

# iseall

**I see all.** One file. Every machine. Everything on it.

A live server dashboard for Raspberry Pis, Linux boxes and Macs that ships as **one ~8 MB binary with zero dependencies**.<br>
Copy it over, run it, and open a browser. It works out what the machine is and what's running on it, and builds the dashboard to match.

![Go stdlib only](https://img.shields.io/badge/deps-Go%20stdlib%20only-00ADD8)
![Binary size](https://img.shields.io/badge/binary-~8%20MB-2ea44f)
![Memory](https://img.shields.io/badge/RAM-~15--20%20MB-2ea44f)
![UI payload](https://img.shields.io/badge/UI-~50%20KB%20gzipped-2ea44f)
![Platforms](https://img.shields.io/badge/runs%20on-Pi%201%E2%86%925%20%C2%B7%20Linux%20x86--64%20%C2%B7%20macOS-c51a4a)

</div>

---

## Why iseall

### 🪶 Light enough for a Pi Zero
- **One static binary, nothing else.** No Node, no Python, no database, no agent fleet, no cgo. The whole UI is embedded and pre-gzipped, so the first load is about 50 KB.
- **~15–20 MB of RAM** while you're watching, and it drops to a 5 s sampling rate when nobody is. The systemd unit hard-caps it at 96 MB.
- **Reads the kernel directly.** Stats come straight from `/proc`, `/sys` and cgroups instead of shelling out to `docker stats` or `top`.
- **Easy on SD cards.** 30 days of history lives in memory and is written to disk every 10 minutes (~400 KB).

### 🔍 Auto-detects everything, configures nothing
There is no config file to write and no plugins to enable. On startup iseall looks around and lights up what it finds:

| It finds… | …and you get |
|---|---|
| A **Raspberry Pi** (read from the device tree) | The exact model, plus **under-voltage and throttling flags** from firmware (falls back to `vcgencmd` on older kernels) |
| A **PC or server** | The vendor and model from DMI, and CPU temperature from thermal zones or `hwmon` (`coretemp`, `k10temp`) |
| **Docker** | Containers grouped by compose stack, with live CPU and memory read from cgroups |
| **systemd** | Every unit, its resource use, its journal and a start-at-boot toggle |
| **nginx** (Debian `sites-available` *or* `conf.d` layout) | Every site with its domains, upstreams and HTTPS status, a config editor that tests before saving, and Let's Encrypt in one click if `certbot` is installed |
| **Tailscale** | Every device on your tailnet. Other iseall instances are **discovered automatically** and show live metrics side by side |
| **Web apps on any port** | Each one's page title, linked from a launchpad with no manual bookmarks |
| `ufw` / `nftables`, `iwgetid`, `sshd` | Firewall status, Wi-Fi signal and SSH hardening checks |
| **macOS** | A native backend (sysctl, `ps`, `lsof`, `ioreg`) that hides Linux-only pages instead of showing broken ones |

If a tool isn't installed, its page tells you so instead of failing.

### 🧩 Runs on whatever you've got
| Target | Binary |
|---|---|
| Pi 3 / 4 / 5 / Zero 2 W on a 64-bit OS | `iseall-linux-arm64` |
| Pi 2 / 3 / 4 on a 32-bit OS | `iseall-linux-armv7` |
| Pi 1 / Zero / Zero W | `iseall-linux-armv6` |
| Any x86-64 Linux server or VM | `iseall-linux-amd64` |
| Apple Silicon Mac | `iseall-darwin-arm64` |
| Intel Mac | `iseall-darwin-amd64` |
| Docker (amd64, arm64, arm/v7, arm/v6) | `ghcr.io/benrwarner/iseall` |

## 60-second start

```sh
git clone https://github.com/benrwarner/iseall && cd iseall
sudo ./install.sh        # Linux / Pi: picks the right binary for your CPU and starts on boot
./install-mac.sh         # macOS: per-user LaunchAgent, no sudo
```

Open `http://<host>:8765` and set a password. That's the whole setup.

---

## What's in it

| Page | What you get |
|---|---|
| **Overview** | A dashboard that fits one screen: KPI tiles (CPU, memory, temperature, disk, load, failed units) with sparklines and a change against the last hour, CPU/memory and network charts over live / 1h / 24h, per-core, disk I/O and filesystem tabs, an activity feed, and a launchpad for every web app on the box. Widgets can be hidden from *Customize* |
| **Trends** | Rolling averages over 1h / 6h / 24h / 7d / 30d for CPU, memory, temperature, load, network and disk: averages, peaks, totals, plain-English insights (e.g. "last hour is 2× busier than usual", "peaked near the throttle point") and a busiest-hours-of-day chart. History survives reboots |
| **Processes** | Every process with CPU, memory, age, command line, and the **Docker container or systemd service it belongs to**. Sort, filter, signal, renice, inspect |
| **Network** | Live throughput, routing, and an interface list with a detail pane: addresses, Wi-Fi signal, errors/drops |
| **Tailscale** | Every device on your tailnet: online/offline, last seen, direct vs relayed, traffic, IPs (click to copy). Online peers are checked for another iseall on the same port, and any that have one get an **Open iseall** button (also in Ctrl K) plus **live metrics**: CPU, memory, temperature, disk, a CPU sparkline, uptime, load, 24h average, containers and alert status. A summary counts dashboards that need attention. Unclaimed dashboards with no password set are flagged. Peers are opened by their Tailscale IP; install with `--tailnet` (or `-addr 127.0.0.1:8765,tailscale:8765`) to make a dashboard reachable from your tailnet but not your LAN |
| **Storage** | Filesystems (with a timeout so dead NFS mounts can't hang it), inodes, devices, per-disk I/O |
| **Docker** | Containers grouped by compose stack: start/stop/restart/pause/kill/remove, live CPU sparklines, memory, health, logs, inspect (secrets masked), **shell into the container**, set the restart policy (= start on boot). Stack *Update* (pull + up), images, volumes, networks, prune |
| **Services** | All systemd units with per-service CPU/memory/tasks, start/stop/restart, **start-at-boot toggle**, live journal, unit file |
| **Nginx** | Running/valid/requests/5xx at a glance; test, reload, restart, start/stop, start-at-boot. Every site (Debian `sites-available`/`sites-enabled` or `conf.d`) with its domains, ports, upstreams/roots and HTTPS status, plus an on/off toggle. **Config editor that runs `nginx -t` on save and undoes the change if it fails** (reload/restart are blocked while the config is broken). New-site wizard (reverse proxy, static, redirect), one-click Let's Encrypt via certbot, traffic stats from the access log (requests/min, status codes, top paths and clients), live access and error logs |
| **Startup** | **Create your own "run at power-on" programs** (each becomes a supervised systemd service with restart, delay, user, env, wait-for-network), and see *everything* that starts at boot: services, containers, cron `@reboot`, desktop autostart, rc.local, timers, cron jobs, plus a boot-time breakdown |
| **Ports** | An **exposure map**: every listener placed in its zone (every interface / LAN / tailnet / this machine), with the path from the internet through the host firewall, and per-port risk from bind address + ufw rules + Docker publishing. Click a port to record why it's open and who it's for. Plus a list view with process, container, service, web-UI titles and *Open* links, and live connections & top remote IPs |
| **Logs** | Live journal with unit / priority / time / regex filters |
| **Terminal** | Real shells in the browser (multiple tabs; they stay alive while you browse) |
| **Security** | The security questions from the checklist (who has access and who can become root, how SSH logins work, what's listening, what the internet can reach, what the firewall allows, what needs updating), answered from your latest reports, with live warnings attached to the question they belong to. Plus failed SSH logins & top offending IPs, sessions and pending apt updates |
| **Report** | A **server security checklist** you run with one button, shown as the questions it answers (*Who has access? What is listening? Is there a backup I can restore?*), each with a short answer and the read-only commands that produced it: an *Initial audit* (identity, access & sudo, SSH hardening, running services, open ports, optional external scan of a domain/IP you own, firewall layers, Docker exposure, updates, cron & persistence, AppArmor/SELinux, logs, SUID & secret-file permissions, TLS, backups) and the *Daily / Weekly / Monthly / Quarterly* routines. Every run is read-only, flags what changed since the last one (new users, SSH keys, sudo rules, listeners, cron jobs, units, SUID files, firewall rules), tracks things only you can confirm (restore tested, router forwards reviewed…), keeps a change log, and exports to Markdown. **Agent brief**: one click downloads (or copies) a Markdown brief to paste into a coding agent. It includes instructions for the agent, the real port table, every finding with its evidence, and the raw output of the checklist commands captured during that run (`ss -tulnp`, `ufw status verbose`, `sshd -T`, `apt list --upgradable`, …), with common secret patterns masked. It's rendered from [`agent_report.md.tmpl`](agent_report.md.tmpl); put an edited copy named `agent-report.md.tmpl` next to the config to customise it without rebuilding |
| **Settings** | Alert thresholds, Lite mode, layout reset, tailnet sharing, password, reboot/shutdown |

`Ctrl K` opens a command palette that searches pages, containers, services, processes and web UIs, and runs actions.
`g` then a letter jumps between pages, `[` collapses the sidebar to icons, `/` focuses the filter, `j`/`k` move through table rows, `x` selects one for bulk actions, `r` refreshes, and `?` lists every shortcut.
Tables remember their column visibility and density, and filters live in the URL so a filtered view can be bookmarked or shared.

## Install on the Pi

```sh
# on any machine with Go ≥ 1.24 and Node ≥ 18 (or on the Pi itself)
./build.sh                         # → dist/iseall-linux-{arm64,armv7,armv6,amd64}, UI minified
MINIFY=0 ./build.sh                # Go only: embeds web/ as written

# copy the folder to the Pi, then:
sudo ./install.sh                  # installs + enables iseall.service (starts on every boot)
sudo ./install.sh --kiosk          # …and opens it full-screen on the Pi's display at login
sudo ./install.sh --port 9000      # different port
sudo ./install.sh --tailnet         # reachable only from the Pi itself and your Tailscale devices
sudo ./install.sh --uninstall
```

Open `http://<pi-ip>:8765`. The first visit asks you to create a password.
To reset it: `sudo iseall -passwd -config /etc/iseall/config.json`.

## Install on a Mac

```sh
./build.sh                         # also builds dist/iseall-darwin-{arm64,amd64}
# copy the folder to the Mac (e.g. scp over Tailscale), then — no sudo:
./install-mac.sh                   # per-user LaunchAgent, starts at login, Background priority
./install-mac.sh --uninstall
```

On macOS you get Overview, Trends, Processes, Network, Storage, Tailscale, Docker (Docker Desktop), Ports and
Terminal. The systemd, journald, nginx, startup and security pages are Linux-only and hidden. Stats come from
sysctl, `ps`, `lsof`, `ioreg` and one long-lived `iostat` — no cgo, no root. Without root, Ports only lists
your own user's sockets. Per-core CPU and temperature are not available.

## Container image (GHCR)

Every push to `main` runs `.github/workflows/ghcr.yml`. It vets and builds the code, then publishes a multi-arch image (amd64, arm64, arm/v7, arm/v6) to `ghcr.io/benrwarner/iseall` tagged `latest` and `sha-<commit>`.

```sh
docker run -d --name iseall --restart unless-stopped \
  --pid host --network host --privileged \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v iseall-config:/etc/iseall \
  ghcr.io/benrwarner/iseall:latest
```

Host PID and network namespaces let it see real processes, ports and interfaces, and the socket mount enables Docker management. The native install above is still the recommended way to run iseall. Inside a container, **Services, Startup apps, Logs and power actions don't work** (there's no host systemd or journal), and the terminal opens a shell inside the container, not on the host.

## Why it's light

- **Go stdlib only.** No cgo, no frameworks, no Node at runtime. The UI is hand-written JS and CSS, embedded and pre-gzipped (~50 KB over the wire, xterm.js lazy-loaded only for the terminal).
- **Reads the kernel directly.** Stats come from `/proc` and `/sys`, and Docker CPU/memory come from cgroup files instead of the expensive `docker stats` API. Port ownership comes from socket inodes.
- **Samples only when someone's watching.** 1 s while a browser is connected and 5 s otherwise. Heavy views (processes, ports) are computed on demand only while that page is open, and only while the tab is visible.
- **Caches the slow stuff.** Command lines and cgroups once per process lifetime, restart policies, `systemd-analyze`, and web-UI probes.
- Long-term history is aggregated into 1-minute buckets (24 h) and 15-minute buckets (30 days) in memory. It's saved to `history.json` next to the config every 10 minutes and on shutdown (~400 KB), which means negligible SD-card wear.
- ~15–20 MB RSS. The service unit caps it at `MemoryMax=96M`.

## Security notes

iseall runs as **root** (it must, to see every process and socket and to manage services and containers), and its terminal gives a root shell. Treat the password like the root password.

- **Set the password right after install.** Until one exists, whoever opens the dashboard first gets to set it. Do that before it's reachable by anyone else, or set it from a shell first with `sudo iseall -passwd`. The Tailscale page flags unclaimed instances.
- Passwords are PBKDF2-SHA256. Sessions are HMAC-signed `HttpOnly`/`SameSite=Strict` cookies, and changing the password signs everyone out.
- Login is rate-limited per IP, and every mutating request needs a custom header (CSRF). The WebSocket checks the Origin.
- `/api/pulse` (the per-device health summary behind the Tailscale page) needs no login but answers **only Tailscale addresses** (100.64.0.0/10, fd7a:115c:a1e0::/48). It holds only coarse health numbers (no process names, logs or controls) and can be switched off under Settings → Tailnet.
- For access from outside your LAN, put it behind a VPN (Tailscale/WireGuard) rather than port-forwarding it. Optional TLS: `-cert` / `-key`.

## Flags

```
-addr :8765            listen address
-config path           default /etc/iseall/config.json (as root)
-cert / -key           serve HTTPS
-passwd                set the password interactively and exit
-version
```

## License

MIT. See [LICENSE](LICENSE).
