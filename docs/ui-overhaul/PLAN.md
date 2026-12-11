# UI Overhaul — Phase 0 audit & plan

Status: **waiting for approval**. No UI code has changed yet. The only files added are this plan, the
"before" screenshots, and dev-only tooling in `tools/ui/` (never embedded: `//go:embed web` only ships `web/`).

## Context (filled in from the code; please confirm)

- **App:** iseall is a single-binary live dashboard for one Raspberry Pi, Linux box or Mac. It shows health
  and lets the person who runs the box manage what's on it: containers, systemd units, nginx, startup
  programs, ports/firewall exposure, a browser terminal and a security checklist. The usual user is a
  self-hoster or homelab admin, often on a laptop and sometimes on the Pi's own small screen (kiosk mode).
- **Primary user goals (most important first):**
  1. **See whether the box is healthy at a glance**: CPU, memory, temperature, disk, alerts, throttling.
  2. **Fix something fast**: restart, stop or read the logs of a container or service. Kill a process.
  3. **Know what's exposed**: open ports, firewall, SSH posture, failed logins, report findings.
  4. **Jump somewhere**: a web app on the box, a shell, another iseall on the tailnet.

## Stack (what the overhaul must fit)

| Area | Today | Implication |
|---|---|---|
| Backend | Go stdlib only, `go:embed web`, pre-gzipped static files, SSE stream + JSON API | Presentation work stays inside `web/`. No API changes. |
| Frontend | **One hand-written `web/app.js` (3,301 lines) + `web/app.css` (747 lines)**, no framework, no build step, no npm at runtime | Shared components become vanilla JS render helpers + CSS classes, not React components. |
| Styling | Plain CSS with custom properties (`--bg`, `--panel`, `--acc`…), dark + light theme, gradient accent | Replace with the new token set in `web/tokens.css`. |
| Routing | Hash router (`#/page?query`), `PAGES` table, `P[id].mount/poll/sample/unmount` lifecycle | Keep the lifecycle; query params already parse, so filter-to-URL sync is cheap. |
| State | Module globals (`S`, `H`), `localStorage` via `store` | Keep. |
| Charts | Own canvas `LineChart` class (hover tooltip already there), SVG gauges, sparklines | Extend it. Don't add a chart library. |
| Overlays | `drawer()`, `modal()`, `confirmBox()`, `showMenu()`, `toast()`, `openPalette()` already exist | Restyle and harden (focus trap, ARIA). Don't rewrite. |
| Payload | app.js 66.9 KB + app.css 11.3 KB gzipped (~79 KB) | Budget: **at most +15 KB gzipped** for the whole overhaul. |
| Tests | Go only (`report_test.go`). No JS tests. | Nothing to update for selectors. The new Playwright checks become the UI tests. |
| CSP | `default-src 'self'` | No web fonts or CDNs. Use the system UI stack (Inter if installed) + system monospace. |

### Where the brief doesn't fit this stack, and what I'll do instead

| Brief says | Doing instead | Why |
|---|---|---|
| Tailwind theme tokens | CSS custom properties only (`web/tokens.css`) | No build step. Tailwind would add a toolchain to a stdlib-only project. |
| `cmdk` | Keep and restyle the existing `openPalette()` (it already fuzzy-searches pages, containers, services, processes, web UIs and actions) | It already does the job, with zero deps. |
| Recharts / Chart.js / ECharts | Extend the existing canvas `LineChart`: click-to-toggle legend, area/bar modes, the new series colours | A library would add 60–200 KB to a ~79 KB UI meant for a Pi Zero. |
| Inter / Geist | `--font-sans: Inter, system-ui, …`. Inter is used if the OS has it. | CSP plus offline Pis: no font downloads. |
| "List every new package" | **Runtime: none.** Dev-only (`tools/ui/package.json`): `playwright`, `@axe-core/playwright` | Screenshots, axe, scroll and contrast checks. Uses the system Chrome. |

---

## 1. Inventory

16 routes. Five of them are Linux-only (Services, Nginx, Startup, Logs, Security) and hidden on macOS.
Shell (every page): sidebar (brand + host, 3 nav groups, live CPU/MEM/TEMP mini-bars, collapse toggle) and a
top bar (page title + host crumb, search/⌘K trigger, Live indicator, alerts bell, theme toggle).
Overlays: drawers (process, service, container inspect/logs), modals (forms, confirms), menus, toasts,
command palette.

| Page | Sections (purpose) |
|---|---|
| **Overview** | Host card (name, model, uptime, boot time, OS/kernel/arch/CPU/IP chips) · Health card (4 pills: containers, failed units, tasks, load; alert list; "web apps on this machine" launchpad) · 4 gauges (CPU, memory, temp, root disk, each with a 4-row key/value list) · CPU & memory chart (5 min) · Network chart · Cores heat grid + load · Disk I/O chart · Filesystems list · Rolling-averages table (1h…30d) |
| **Trends** | Range buttons (1h/6h/24h/7d/30d) + legend explanation + coverage note · 6 summary tiles · Insights list · Busiest-hours bar chart · 6 charts (CPU, memory, temp, load, network, disk I/O) |
| **Processes** | Toolbar (search, All/Containers/Services/User filter, kernel-threads toggle, count) · sortable table (PID, name, user, CPU, memory, threads, age, command, row menu) · process drawer (detail, signal, renice) |
| **Network** | Throughput chart (live) · Routing (hostname, gateway, DNS) · one card per interface (state, addresses, Wi-Fi bars, rx/tx, sparkline, errors/drops) |
| **Storage** | One card per filesystem (usage %, bar, free, device, inodes) · Disk I/O chart · Devices table |
| **Tailscale** | 4 summary tiles · toolbar (search, All/Online/Running iseall, tailnet name, Refresh) · device cards (status, IPs to copy, OS, last seen, direct/relay, traffic, live iseall metrics + sparkline, Open iseall) · unavailable empty state |
| **Docker** | Tabs (Containers / Images / Volumes / Networks with counts) · toolbar (filter, All/Running/Stopped, Clean up menu) · containers grouped by compose stack (state, CPU sparkline, memory, health, ports, restart-policy select, actions: start/stop/restart/pause/kill/remove/logs/inspect/shell; stack Update) · images/volumes/networks tables |
| **Services** | Toolbar (filter, Running/Failed/Start at boot/Disabled/Startup apps/All, count) · table (unit, state, boot toggle, CPU, memory, tasks, actions) · service drawer (status, journal, unit file) |
| **Nginx** | Config-test banner · 5 summary tiles · control button group (test/reload/restart/start/stop/boot) + nginx.conf + New site · tabs: Sites (cards with domains, upstreams, HTTPS, enable toggle, edit, certbot) / Traffic (req/min chart, status codes, top paths, top clients) / Logs (access/error live) · config editor modal · new-site wizard |
| **Startup** | 4 summary tiles · Startup apps (intro text, card grid, New startup app, form modal) · Containers at boot (policy select) · Boot timeline (slowest 12 units) · Services enabled at boot (chip wall) · Timers table · Cron jobs table · Other things that run at boot |
| **Ports** | 5 summary tiles · tabs: Map (internet → router → host firewall → host flow; 4 zone columns of port nodes; legend) / Listening (filters: All/Exposed/Local/Web/TCP/UDP; table) / Connections (table + top remotes) · port inventory modal (why it's open, who for) |
| **Logs** | Toolbar (unit combobox, priority, since, regex search, Follow toggle, count, clear, download) · live log view |
| **Terminal** | Session tabs · xterm area · empty state |
| **Security** | 4 summary tiles · Posture (findings + sshd key/values) · Updates (check button, apt list) · Top offending IPs · Sessions & logins · Exposed ports table · Recent failed attempts |
| **Report** | "Run a check" (5 routine cards with due badges, target input + authorisation checkbox, Run button, progress) · report body (history select, counts, sections with findings and evidence, manual attestations, export / agent brief, exposure map at report time, change log) · empty state |
| **Settings** | Alert thresholds (4 sliders + Save) · About (version, host, shortcuts) · Appearance (theme, Lite mode) · Tailnet (share health toggle) · Password · Power (reboot, shut down) |

## 2. Clutter audit (from the 1440×900 and 1280×720 "before" shots)

Measured page overflow (how far the whole page scrolls past the viewport):

| Page | 1440×900 | 1280×720 | Main offenders |
|---|---|---|---|
| Overview | 511 px | 1,002 px | 9 cards in 5 rows. Host card spends 40% of the fold on static facts (kernel, arch, CPU model). Gauges repeat their numbers in key/value lists *and* again in the sidebar mini-bars. Rolling averages duplicate Trends. Uppercase letter-spaced headings everywhere. |
| Trends | 473 px | 778 px | 6 tiles + insights + busiest hours + 6 equal charts stacked 2×3. The "bold line = rolling…" helper text is permanently visible. |
| Startup | **1,623 px** | **1,874 px** | 7 stacked sections. A long intro sentence. An empty startup-apps card takes 300 px. The "services enabled at boot" chip wall duplicates Services → Start at boot. |
| Ports | 173 px | 657 px | 5 tiles + tabs, then the map's 4 columns grow the page instead of scrolling inside the panel. |
| Security | 357 px | 537 px | Exposed-ports table duplicates Ports. Updates card is mostly empty until clicked. |
| Report | 0 | 101 px | 5 large routine cards with descriptions. The empty state wraps oddly ("…Start with the / **Initial audit** / : it covers…"). |
| Network, Tailscale | 0 | 137 / 162 px | Interface/device cards grow the page rather than scrolling in a region. |
| Settings, Logs | 0 | 45 / 3 px | Two columns of stacked cards. Logs is off by a few pixels (toolbar height). |
| Processes, Services, Docker | 0 | 0 | Already region-scrolled (`max-height: calc(100vh - 200px)`), but with a magic number. |

Clutter seen on every page:
- **Accent overload.** A teal→indigo→violet gradient on primary buttons, the logo, gauges, active nav and chart fills,
  plus glows and a radial background. Three accent hues (`--acc`, `--acc-2`, `--acc-3`) are used as series colours.
- **Card-in-card nesting**: Health pills inside the Health card, startup-app cards inside the Startup apps card, routine cards inside "Run a check".
- **Heavy separation**: borders on every card *and* shadows *and* inset highlights.
- **Summary tiles with no action**: most tiles can't be clicked, have no delta, and repeat what the table below says.
- **Always-visible rare controls**: nginx start/stop/boot buttons, Docker "Clean up", Logs clear/download, Settings power buttons.
- **Inline styles**: 155 `style="…"` attributes in app.js and 38 distinct hard-coded hex values in app.css. Spacing values vary: 12/13/14/16/18/22 px paddings.
- **ALL CAPS** card titles and labels with letter-spacing.
- **Theme toggle in the top bar** for a palette that is now dark-only (see open question Q1).

Baseline axe (serious/critical), from `tools/ui/axe.mjs`:
- `color-contrast` (serious): 3 nodes on Overview, 22 on Logs (dim journal timestamps/units).
- `scrollable-region-focusable` (serious): Startup timer/cron regions, Logs view.
- `select-name` (critical): Logs priority/since selects have no label.
- `label` (critical): Settings threshold sliders and password inputs rely on placeholders/visual text only.

## 3. Priority ranking

P = Primary (visible immediately) · S = Secondary (one click: tab, drawer, popover, expandable) · T = Tertiary (menu, settings, or removed).

**Shell**
- P: nav, page title, ⌘K trigger, live/reconnecting status, alerts bell (with count).
- S: user menu (Settings, Sign out, Shortcuts `?`, Lite mode). It replaces the theme button.
- T/removed: sidebar CPU/MEM/TEMP mini-bars. They duplicate the Overview KPIs and the new top-bar health dot. **Kept on non-Overview pages as a single compact "health dot + CPU/MEM" readout in the top bar**, so you can still glance at health from any page.
- Removed: theme toggle (Q1), host crumb next to the title (the hostname moves to the sidebar brand, where it already is).

**Overview** (becomes the dashboard)
- P: KPI row: CPU, Memory, Temperature, Disk (root), Load, plus Containers *or* Failed units, whichever applies. Each tile has a value, a delta vs the 1h rolling average, and a sparkline, and clicking it goes to the related page. Alerts strip (only when there are alerts). CPU & memory chart and Network chart. Activity panel (alerts plus recent container/service state changes taken from the stream). Web-app launchpad.
- S: per-core grid, disk I/O, filesystems → a tabbed "System" widget (Cores / Disk I/O / Filesystems). Host facts (OS, kernel, arch, CPU, IPs, boot time) → an "About this machine" popover on the host name. Gauge key/value lists (busy, iowait, cache, swap…) → tile tooltips/popovers.
- T: rolling-averages table → removed from Overview (it lives on Trends, linked from the KPI tiles).

**Trends**
- P: range segmented control (adds a custom range), 6 KPI tiles (with delta vs the previous window, the data `/api/trends` already returns per range), one big chart with a metric selector (CPU / Memory / Temp / Load / Network / Disk) instead of 6 small ones, and Insights.
- S: Busiest hours (tab next to Insights). The "bold line = rolling average" note moves to a legend tooltip.

**Processes**
- P: filter chips (All/Containers/Services/User, kernel threads), search, and the table with sticky header, sorting, density toggle and column-visibility menu.
- S: process drawer (unchanged features). Row hover actions: Signal ▸ and Inspect.
- New: multi-select + bulk bar (Terminate / Kill selected). It calls the existing `POST /api/procs/signal` once per PID.

**Network**
- P: throughput chart, interface list (master), routing summary in a compact strip.
- S: selected interface detail (addresses, Wi-Fi, errors/drops, sparkline) in the detail pane of a master–detail split.

**Storage**
- P: filesystem table with usage bars, and the I/O chart.
- S: devices (tab: Filesystems / Devices). Inode detail → row tooltip.

**Tailscale**
- P: summary strip, filter chips, device table (status pill, name, IP (click to copy), OS, last seen, iseall health mini-metrics, Open).
- S: device detail drawer (traffic, direct/relay, full live metrics, sparkline).

**Docker**
- P: tabs, search + state chips, stacks as collapsible groups (state remembered), and container rows (state pill, name, CPU sparkline, memory, ports, primary action Start/Stop).
- S: row ⋯ menu (restart, pause, kill, remove, logs, inspect, shell, restart policy). Logs/inspect open in a drawer (already the case). Stack ⋯ (Update).
- T: Clean up → page header ⋯ menu.
- New: multi-select bulk bar (start/stop/restart selected). It loops the existing per-container endpoint.

**Services**
- P: filter chips (Running / Failed (with count) / Start at boot / Disabled / Startup apps / All), search, table with inline boot toggle and state pill.
- S: service drawer (unchanged). Row ⋯ (start/stop/restart/journal/unit file).
- New: bulk bar (restart/stop/enable/disable selected), using the existing endpoint per unit. Critical-unit confirmations stay.

**Nginx**
- P: status strip (running, config valid, req/min, 5xx) with the config-test banner merged into it, tabs, and the Sites table (domain, target, HTTPS pill, enabled toggle, ⋯).
- S: Traffic and Logs tabs. Site edit opens in a drawer. The new-site wizard opens in a drawer with an "Advanced" disclosure.
- T: start/stop/restart/boot and nginx.conf → page header ⋯ menu. **Test + Reload stay visible**, because they're the common pair.

**Startup** (largest change: 1,874 px → fits)
- P: summary strip (boot time, my apps, auto-start containers, enabled services), then tabs: **My startup apps** (default) / **Containers** / **Boot timeline** / **Timers & cron** / **Other**.
- S: everything in the non-default tabs. App create/edit opens in a drawer (2-column form, "Advanced": user, env, delay, wait-for-network).
- Removed: the "Services enabled at boot" chip wall. It's replaced by a link to Services filtered to *Start at boot*, which is the same list with real controls. The intro paragraph moves to the empty state and a tooltip.

**Ports**
- P: summary strip (tiles filter the Listening tab), tabs. The Map's zone columns scroll inside the panel.
- S: Listening / Connections tabs. The port inventory form opens in a drawer.

**Logs**
- P: filter bar (unit, priority, since, search, all labelled), log view filling the remaining height, Follow toggle.
- S: Clear and Download → toolbar ⋯ menu. Filters sync to the URL (`#/logs?unit=…&p=3&since=boot&q=…`).

**Terminal** — no structural change. The tab bar is restyled and the xterm theme moves to the new tokens.

**Security**
- P: posture findings (with severity pill and icon), summary strip, Sessions & logins.
- S: tabs for Failed logins (top IPs + recent attempts) and Updates (with Check button).
- Removed: the Exposed-ports table. It's replaced by "10 exposed ports → open Ports map" in the summary tile, since it duplicates Ports.

**Report**
- P: routine segmented control (Initial / Daily / Weekly / Monthly / Quarterly, each with a due badge), the Run button, the latest report's counts, and findings grouped by section (fails and warns expanded, passes collapsed).
- S: target input + authorisation (an expandable "External scan" row, shown only for routines that use it). Routine descriptions → tooltip. History select, exposure-map snapshot, change log, attestations → tabs: Findings / To confirm / Changes / Exposure. Export and Agent brief → header buttons (Agent brief primary once a report exists).

**Settings**
- P: section tabs (left list on desktop): Alerts, Appearance, Tailnet, Account, Power, About. Each section fits on one screen.
- T: Power stays in Settings → Power, and both actions keep their existing confirmations.

## 4. New information architecture

Navigation stays route-for-route (no URL breaks; `g`+letter shortcuts keep working). Groups are renamed for scanning:

```
MONITOR    Overview · Trends · Processes · Network · Storage
MANAGE     Docker · Services · Nginx · Startup
SECURE     Ports · Security · Report          (Ports moves here from Manage)
TOOLS      Logs · Terminal · Tailscale
           ─────
           Settings (pinned to the sidebar foot, with the collapse toggle)
```

### Shell (all pages, ≥1024 px)

```
┌────────────┬──────────────────────────────────────────────────────────────┐
│ ◉ iseall   │ Page title          [⌕ Search or jump…  ⌘K]  ● Live  🔔3  ⋯ │ ← TopBar 48px
│   pi-server├──────────────────────────────────────────────────────────────┤
│            │ PageHeader: summary strip / tabs / primary action / ⋯        │
│ MONITOR    ├──────────────────────────────────────────────────────────────┤
│ ▣ Overview │                                                              │
│   Trends   │   Page grid: fills 100dvh − top bar. The body never scrolls. │
│   …        │   Only panels scroll (table bodies, logs, lists).            │
│            │                                                              │
│ ⚙ Settings │                                                              │
│ « Collapse │                                                              │
└────────────┴──────────────────────────────────────────────────────────────┘
 240px / 56px icon rail (tooltips; state in localStorage; `[` toggles)
 <1024px: sidebar is an overlay opened from ☰.  <768px: page scroll allowed.
```

### Overview (dashboard)

```
┌ CPU 15% ▲3 ┐┌ Mem 66% ▼1 ┐┌ Temp 42° ─ ┐┌ Disk 53%  ┐┌ Load 0.49 ┐┌ Failed 0 ┐  KPI row (click → page)
│ ▁▂▃▂▅▃▂ ~~ ││ ▅▅▅▆▅▅▅ ~~ ││ ▂▂▃▂▂▂▂ ~~ ││ 98/186 GB ││ /8 cores  ││ units  ✓ │
└────────────┘└────────────┘└────────────┘└───────────┘└───────────┘└──────────┘
┌ CPU & memory ─────────── 5m 1h 24h ┐┌ Network ───────────── 5m 1h 24h ┐
│ (area chart, legend toggles)       ││ (↓/↑ lines)                      │
└────────────────────────────────────┘└──────────────────────────────────┘
┌ System  [Cores|Disk I/O|Disks] ──┐┌ Activity ──────────┐┌ Web apps ──────┐
│ per-core grid / io chart / fs    ││ ⚠ Temp > 70 · 2m   ││ ◎ Grafana :3000│
│                                  ││ ▶ nginx restarted  ││ ◎ code :26638  │
└──────────────────────────────────┘└─(scrolls inside)──┘└────────────────┘
Host name → popover: model, OS, kernel, arch, CPU, IPs, boot time, uptime.
```
The 5m/1h/24h selector on the Overview charts reuses `/api/trends`. 5m stays the live SSE buffer.

### List pages (Processes, Services, Docker, Tailscale, Ports › Listening)

```
┌ PageHeader ─ [summary chips: 214 running · 3 failed ·…]          [Primary] ⋯ ┐
├ FilterBar ─ ⌕ filter  (All)(Running)(Failed 3)(Boot)  ✕ clear   ⚙cols ≡density┤
├ ☐ Name ▾        State      CPU     Mem     …                          ⋯    ┤ sticky
│ ☐ nginx         ● running  0.3%    12 MB                    [Restart] ⋯    │
│ … (only this region scrolls)                                               │
├ Bulk bar (on selection): 3 selected  [Restart] [Stop]  ✕                   ┤
└────────────────────────────────────────────────────────────────────────────┘
Row click → Drawer (right, 480–640px; full screen <768px).
```

### Startup, Security, Report, Nginx, Settings (tabbed pages)

```
┌ Summary strip (3–5 StatTiles, clickable) ───────────────────────────────────┐
├ Tabs ────────────────────────────────────────────────────────── [Primary] ⋯ ┤
│ One view at a time, sized to the remaining height; long content scrolls     │
│ inside the panel.                                                           │
└─────────────────────────────────────────────────────────────────────────────┘
Settings: left section list + right panel (master–detail).
Report: [Initial|Daily|Weekly|Monthly|Quarterly] segmented + [Run]; below it,
tabs Findings / To confirm / Changes / Exposure.
```

### Network / Storage (master–detail)

```
┌ Throughput chart (live) ───────────────────────────┐┌ Routing ───────────┐
├ Interfaces ───────────┬ eth0 detail ───────────────┴────────────────────┤
│ ● eth0   ↓1.2 ↑0.3 MB │ addresses · wifi · errors/drops · sparkline     │
│ ● wlan0  ↓0.0 ↑0.0    │                                                 │
└───────────────────────┴─────────────────────────────────────────────────┘
```

## 5. Shared components

All are vanilla JS helpers that return HTML strings or attach behaviour, plus CSS classes in `web/app.css`, styled only
with tokens from `web/tokens.css`. The existing helpers are refactored in place, so call sites keep working.

| Component | Implementation | Replaces |
|---|---|---|
| AppShell / Sidebar / TopBar | `renderShell()` rewrite, grid `100dvh`, overlay below 1024 px, collapse in localStorage (already), tooltips on the rail | current shell, `.side-tip` |
| PageHeader | `pageHeader({ title?, strip, tabs, primary, overflow })` | ad-hoc `.toolbar` + `.summary` blocks |
| Card / Panel | `.panel` (surface), `.panel-h`, `.panel-b.scroll` (the region that scrolls) | `.card`, `.card.flush`, `.hl`, nested `.card` |
| StatTile | `statTile({ label, value, unit, delta, spark, go, level })`. Tabular nums. Delta shows ▲/▼ + text + colour. | `.summary .card`, gauges, Overview pills |
| ChartCard | `.panel` + `LineChart` with new options: `legend: 'toggle'`, `range: [...]`, series palette `accent → #C5D8D5 tint → status hues` | per-page chart cards |
| DataTable | `dataTable({ cols, rows, key, sort, select, density, colsMenu, rowActions, empty })`, with sticky header and region scroll. 50-row "load more" window for Processes. | 9 hand-built `<table class="tbl">` blocks |
| FilterBar / Chips | `filterBar({ search, chips, onChange })`, synced to `#/page?f=…&q=…` | `.btn-group` filters |
| Tabs / SegmentedControl | `tabs()`, `segmented()` with `role=tablist` / `radiogroup` and arrow-key navigation | `.tabs`, `.btn-group` |
| Drawer | existing `drawer()` + focus trap, return focus, `aria-modal`, full screen <768 px | — |
| Modal / Confirm | existing `modal()` / `confirmBox()` + focus trap | — |
| Popover / Menu | existing `showMenu()` + `role=menu`, arrow keys, Esc, return focus. New `popover()` for host facts and tile detail. | — |
| CommandPalette | existing `openPalette()`, restyled, `role=dialog` + `combobox`/`listbox`, adds "Shortcuts" and filter actions | — |
| Toast | existing `toast()` + optional `undo` action (used where an inverse exists: stop→start, disable→enable, site off→on) | — |
| Badge / StatusPill | `pill(level, text)`: icon + text, never colour alone | `.badge`, bare `.dot` |
| Button | `.btn` with variants `pri / sec / ghost / danger` and sizes `sm / md` (32 / 36 px; 44 px on coarse pointers) | `.btn`, `.ib`, gradient `pri` |
| Input / Select / Toggle | `.in`, `.select`, `.switch` restyled. Every field gets a `<label>`. | — |
| Skeleton / EmptyState | `skel(n)`, `emptyState({ icon, title, body, action })`, `errorState({ msg, retry })` | inline skeleton strings, `.empty` |
| Tooltip | one `[data-tip]` delegate (hover + focus, `aria-describedby`), used for icon buttons and truncated text | `title=` on icon buttons, `.side-tip` |
| Shortcuts overlay | `?` opens a cheat sheet built from the shortcut table | Settings → About shortcut list |

## 6. Design tokens (`web/tokens.css`)

Palette exactly as specified (#03120E bg, #1A1D1A surface, #26413C raised, #3E505B border, #8AB0AB accent),
plus the derived text and status tokens and their 14% alpha backgrounds. Also spacing 4–48, radius 6/10/14,
type scale 12–32, weights 400/500/600, one `--shadow-float`, motion 160 ms ease-out (opacity only under
`prefers-reduced-motion`).

**Two derived values need adjusting to pass AA.** The contrast script caught both:

| Token | Spec | Problem | Proposed |
|---|---|---|---|
| `--color-text-subtle` | `#6F8582` | 4.34:1 on surface, 2.81:1 on raised: fails 4.5:1 for text (and axe flags timestamps) | **`#7A8F8C`** (4.97:1 on surface, 5.6:1 on bg). Inside raised layers, `subtle` is remapped to `text-muted`. |
| danger *text* | `#D97B6C` | 3.68:1 on surface-raised (selected rows, hover) | Keep `#D97B6C` for icons, bars and fills (≥3:1 everywhere). Add **`--color-danger-text: #E89385`** for danger-coloured text (7.24:1 on surface, 4.70:1 on raised). |

### Contrast check output (`node tools/ui/contrast.mjs --md`, with the two adjustments)

| Foreground | Background | Ratio | Needs | Result | Role |
|---|---|---|---|---|---|
| `--color-text` | `--color-bg` | 16.53 | 4.5 | PASS | body text |
| `--color-text-muted` | `--color-bg` | 9.18 | 4.5 | PASS | secondary text, labels |
| `--color-accent` | `--color-bg` | 8.10 | 4.5 | PASS | links, active nav text |
| `--color-success` | `--color-bg` | 8.19 | 4.5 | PASS | status text |
| `--color-warning` | `--color-bg` | 9.60 | 4.5 | PASS | status text |
| `--color-danger-text` | `--color-bg` | 8.15 | 4.5 | PASS | status text |
| `--color-danger` | `--color-bg` | 6.38 | 3 | PASS | danger icon / fill (non-text) |
| `--color-text-subtle` | `--color-bg` | 5.59 | 4.5 | PASS | placeholders/timestamps |
| `--color-accent` | `--color-bg` | 8.10 | 3 | PASS | focus ring / UI component |
| `--color-border` | `--color-bg` | 2.28 | — | n/a | decorative border (no requirement; never text) |
| `--color-text` | `--color-surface` | 14.68 | 4.5 | PASS | body text |
| `--color-text-muted` | `--color-surface` | 8.16 | 4.5 | PASS | secondary text, labels |
| `--color-accent` | `--color-surface` | 7.19 | 4.5 | PASS | links, active nav text |
| `--color-success` | `--color-surface` | 7.27 | 4.5 | PASS | status text |
| `--color-warning` | `--color-surface` | 8.53 | 4.5 | PASS | status text |
| `--color-danger-text` | `--color-surface` | 7.24 | 4.5 | PASS | status text |
| `--color-danger` | `--color-surface` | 5.67 | 3 | PASS | danger icon / fill (non-text) |
| `--color-text-subtle` | `--color-surface` | 4.97 | 4.5 | PASS | placeholders/timestamps |
| `--color-accent` | `--color-surface` | 7.19 | 3 | PASS | focus ring / UI component |
| `--color-border` | `--color-surface` | 2.03 | — | n/a | decorative border (no requirement; never text) |
| `--color-text` | `--color-surface-raised` | 9.52 | 4.5 | PASS | body text |
| `--color-text-muted` | `--color-surface-raised` | 5.29 | 4.5 | PASS | secondary text, labels |
| `--color-accent` | `--color-surface-raised` | 4.66 | 4.5 | PASS | links, active nav text |
| `--color-success` | `--color-surface-raised` | 4.72 | 4.5 | PASS | status text |
| `--color-warning` | `--color-surface-raised` | 5.53 | 4.5 | PASS | status text |
| `--color-danger-text` | `--color-surface-raised` | 4.70 | 4.5 | PASS | status text |
| `--color-danger` | `--color-surface-raised` | 3.68 | 3 | PASS | danger icon / fill (non-text) |
| `--color-accent` | `--color-surface-raised` | 4.66 | 3 | PASS | focus ring / UI component |
| `--color-border` | `--color-surface-raised` | 1.31 | — | n/a | decorative border (no requirement; never text) |
| `--color-on-accent` | `--color-accent` | 8.10 | 4.5 | PASS | primary button label |
| `--color-on-accent` | `--color-accent-hover` | 10.00 | 4.5 | PASS | primary button label (hover) |
| `--color-success` | `--color-success-bg (14% on surface = #283328)` | 5.63 | 4.5 | PASS | badge text on its tint |
| `--color-text` | `--color-success-bg (14% on surface)` | 11.37 | 4.5 | PASS | alert body on tint |
| `--color-warning` | `--color-warning-bg (14% on surface = #353225)` | 6.44 | 4.5 | PASS | badge text on its tint |
| `--color-text` | `--color-warning-bg (14% on surface)` | 11.09 | 4.5 | PASS | alert body on tint |
| `--color-danger-text` | `--color-danger-bg (14% on surface = #352a25)` | 5.93 | 4.5 | PASS | badge text on its tint |
| `--color-text` | `--color-danger-bg (14% on surface)` | 12.01 | 4.5 | PASS | alert body on tint |
| `--color-accent` | `--color-accent-bg (14% on surface = #2a322e)` | 5.57 | 4.5 | PASS | badge text on its tint |
| `--color-text` | `--color-accent-bg (14% on surface)` | 11.37 | 4.5 | PASS | alert body on tint |

**0 failing pair(s).**

## 7. Interactive features

Already present (kept, restyled): ⌘K palette, `g`+letter page jumps, `/` focus filter, `[` sidebar, Esc closes,
drawers, menus, toasts, confirmations for destructive actions (typed confirmation for critical units).

| Shortcut | Action | New? |
|---|---|---|
| `⌘K` / `Ctrl K` | Command palette | — |
| `?` | Shortcut cheat sheet | **new** |
| `g` then `o a p n f m d s w b x l t y r c` | Go to page | — |
| `/` | Focus the page filter | — |
| `[` | Collapse/expand the sidebar | — |
| `j` / `k`, `Enter` | Move the row selection / open the drawer in any DataTable | **new** |
| `x` | Toggle selection of the focused row | **new** |
| `r` | Refresh the current page's data | **new** |
| `Esc` | Close the topmost overlay / clear the selection | extended |

Also new: column visibility and density toggles (saved per table), filter chips synced to the URL, clickable
StatTiles, chart legend toggles, an Overview range selector, undo on reversible toasts, inline editing kept where it
already exists (boot toggles, restart-policy selects, site enable toggles), and complex forms (startup app, nginx
site, port inventory) moved into drawers with an "Advanced" disclosure.

Not adding: draggable widget rearrangement. It needs a drag library or ~3 KB of fiddly pointer code. I'll add
**collapsible widgets with the state remembered** instead, and rearranging only if you want it (Q4).

## 8. Things that look like they need backend changes (flagged, not doing)

- **KPI deltas vs the previous period.** Overview computes deltas client-side against the 1h rolling average from
  `/api/trends?summary=1`, so no API change. Trends tiles compare against the previous window only if the data covers
  it. Otherwise the delta is hidden (no fake numbers).
- **Activity feed.** There's no event log endpoint. The panel is built client-side from alerts plus state changes seen
  in the SSE stream *during this session*, and it says so. A persistent feed would need a backend change.
- **Bulk actions.** These loop the existing per-item endpoints with per-item error toasts. No new endpoints.
- **Custom range on Trends.** `/api/trends` takes fixed ranges only. "Custom" zooms the client-side into the 30d
  data, at 15-minute resolution.

## 9. Delivery plan (small commits, app builds after each)

1. `feat(ui): design tokens + contrast/axe/scroll tooling`: `web/tokens.css` (all colours, spacing, type), app.css migrated to tokens, no layout change.
2. `feat(ui): app shell`: viewport-fit grid, sidebar groups, top bar, user menu, overlay sidebar, tooltips.
3. `feat(ui): shared components`: PageHeader, StatTile, DataTable, FilterBar, Tabs, Pill, Empty/Error/Skeleton, focus-trapped overlays, shortcuts overlay.
4. One commit per page: Overview → Trends → Processes → Services → Docker → Ports → Startup → Security → Report → Nginx → Network → Storage → Tailscale → Logs → Terminal → Settings.
5. `test(ui)`: after-screenshots at 1440×900 / 1280×720 / 390×844, the scroll-fit assertion, axe, the hex grep, then `SUMMARY.md`.

Each page commit removes the CSS it replaced, so the stylesheet shrinks as it goes.

## 10. Open questions (please answer with your approval)

- **Q1: Drop the light theme?** The palette is dark-only. I propose removing light/system theme and the top-bar toggle. Lite mode stays (it now means "no motion, no sparklines").
- **Q2: Go toolchain.** Go isn't installed on this machine, so I can't rebuild the binary or run `go vet` / `go test`. The "before" shots come from the committed `dist/iseall-linux-amd64`. Can I install Go 1.24 user-locally (tarball into `~/.local/go`, no sudo)? Alternatively I can add a dev-only `-webdir` flag that serves `web/` from disk, which also needs Go to build once.
- **Q3: Token adjustments.** Approve `--color-text-subtle: #7A8F8C` and the new `--color-danger-text: #E89385` (section 6)?
- **Q4: Widget rearranging.** Collapsible-only (proposed), or also drag-to-rearrange (≈3 KB, no dependency)?
- **Q5: Removals.** OK to remove the Startup "services enabled at boot" chip wall, the Security exposed-ports table, the Overview rolling-averages table and the sidebar mini-bars? Each is a duplicate and gets replaced by a link to the page that owns that data.
- **Q6: `dist/` binaries.** They're committed. Rebuild and commit them at the end of the overhaul, or leave `dist/` to your release flow?

## Appendix: artefacts

- `docs/ui-overhaul/before/*.png`: every route at 1440×900 and 1280×720 (captured non-root, so Docker, Services and the firewall show their "no access" states).
- `tools/ui/shots.mjs`: screenshots plus a per-route page-overflow readout. `tools/ui/axe.mjs`: axe audit. `tools/ui/contrast.mjs`: token contrast check (reads `web/tokens.css` once it exists).
- Run: start iseall, then `cd tools/ui && npm i && ISEALL_PASS=… node shots.mjs <dir> 1440x900`.
