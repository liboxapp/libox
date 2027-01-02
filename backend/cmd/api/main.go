// Command api serves the organizer and raffle use cases over HTTP, for the local stack only.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata" // the age of a visitor is the one in the market, and the image may not have its time zone

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/httpapi"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/raffles"
	"github.com/liboxapp/libox/backend/internal/signup"
)

const (
	maxConnections   = 10
	statementTimeout = "15000" // ms
	startTimeout     = 10 * time.Second
	providerTimeout  = 10 * time.Second
	stopTimeout      = 20 * time.Second // longer than statementTimeout
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, logger); err != nil {
		logger.Error("the service stopped", "cause", err.Error())
		os.Exit(1)
	}
}

func run(ctx context.Context, logger *slog.Logger) error {
	config, err := localenv.Load(os.Getenv)
	if err != nil {
		return err
	}
	pool, err := openPool(ctx, config.DatabaseURL)
	if err != nil {
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()

	organizers := clients.NewPostgres(pool, config.Fixtures, logger)
	provider := &http.Client{Timeout: providerTimeout}
	access := auth.New(config.AuthURL, localenv.AuthIssuer, provider, auth.NewPostgres(pool, localenv.AuthIssuer, logger), logger)
	signUp := signup.New(signup.Options{
		Store:      signup.NewPostgres(pool, localenv.AuthIssuer, logger),
		Identities: auth.NewIdentities(config.AuthURL, config.ServiceKey, provider, logger),
		Vault:      pii.New(config.Keys), Logger: logger, Now: time.Now,
	})
	server := &http.Server{
		Addr:              config.Addr,
		Handler:           httpapi.New(access, signUp, organizers, raffles.NewPostgres(pool, logger), config.Fixtures, logger),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	return serve(ctx, server, signUp.Wait, logger)
}

// serve answers until it is asked to stop, and then waits for what it has answered and not finished.
func serve(ctx context.Context, server *http.Server, wait func(), logger *slog.Logger) error {
	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	logger.Info("listening", "addr", server.Addr)

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	stopping, cancel := context.WithTimeout(context.Background(), stopTimeout)
	defer cancel()
	if err := server.Shutdown(stopping); err != nil {
		return err
	}
	if err := <-failed; !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	if !settle(stopping, wait) {
		logger.Warn("some sign-ups were left halfway: another one with the same email takes their place")
	}
	return nil
}

// settle waits for what is left of the requests that were answered, and tells if there was time for it.
func settle(ctx context.Context, wait func()) bool {
	settled := make(chan struct{})
	go func() { wait(); close(settled) }()
	select {
	case <-settled:
		return true
	case <-ctx.Done():
		return false
	}
}

func openPool(ctx context.Context, url string) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	config.MaxConns = maxConnections
	config.ConnConfig.RuntimeParams["application_name"] = "libox-api"
	config.ConnConfig.RuntimeParams["statement_timeout"] = statementTimeout
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, err
	}
	starting, cancel := context.WithTimeout(ctx, startTimeout)
	defer cancel()
	if err := pool.Ping(starting); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}
