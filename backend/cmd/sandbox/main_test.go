package main

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync/atomic"
	"syscall"
	"testing"
	"time"
)

const (
	database = "postgresql://libox_api.ref:a-secret@db.example.com:5432/postgres?sslmode=require"
	password = "a-password-that-is-long-enough"
)

// The tests start this same binary as a program: it writes what happens to it in a file.
func TestMain(m *testing.M) {
	diary := os.Getenv("TEST_DIARY")
	if diary == "" {
		os.Exit(m.Run())
	}
	write := func(line string) {
		file, err := os.OpenFile(diary, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
		if err != nil {
			panic(err)
		}
		_, _ = file.WriteString(line + "\n")
		_ = file.Close()
	}
	asked := make(chan os.Signal, 1)
	signal.Notify(asked, syscall.SIGTERM)
	write("started, HOME=" + os.Getenv("HOME"))
	if os.Getenv("TEST_STOPS") != "" {
		os.Exit(1)
	}
	<-asked
	write(os.Getenv("TEST_NAME") + "asked to stop")
	if os.Getenv("TEST_LINGERS") != "" {
		time.Sleep(200 * time.Millisecond)
		write(os.Getenv("TEST_NAME") + "ended")
	}
}

func child(t *testing.T, env map[string]string) (program, func() string) {
	t.Helper()
	diary := filepath.Join(t.TempDir(), "diary")
	env["TEST_DIARY"] = diary
	return program{name: "child", command: []string{os.Args[0]}, env: env}, func() string {
		content, _ := os.ReadFile(diary)
		return string(content)
	}
}

func environment(overrides map[string]string) func(string) string {
	env := map[string]string{
		"LIBOX_ENV": "sandbox", "PORT": "0", "LIBOX_DATABASE_URL": database, "LIBOX_SANDBOX_PASSWORD": password,
	}
	for name, value := range overrides {
		env[name] = value
	}
	return func(name string) string { return env[name] }
}

func eventually(t *testing.T, what string, happened func() bool) {
	t.Helper()
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if happened() {
			return
		}
	}
	t.Fatalf("it never happened: %s", what)
}

var quiet = slog.New(slog.NewTextHandler(io.Discard, nil))

func TestEachProgramReceivesOnlyWhatItNeeds(t *testing.T) {
	seen := map[string]bool{}
	for _, p := range programs(environment(nil)) {
		seen[p.name] = true
		if p.env["LIBOX_ENV"] != "sandbox" {
			t.Errorf("%s runs in %q", p.name, p.env["LIBOX_ENV"])
		}
		for name, value := range p.env {
			if value == password {
				t.Errorf("%s receives the password of the door, in %s", p.name, name)
			}
			if strings.Contains(value, "a-secret") != (p.name != "web" && name == "LIBOX_DATABASE_URL") {
				t.Errorf("%s receives %s=%s", p.name, name, value)
			}
			if strings.Contains(value, "0.0.0.0") {
				t.Errorf("%s listens to everybody: %s=%s", p.name, name, value)
			}
		}
	}
	if len(seen) != 3 || !seen["localauth"] || !seen["api"] || !seen["web"] {
		t.Errorf("it runs %v", seen)
	}
}

// The key lets whoever has it create and delete accounts in the provider.
func TestTheServiceKeyIsDrawnForEachRunAndOnlyForWhoUsesIt(t *testing.T) {
	keys := map[string]bool{}
	for range 2 {
		given := map[string]string{}
		for _, p := range programs(environment(nil)) {
			given[p.name] = p.env["LIBOX_AUTH_SERVICE_KEY"]
		}
		if len(given["api"]) < 20 || given["localauth"] != given["api"] || given["web"] != "" {
			t.Errorf("the keys are %q", given)
		}
		keys[given["api"]] = true
	}
	if len(keys) != 2 {
		t.Error("two runs have the same key")
	}
}

// The provider keeps its accounts in the database too. If both knocked at the same time with a password
// that does not serve, the pooler of Supabase would block them for ever.
func TestTheProviderStartsWhenTheDatabaseLetsTheServiceIn(t *testing.T) {
	byName := map[string]program{}
	for _, p := range programs(environment(nil)) {
		byName[p.name] = p
	}
	if byName["localauth"].after != byName["api"].health || byName["api"].after != "" || byName["web"].after != "" {
		t.Errorf("they wait for %q, %q and %q", byName["localauth"].after, byName["api"].after, byName["web"].after)
	}
}

func TestAProgramWaitsForTheOneItNeeds(t *testing.T) {
	var up, asked atomic.Bool
	needed := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if !up.Load() {
			w.WriteHeader(http.StatusServiceUnavailable)
		}
		asked.Store(true)
	}))
	defer needed.Close()
	p, diary := child(t, map[string]string{})
	p.after = needed.URL
	ctx, stop := context.WithCancel(t.Context())
	ended := make(chan struct{})
	go func() { start(ctx, p, time.Millisecond, quiet); close(ended) }()
	eventually(t, "it asks", asked.Load)
	time.Sleep(50 * time.Millisecond)
	if got := diary(); got != "" {
		t.Errorf("it did not wait: %q", got)
	}
	up.Store(true)
	eventually(t, "it starts", func() bool { return strings.Contains(diary(), "started") })
	stop()
	<-ended

	up.Store(false)
	ctx, stop = context.WithCancel(t.Context())
	stop()
	start(ctx, p, time.Millisecond, quiet) // it ends, although what it waits for never comes
}

func TestAProgramThatStopsIsStartedAgain(t *testing.T) {
	p, diary := child(t, map[string]string{"TEST_STOPS": "1"})
	ctx, stop := context.WithCancel(t.Context())
	defer stop()
	ended := make(chan struct{})
	go func() { keepRunning(ctx, p, time.Millisecond, quiet); close(ended) }()

	eventually(t, "it starts three times", func() bool { return strings.Count(diary(), "started") >= 3 })

	stop()
	eventually(t, "it is left alone", func() bool {
		select {
		case <-ended:
			return true
		default:
			return false
		}
	})
	if strings.Contains(diary(), "HOME=/") {
		t.Error("the program sees the environment of this one")
	}
}

func TestAProgramThatCannotStartDoesNotKnockTooOften(t *testing.T) {
	// Each start of the API is an attempt to enter the database, and the pooler of Supabase blocks for
	// two minutes whoever fails ten times in 150 seconds.
	starts, clock, delay := 0, time.Duration(0), time.Duration(0)
	for clock <= 150*time.Second {
		starts++
		delay = nextDelay(restartDelay, delay, time.Second)
		clock += delay
	}
	if starts >= 8 {
		t.Errorf("%d starts in 150 seconds", starts)
	}
	if delay > time.Minute {
		t.Errorf("the last wait is of %s: whoever mends the password would have to wait too long", delay)
	}
	if got := nextDelay(restartDelay, delay, time.Hour); got != restartDelay {
		t.Errorf("a program that had been working for an hour waits %s", got)
	}
}

func TestAProgramIsAskedToStopBeforeItIsKilled(t *testing.T) {
	p, diary := child(t, map[string]string{})
	ctx, stop := context.WithCancel(t.Context())
	ended := make(chan struct{})
	go func() { keepRunning(ctx, p, time.Millisecond, quiet); close(ended) }()
	eventually(t, "it starts", func() bool { return strings.Contains(diary(), "started") })

	stop()
	<-ended

	if got := diary(); strings.Count(got, "started") != 1 || !strings.Contains(got, "asked to stop") {
		t.Errorf("what happened to it: %q", got)
	}
}

// The service may still be finishing a sign-up, and for that it needs the provider.
func TestTheProviderStopsWhenTheServiceHasEnded(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer up.Close()
	service, diary := child(t, map[string]string{"TEST_NAME": "service ", "TEST_LINGERS": "1"})
	provider := service
	provider.env = map[string]string{"TEST_DIARY": service.env["TEST_DIARY"], "TEST_NAME": "provider "}
	provider.after = up.URL
	ctx, stop := context.WithCancel(t.Context())
	ended := make(chan struct{})
	go func() { runAll(ctx, []program{provider, service}, time.Millisecond, quiet); close(ended) }()
	eventually(t, "both start", func() bool { return strings.Count(diary(), "started") == 2 })

	stop()
	<-ended

	if got := diary(); !strings.HasSuffix(got, "service asked to stop\nservice ended\nprovider asked to stop\n") {
		t.Errorf("what happened: %q", got)
	}
}

func TestItOpensWhenEveryProgramHasAnswered(t *testing.T) {
	var up atomic.Bool
	slow := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if !up.Load() {
			w.WriteHeader(http.StatusInternalServerError)
		}
	}))
	defer slow.Close()
	fast := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer fast.Close()
	all := []program{{name: "fast", health: fast.URL}, {name: "slow", health: slow.URL}}
	var isReady atomic.Bool
	go func() {
		waitForAll(t.Context(), all, time.Millisecond, quiet)
		isReady.Store(true)
	}()

	time.Sleep(50 * time.Millisecond)
	if isReady.Load() {
		t.Fatal("it opened with one that answers 500")
	}
	up.Store(true)
	eventually(t, "it opens", isReady.Load)
}

// Here there is nothing to run, as when Supabase has paused the database and the API cannot start.
func TestTheDoorAnswersWhileTheRestCannotStart(t *testing.T) {
	t.Chdir("../../../local") // where fixtures.json is
	free, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := free.Addr().String()
	_ = free.Close()
	_, port, _ := net.SplitHostPort(address)
	ctx, stop := context.WithCancel(t.Context())
	ended := make(chan error, 1)
	go func() { ended <- run(ctx, environment(map[string]string{"PORT": port}), quiet) }()

	ask := func(path string) int {
		request, _ := http.NewRequest("GET", "http://"+address+path, nil)
		if path != "/healthz" {
			request.SetBasicAuth("libox", password)
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			return 0
		}
		_ = response.Body.Close()
		return response.StatusCode
	}
	eventually(t, "it says that it is alive", func() bool { return ask("/healthz") == http.StatusOK })
	if status := ask("/"); status != http.StatusServiceUnavailable {
		t.Errorf("it answers %d to a visit", status)
	}
	// Browsers open connections in advance, and may say nothing in them.
	silent, err := net.Dial("tcp", address)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = silent.Close() }()

	stop()
	select {
	case err := <-ended:
		if err != nil {
			t.Errorf("it ended with %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Error("it does not end")
	}
}

func TestItDoesNotStartWithAWrongEnvironment(t *testing.T) {
	t.Chdir("../../../local") // where fixtures.json is
	for name, override := range map[string]map[string]string{
		"it is not the sandbox":     {"LIBOX_ENV": "local"},
		"no port":                   {"PORT": ""},
		"no password":               {"LIBOX_SANDBOX_PASSWORD": ""},
		"no database":               {"LIBOX_DATABASE_URL": ""},
		"the database of this Mac":  {"LIBOX_DATABASE_URL": "postgres://libox_api@127.0.0.1:55417/mod_esquema"},
		"the owner of the database": {"LIBOX_DATABASE_URL": strings.Replace(database, "libox_api", "postgres", 1)},
	} {
		ctx, stop := context.WithTimeout(t.Context(), 5*time.Second)
		err := run(ctx, environment(override), quiet)
		if err == nil || ctx.Err() != nil {
			t.Errorf("%s: %v", name, err)
		} else if strings.Contains(err.Error(), "a-secret") {
			t.Errorf("%s: the error tells the password: %v", name, err)
		}
		stop()
	}
}
