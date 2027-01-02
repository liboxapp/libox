package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math/rand/v2"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/liboxapp/libox/backend/internal/localauth"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

var quiet = slog.New(slog.NewTextHandler(io.Discard, nil))

// A sign-up is answered before its account exists, so stopping waits for it.
func TestTheServiceStopsWhenWhatItAnsweredIsDone(t *testing.T) {
	ctx, stop := context.WithCancel(t.Context())
	stop()
	var isDone atomic.Bool
	wait := func() { time.Sleep(50 * time.Millisecond); isDone.Store(true) }
	err := serve(ctx, &http.Server{Addr: "127.0.0.1:0", ReadHeaderTimeout: time.Second}, wait, quiet)
	if err != nil || !isDone.Load() {
		t.Errorf("it stopped with %v, done: %t", err, isDone.Load())
	}
}

// The whole program, asked to stop when it has answered and the provider is still creating the identity.
func TestTheProgramFinishesTheSignUpThatItAnswered(t *testing.T) {
	database := os.Getenv("LIBOX_TEST_DATABASE_URL")
	if database == "" {
		t.Skip("LIBOX_TEST_DATABASE_URL is not set: run `make check-go`")
	}
	serviceKey := strings.Repeat("k", 64)
	handler, err := localauth.New(localauth.Options{
		Password: "libox-de-ensayo", Code: "123456", Issuer: localenv.AuthIssuer, Now: time.Now, ServiceKey: serviceKey,
	})
	if err != nil {
		t.Fatal(err)
	}
	var isCodeSent atomic.Bool
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/auth/v1/admin/users" {
			time.Sleep(2 * time.Second) // a sign-up is answered after one
		}
		handler.ServeHTTP(w, r)
		if r.URL.Path == "/auth/v1/resend" {
			isCodeSent.Store(true)
		}
	}))
	defer provider.Close()
	free, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := free.Addr().String()
	_ = free.Close()
	for name, value := range map[string]string{
		"LIBOX_ENV": "local", "LIBOX_LOCAL_FIXTURES": "../../../local/fixtures.json", "LIBOX_API_ADDR": address,
		"LIBOX_AUTH_URL": provider.URL + "/auth/v1", "LIBOX_AUTH_SERVICE_KEY": serviceKey, "LIBOX_DATABASE_URL": database,
	} {
		t.Setenv(name, value)
	}
	ctx, stop := context.WithCancel(t.Context())
	defer stop()
	ended := make(chan error, 1)
	go func() { ended <- run(ctx, quiet) }()

	register := "http://" + address + "/api/v2/auth/register"
	var needed struct {
		Documents []map[string]any `json:"documents"`
	}
	for deadline := time.Now().Add(10 * time.Second); needed.Documents == nil && time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		if response, err := http.Get(register + "/requirements"); err == nil {
			_ = json.NewDecoder(response.Body).Decode(&needed)
			_ = response.Body.Close()
		}
	}
	accepted := make([]map[string]any, len(needed.Documents))
	for i, d := range needed.Documents {
		accepted[i] = map[string]any{"document_version_id": d["document_version_id"], "evidence_hash": d["evidence_hash"]}
	}
	body, err := json.Marshal(map[string]any{
		"email": store.NewID() + "@libox.test", "password": "una clave de ensayo", "phone": fmt.Sprintf("+519%08d", rand.IntN(1e8)),
		"birth_date": "1990-02-28", "accepted_documents": accepted,
	})
	if err != nil {
		t.Fatal(err)
	}
	response, err := http.Post(register, "application/json", strings.NewReader(string(body)))
	if err != nil {
		t.Fatal(err)
	}
	_ = response.Body.Close()
	if response.StatusCode != http.StatusAccepted || isCodeSent.Load() {
		t.Fatalf("status %d, with the code sent: %t", response.StatusCode, isCodeSent.Load())
	}

	stop()
	if err := <-ended; err != nil || !isCodeSent.Load() {
		t.Errorf("it ended with %v, and the code was sent: %t", err, isCodeSent.Load())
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
