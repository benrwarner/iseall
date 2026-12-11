# UI overhaul — summary

Branch `feat/ui-overhaul`. The plan and audit are in [PLAN.md](PLAN.md). Screenshots: [`before/`](before) (the v1.0.0 binary) and [`after/`](after), at 1440×900 and 1280×720, plus 390×844 for the after set.

Personal details (e-mail, host and device names, tailnet domain, public and link-local IPv6, MAC addresses) are masked in every screenshot by `tools/ui/redact.mjs`. The Docker and nginx after-shots use fixture data (`tools/ui/mocks.mjs`), because neither service runs on the machine the shots were taken on. All other screens show live data.

## Results against the definition of done

| Check | Result |
|---|---|
| Every route fits 1280×720 and 1440×900: neither the document nor `#content` scrolls (`npm run fit`) | **Pass**: 16/16 routes at both sizes |
| Contrast script (`npm run contrast`) | **Pass**: 0 failing pairs |
| axe, serious and critical (`npm run axe`) | **Pass**: 0 on 16 routes, plus 10 overlay and interaction states (palette, shortcut sheet, alerts, user menu, a drawer, a row menu, table tools, the port drawer, selected and hovered rows, master–detail) |
| No hex or `rgb(` outside `web/tokens.css` | **Pass**, with two exceptions: the `theme-color` meta tag and favicon in `index.html` (these can't read CSS variables), and the canvas `rgba()` helper, which converts token values at runtime |
| `go vet`, `go test`, `go build`, `node --check web/app.js` | **Pass** |
| Payload budget (+15 KB gzipped) | **Over**: +20.9 KB (78.7 KB → 99.7 KB gzip -9). See the open questions |

### Overflow at 1280×720, before → after (px of page scroll)

overview 1002 → 0 · trends 778 → 0 · startup 1874 → 0 · ports 657 → 0 · security 537 → 0 · tailscale 162 → 0 · network 137 → 0 · report 101 (2714 with a report loaded) → 0 · settings 45 → 0 · logs 3 → 0. Every other route was already 0 and still is.

### axe, before → after

Before: color-contrast (Overview 3 nodes, Logs 22), scrollable-region-focusable (Startup, Logs), select-name (Logs), label (Settings sliders and passwords). After: none.

## What changed

**Design system.** `web/tokens.css` holds every colour literal:
- the brief's palette, with two derived values adjusted for contrast (`--color-text-subtle #7A8F8C`, `--color-danger-text #E89385`);
- opaque status tints, so badges keep AA contrast on hovered and selected rows;
- chart, ANSI and z-index tokens;
- type scale 12–32 with weights 400/500/600, spacing on a 4px grid, radii 6/10/14, motion at 160ms ease-out, and 44px controls on coarse pointers.

Depth comes from layers (bg → surface → raised), not shadows. The only shadow is on floating menus.

**Shell.** A 100dvh grid where only inner regions scroll. The sidebar is grouped (Monitor / Manage / Secure / Tools) with Settings pinned at the bottom. It collapses to icons with tooltips, and below 1024px it becomes an overlay. The top bar has a compact health summary (hidden on Overview), the search trigger, the live indicator, alerts, and a user menu.

**Shared components.**
- Toasts with an icon, a role, and an optional Undo action.
- Drawers and modals with focus trap, Esc to close, return of focus, and labels.
- `formDrawer` with inline validation (`aria-invalid` plus messages), and menus with arrow-key navigation and checkbox items.
- Popovers and tooltips (from `title`/`data-tip`; icon-only buttons get an `aria-label`).
- Chart legends that toggle series.
- Table helpers: filter chips, a search box, column visibility and density (saved per table), sticky headers, multi-select with a bulk bar, `runBulk` (which calls the existing per-item endpoints), skeleton, empty and error states with Retry.
- `setQuery` keeps filters in the URL.

**Pages.**
- **Overview**: KPI tiles (value, delta against the 1h average, sparkline, click-through); a live/1h/24h range; charts with toggleable legends; System tabs (cores, disk I/O, filesystems); an activity feed; web apps; a Customize menu to hide widgets.
- **Trends**: a range selector, clickable metric tiles with change against 30 days, one large chart, and Insights / Busiest hours / Compare tabs.
- **Processes, Services, Docker**: URL-synced filters, table tools, bulk actions (terminate/kill; restart, start, stop, enable, disable; start, stop, restart), Undo on start/stop/enable/disable/pause, and collapsible compose stacks.
- **Network**: a master–detail interface list. **Storage**: summary tiles, Filesystems/Devices tabs and the I/O chart.
- **Ports**: tiles that filter, a map whose zones scroll, a sortable listening table, a connections tab, and the port inventory editor as a validated drawer.
- **Startup**: tiles and tabs (apps, containers, boot timeline, timers and cron, other). The app form is a drawer with an Advanced section and validation that matches the server's name rule.
- **Security**: tiles, posture, and Sessions / Failed logins / Updates tabs.
- **Report**: a routine selector with due badges, the scan target in an expandable row, a score strip whose tiles filter, and Findings / To confirm / Exposure / Change log tabs. The agent brief and export are in the header. Deleting a change-log entry now asks for confirmation.
- **Nginx**: a status strip (a failing config test is a tile that opens the error), Test and Reload in view with the rest in ⋯, a sites table, the new-site wizard as a drawer, and Undo on enable/disable.
- **Tailscale**: a device table with filters and a details drawer.
- **Logs**: labelled filters synced to the URL; clear, download and reset in ⋯.
- **Settings**: section navigation, labelled sliders with unsaved-changes state, a validated password form, a layout reset with Undo.

**Removed, merged or moved**
- Light theme and its selector (dark only).
- Overview gauges (replaced by tiles) and sidebar mini-bars (replaced by the top-bar health summary).
- Startup's "services enabled at boot" chip wall: it's now a tile linking to `Services?f=enabled`.
- Security's exposed-ports table: it's now a tile linking to Ports.
- Overview's rolling-averages table: moved to Trends → Compare.

**Keyboard.** `Ctrl/⌘ K` palette, `?` cheat sheet, `/` filter, `[` sidebar, `g` + letter to change page, `r` refresh, `j`/`k` rows, `Enter` open, `x` select, `Esc` closes the top layer, then clears the selection. Arrow keys work in tabs, menus, the interface list and the settings sections.

**Responsive.** Below 1360px some secondary columns hide (process threads and age, inodes, connection direction). Below 1024px the sidebar becomes an overlay. Below 768px the page scrolls, grids stack, and drawers and modals go full screen.

## Dev tooling (never shipped)

`tools/ui/` has dev dependencies `playwright` and `@axe-core/playwright`. It uses the system Chrome unless `PW_BUNDLED` is set. Scripts: `shots.mjs` (redacted screenshots; `MOCK=1` for fixtures), `fit.mjs` (scroll check), `axe.mjs` (routes plus overlay states; `AXE_NODES=1` prints nodes), `contrast.mjs` and `peek.mjs`. All take `ISEALL_URL` and `ISEALL_PASS`. No API, data model or business logic changed.

## Open questions

1. **Payload budget.** The UI is +20.9 KB gzipped against the +15 KB allowance. The growth is feature code (table tooling, overlays, keyboard support, the page rewrites), not dead code: no unused functions remain, and 18 dead CSS rules were removed. Stripping comments and indentation alone saves about 4.7 KB (still +16 KB). A real minifier would bring it comfortably under budget, but the project has no build step today: it would mean adding one (for example `esbuild` as a dev dependency, run before `go build`). Is that wanted, or is the overage acceptable?
2. **Screenshots in git history.** The first commit on this branch (`6b6487d`) added before-screenshots that were *not* redacted (they show the tailnet account e-mail, device names and public IPv6). Later commits replace them with redacted versions, but the originals stay in history. The branch is not pushed, so it can still be rewritten. Should I rewrite it before it goes anywhere?
3. **`dist/` binaries.** They are still the v1.0.0 build with the old UI. Rebuild them, and commit them or leave that to the release process?
