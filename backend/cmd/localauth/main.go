// Command localauth serves the stand-in for Supabase Auth, for the local stack only.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/localauth"
	"github.com/liboxapp/libox/backend/internal/localenv"
)

const maxConnections = 2 // it answers one request at a time

func main() {
	config, err := localenv.LoadProvider(os.Getenv)
	if err != nil {
		log.Fatal(err)
	}
	pool, err := openPool(config.DatabaseURL)
	if err != nil {
		log.Fatal("database: ", err)
	}
	accounts := make([]localauth.Account, 0, len(config.Fixtures.People))
	for _, person := range config.Fixtures.People {
		accounts = append(accounts, localauth.Account{ID: person.ID, Email: person.Email, SecondFactor: person.Subrole != nil})
	}
	handler, err := localauth.New(localauth.Options{
		Accounts: accounts, Issuer: localenv.AuthIssuer,
		Password: config.Fixtures.TestPassword, Code: config.Fixtures.TestCode,
		ServiceKey: config.ServiceKey, Store: localauth.NewPostgres(pool),
	})
	if err != nil {
		log.Fatal(err)
	}
	server := &http.Server{
		Addr:              config.Addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
	}
	log.Printf("test provider listening on %s", config.Addr)
	log.Fatal(server.ListenAndServe())
}

func openPool(url string) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	config.MaxConns = maxConnections
	config.ConnConfig.RuntimeParams["application_name"] = "libox-localauth"
	return pgxpool.NewWithConfig(context.Background(), config)
}
