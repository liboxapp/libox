// Command sandbox runs the whole test environment on Render, in one container: the stand-in for
// Supabase Auth, the API and the web listen on loopback, as on a developer's machine, and the
// front door is what the internet reaches. deploy/sandbox/Dockerfile puts the files where it looks.
package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/liboxapp/libox/backend/internal/frontdoor"
	"github.com/liboxapp/libox/backend/internal/localenv"
)

const (
	authAddr = "127.0.0.1:8090"
	apiAddr  = "127.0.0.1:8080"
	webHost  = "127.0.0.1"
	webPort  = "3000"
	fixtures = "fixtures.json"

	restartDelay = 5 * time.Second
	longestDelay = 30 * time.Second
	askEvery     = 500 * time.Millisecond

	// Render kills the container 30 s after asking it to stop: first the visits end, then the rest. The
	// service takes 20 s at most, and then says what it left halfway.
	doorTimeout    = 5 * time.Second
	programTimeout = 22 * time.Second
)

// program is one of the parts. health is an address that answers when it is up, and after, if it has
// one, the health of another that has to be up before this one starts, and that ends before it does.
type program struct {
	name    string
	command []string
	env     map[string]string
	health  string
	after   string
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Getenv, logger); err != nil {
		logger.Error("the sandbox stopped", "cause", err.Error())
		os.Exit(1)
	}
}

func run(ctx context.Context, getenv func(string) string, logger *slog.Logger) error {
	if getenv("LIBOX_ENV") != localenv.Sandbox {
		return errors.New("LIBOX_ENV must be sandbox")
	}
	if getenv("PORT") == "" {
		return errors.New("PORT is missing: Render gives it")
	}
	all := programs(getenv)
	for _, p := range all {
		if err := p.check(); err != nil {
			return err
		}
	}
	var isReady atomic.Bool
	web := &url.URL{Scheme: "http", Host: webHost + ":" + webPort}
	door, err := frontdoor.New(getenv("LIBOX_SANDBOX_PASSWORD"), web, isReady.Load)
	if err != nil {
		return fmt.Errorf("LIBOX_SANDBOX_PASSWORD: %w", err)
	}
	server := &http.Server{
		Addr:              ":" + getenv("PORT"),
		Handler:           door,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute, // longer than what is in front, which must be the one that closes
	}

	working, stopWorking := context.WithCancel(context.Background())
	var running sync.WaitGroup
	defer running.Wait()
	defer stopWorking()
	running.Go(func() { runAll(working, all, restartDelay, logger) })
	running.Go(func() {
		waitForAll(working, all, askEvery, logger)
		isReady.Store(true)
	})

	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	logger.Info("the door is open", "addr", server.Addr)
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	stopping, cancel := context.WithTimeout(context.Background(), doorTimeout)
	defer cancel()
	err = server.Shutdown(stopping)
	if errors.Is(err, context.DeadlineExceeded) { // also by a connection in which nobody has said anything
		logger.Warn("connections still open when the door closed")
		return server.Close()
	}
	return err
}

// programs says what runs and what each part is told, which is only what it needs: the web does
// not learn how to enter the database, and nobody but the door knows its password. The service and
// the provider share a key that is drawn here, so it is written nowhere.
func programs(getenv func(string) string) []program {
	authURL, apiHealth := "http://"+authAddr+"/auth/v1", "http://"+apiAddr+"/healthz"
	serviceKey, databaseURL := rand.Text(), getenv("LIBOX_DATABASE_URL")
	return []program{
		{
			name:    "localauth",
			command: []string{"./localauth"},
			env: map[string]string{
				"LIBOX_ENV": localenv.Sandbox, "LIBOX_LOCAL_FIXTURES": fixtures, "LIBOX_AUTH_ADDR": authAddr,
				"LIBOX_AUTH_SERVICE_KEY": serviceKey, "LIBOX_DATABASE_URL": databaseURL,
			},
			health: authURL + "/.well-known/jwks.json",
			// Its accounts are in the database: one at a time knocks there until it opens.
			after: apiHealth,
		},
		{
			name:    "api",
			command: []string{"./api"},
			env: map[string]string{
				"LIBOX_ENV": localenv.Sandbox, "LIBOX_LOCAL_FIXTURES": fixtures, "LIBOX_API_ADDR": apiAddr,
				"LIBOX_AUTH_URL": authURL, "LIBOX_AUTH_SERVICE_KEY": serviceKey, "LIBOX_DATABASE_URL": databaseURL,
			},
			health: apiHealth,
		},
		{
			name:    "web",
			command: []string{"node", "web/server.js"},
			env: map[string]string{
				"LIBOX_ENV": localenv.Sandbox, "LIBOX_API_URL": "http://" + apiAddr, "HOSTNAME": webHost, "PORT": webPort,
			},
			health: "http://" + webHost + ":" + webPort + "/",
		},
	}
}

// check reads what the program will read. A mistake in the environment does not mend itself, so
// the deploy ends there with its cause, instead of trying again for ever.
func (p program) check() error {
	getenv := func(name string) string { return p.env[name] }
	var err error
	switch p.name {
	case "localauth":
		_, err = localenv.LoadProvider(getenv)
	case "api":
		_, err = localenv.Load(getenv)
	}
	return err
}

// runAll keeps the programs running, and returns when all have stopped. The one that starts last also stops
// last: that is the provider, and the service may still need it to finish a sign-up that it has answered.
func runAll(ctx context.Context, all []program, first time.Duration, logger *slog.Logger) {
	lasting, stopLast := context.WithCancel(context.WithoutCancel(ctx))
	defer stopLast()
	var early, late sync.WaitGroup
	for _, p := range all {
		if p.after == "" {
			early.Go(func() { start(ctx, p, first, logger) })
		} else {
			late.Go(func() { start(lasting, p, first, logger) })
		}
	}
	<-ctx.Done()
	early.Wait()
	stopLast()
	late.Wait()
}

// start runs the program once the one that it needs is up.
func start(ctx context.Context, p program, first time.Duration, logger *slog.Logger) {
	if p.after == "" || waitFor(ctx, p.after, askEvery) {
		keepRunning(ctx, p, first, logger)
	}
}

// keepRunning starts the program again whenever it stops. When Supabase has paused the database
// the API cannot start, and once it is back nobody has to do anything here.
func keepRunning(ctx context.Context, p program, first time.Duration, logger *slog.Logger) {
	var delay time.Duration
	for ctx.Err() == nil {
		started := time.Now()
		command := exec.CommandContext(ctx, p.command[0], p.command[1:]...)
		for name, value := range p.env {
			command.Env = append(command.Env, name+"="+value)
		}
		command.Stdout, command.Stderr = os.Stdout, os.Stderr
		command.Cancel = func() error { return command.Process.Signal(syscall.SIGTERM) }
		command.WaitDelay = programTimeout
		err := command.Run()
		if ctx.Err() != nil {
			return
		}
		delay = nextDelay(first, delay, time.Since(started))
		logger.Error("a program stopped, and starts again", "program", p.name, "cause", fmt.Sprint(err), "wait", delay.String())
		pause(ctx, delay)
	}
}

// nextDelay spaces out the starts of a program that does not last. Each start of the API is an attempt to
// enter the database, and the pooler of Supabase blocks for two minutes whoever fails ten times in 150 seconds.
func nextDelay(first, last, lasted time.Duration) time.Duration {
	if last == 0 || lasted > time.Minute {
		return first
	}
	return min(2*last, longestDelay)
}

// waitForAll returns when every program has answered once. From then on the door sends everybody
// to the web, and says itself that it is starting if the web does not answer.
func waitForAll(ctx context.Context, all []program, every time.Duration, logger *slog.Logger) {
	for _, p := range all {
		if !waitFor(ctx, p.health, every) {
			return
		}
		logger.Info("a program answers", "program", p.name)
	}
}

// waitFor returns when the address has answered, or with false if it is time to stop.
func waitFor(ctx context.Context, address string, every time.Duration) bool {
	client := &http.Client{Timeout: 30 * time.Second}
	for !answers(ctx, client, address) {
		if pause(ctx, every); ctx.Err() != nil {
			return false
		}
	}
	return true
}

func answers(ctx context.Context, client *http.Client, address string) bool {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return false
	}
	response, err := client.Do(request)
	if err != nil {
		return false
	}
	_ = response.Body.Close()
	return response.StatusCode == http.StatusOK
}

func pause(ctx context.Context, delay time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(delay):
	}
}
