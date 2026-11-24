#!/usr/bin/env sh
# Installs iseall on macOS as a per-user LaunchAgent (no sudo): starts at login, restarts if it dies,
# and runs as a low-priority background process so it never competes with what you're doing.
#   ./install-mac.sh                 # picks dist/iseall-darwin-<arch> (or ./iseall)
#   ./install-mac.sh --port 9000
#   ./install-mac.sh --uninstall
set -eu

PORT=8765
UNINSTALL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="$2"; shift ;;
    --uninstall) UNINSTALL=1 ;;
    *) echo "unknown option: $1"; exit 1 ;;
  esac
  shift
done

[ "$(uname -s)" = "Darwin" ] || { echo "This installer is for macOS. On Linux use: sudo ./install.sh"; exit 1; }
[ "$(id -u)" -ne 0 ] || { echo "Run as your normal user (no sudo) — iseall installs as a LaunchAgent."; exit 1; }
cd "$(dirname "$0")"

LABEL=com.iseall.agent
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
BIN_DIR="$HOME/.local/bin"
CONF_DIR="$HOME/Library/Application Support/iseall"
LOG="$HOME/Library/Logs/iseall.log"
DOMAIN="gui/$(id -u)"

if [ "$UNINSTALL" -eq 1 ]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST" "$BIN_DIR/iseall"
  echo "iseall removed. Config kept in $CONF_DIR"
  exit 0
fi

case "$(uname -m)" in
  arm64) ARCH=darwin-arm64 ;;
  x86_64) ARCH=darwin-amd64 ;;
  *) echo "unsupported architecture $(uname -m)"; exit 1 ;;
esac
BIN="dist/iseall-$ARCH"
[ -f "$BIN" ] || BIN=./iseall
[ -f "$BIN" ] || { echo "No binary found. Run ./build.sh first (or copy dist/iseall-$ARCH here)."; exit 1; }

mkdir -p "$BIN_DIR" "$CONF_DIR" "$HOME/Library/LaunchAgents"
chmod 700 "$CONF_DIR"
install -m 0755 "$BIN" "$BIN_DIR/iseall.new" && mv -f "$BIN_DIR/iseall.new" "$BIN_DIR/iseall"
# downloaded/scp'd binaries can carry quarantine; an unsigned cross-compiled binary needs an ad-hoc signature on Apple Silicon
xattr -d com.apple.quarantine "$BIN_DIR/iseall" 2>/dev/null || true
codesign --force --sign - "$BIN_DIR/iseall" 2>/dev/null || true

USER_SHELL="$(dscl . -read "/Users/$(id -un)" UserShell 2>/dev/null | awk '{print $2}')"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$BIN_DIR/iseall</string>
    <string>-addr</string><string>:$PORT</string>
    <string>-config</string><string>$CONF_DIR/config.json</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <!-- Background = efficiency cores + low I/O priority: the dashboard must never be what slows the Mac down -->
  <key>ProcessType</key><string>Background</string>
  <key>Nice</key><integer>10</integer>
  <key>EnvironmentVariables</key>
  <dict>
    <key>GOMEMLIMIT</key><string>40MiB</string>
    <key>SHELL</key><string>${USER_SHELL:-/bin/zsh}</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST"

TS="$(command -v tailscale || echo /Applications/Tailscale.app/Contents/MacOS/Tailscale)"
IP="$("$TS" ip -4 2>/dev/null | head -1 || true)"
[ -n "$IP" ] || IP="$(ipconfig getifaddr en0 2>/dev/null || echo localhost)"
echo
echo "  ✓ iseall is running and starts at every login (logs: $LOG)."
echo "  → open http://$IP:$PORT and create your password."
echo "  (reset it any time:  ~/.local/bin/iseall -passwd -config \"$CONF_DIR/config.json\")"
