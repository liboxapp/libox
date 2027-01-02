package main

import (
	"context"
	"testing"
	"testing/synctest"
	"time"
)

// A sign-up is answered before its account exists, so stopping waits for it, but not for ever.
func TestStoppingWaitsForWhatWasAnswered(t *testing.T) {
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
