package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

// Concurrent identical package-manager runs must execute once and share the result,
// so a report never has two apt processes in the service's memory cgroup at once.
func TestRunHeavySharesOneRun(t *testing.T) {
	log := filepath.Join(t.TempDir(), "runs")
	script := "echo run >> " + log + "; sleep 0.2; echo out"
	var wg sync.WaitGroup
	outs := make([]string, 3)
	for i := range outs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			o, err := runHeavy(context.Background(), "sh", "-c", script)
			if err != nil {
				t.Error(err)
			}
			outs[i] = strings.TrimSpace(string(o))
		}(i)
	}
	wg.Wait()
	b, _ := os.ReadFile(log)
	if n := strings.Count(string(b), "run"); n != 1 {
		t.Fatalf("command ran %d times, want 1", n)
	}
	for _, o := range outs {
		if o != "out" {
			t.Fatalf("got %q, want shared output %q", o, "out")
		}
	}
}
