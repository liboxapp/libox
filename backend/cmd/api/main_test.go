package main

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

// A sign-up is answered before its account exists, so stopping waits for it.
func TestTheServiceStopsWhenWhatItAnsweredIsDone(t *testing.T) {
	ctx, stop := context.WithCancel(t.Context())
	stop()
	var isDone atomic.Bool
	wait := func() { time.Sleep(50 * time.Millisecond); isDone.Store(true) }
	err := serve(ctx, &http.Server{Addr: "127.0.0.1:0", ReadHeaderTimeout: time.Second}, wait, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil || !isDone.Load() {
		t.Errorf("it stopped with %v, done: %t", err, isDone.Load())
	}
}

func TestStoppingDoesNotWaitForEver(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		for name, c := range map[string]struct {
			lasts, waits time.Duration
			settled      bool
		}{
			"there is time": {3 * time.Second, 3 * time.Second, true},
			"there is not":  {time.Hour, 20 * time.Second, false},
		} {
			ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
			started := time.Now()
			if got := settle(ctx, func() { time.Sleep(c.lasts) }); got != c.settled || time.Since(started) != c.waits {
				t.Errorf("%s: %t after %s", name, got, time.Since(started))
			}
			cancel()
		}
		time.Sleep(time.Hour) // what was left ends before the test does
	})
}
