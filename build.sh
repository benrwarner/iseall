#!/usr/bin/env sh
# Cross-compiles iseall into dist/ for every Raspberry Pi generation, x86-64 Linux and macOS.
# Needs Go ≥ 1.24 (no cgo). By default the web UI is minified first, which needs Node:
# tools/web/minify.mjs (esbuild) writes build/web/, and the binaries embed that (-tags minified).
# MINIFY=0 ./build.sh skips the step and embeds web/ as written; then only Go is needed.
set -eu
cd "$(dirname "$0")"
VERSION="${VERSION:-1.1.0}"
MINIFY="${MINIFY:-1}"
TAGS=""
if [ "$MINIFY" = 1 ]; then
  command -v node >/dev/null 2>&1 || { echo "Minifying the UI needs Node. Install it, or run MINIFY=0 ./build.sh"; exit 1; }
  [ -d tools/web/node_modules/esbuild ] || (cd tools/web && npm ci --silent)
  node tools/web/minify.mjs
  TAGS="minified"
fi
mkdir -p dist
build() { # name GOARCH [GOARM]
  echo "→ dist/iseall-$1"
  CGO_ENABLED=0 GOOS="${1%%-*}" GOARCH="$2" GOARM="${3:-}" \
    go build -trimpath -tags "$TAGS" -ldflags "-s -w -X main.version=$VERSION" -o "dist/iseall-$1" .
}
build linux-arm64 arm64       # Pi 3/4/5/Zero 2 W on a 64-bit OS (the usual case)
build linux-armv7 arm 7       # Pi 2/3/4 on a 32-bit OS
build linux-armv6 arm 6       # Pi 1 / Zero / Zero W
build linux-amd64 amd64       # any x86-64 server
build darwin-arm64 arm64      # Apple Silicon Macs (install with ./install-mac.sh)
build darwin-amd64 amd64      # Intel Macs
ls -lh dist/
