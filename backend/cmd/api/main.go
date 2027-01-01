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

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/httpapi"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/raffles"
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
	access := auth.New(config.AuthURL, localenv.AuthIssuer, &http.Client{Timeout: providerTimeout},
		auth.NewPostgres(pool, localenv.AuthIssuer, logger), logger)
	server := &http.Server{
		Addr:              config.Addr,
		Handler:           httpapi.New(access, nil, organizers, raffles.NewPostgres(pool, logger), config.Fixtures, logger),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	logger.Info("listening", "addr", config.Addr)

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
	return nil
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
