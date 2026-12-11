//go:build minified

package main

import "embed"

// Release builds (`go build -tags minified`, which build.sh uses) serve build/web/:
// a copy of web/ with JS and CSS minified by tools/web/minify.mjs.
//
//go:embed build/web
var webFS embed.FS

const webRoot = "build/web"
