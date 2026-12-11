//go:build !minified

package main

import "embed"

// Default builds serve web/ exactly as written, so `go build` needs nothing but Go.
//
//go:embed web
var webFS embed.FS

const webRoot = "web"
