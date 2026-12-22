package main

import (
	"reflect"
	"testing"
)

func TestSplitAddrs(t *testing.T) {
	got := splitAddrs(" 127.0.0.1:8765, tailscale:8765 ,,")
	if want := []string{"127.0.0.1:8765", "tailscale:8765"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("splitAddrs = %q, want %q", got, want)
	}
	if !isTailscaleAddr("Tailscale:8765") || isTailscaleAddr("127.0.0.1:8765") || isTailscaleAddr(":8765") {
		t.Fatal("isTailscaleAddr misclassifies")
	}
}
