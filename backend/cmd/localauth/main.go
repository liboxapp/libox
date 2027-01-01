// Command localauth serves the stand-in for Supabase Auth, for the local stack only.
package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/liboxapp/libox/backend/internal/localauth"
	"github.com/liboxapp/libox/backend/internal/localenv"
)

func main() {
	config, err := localenv.LoadProvider(os.Getenv)
	if err != nil {
		log.Fatal(err)
	}
	accounts := make([]localauth.Account, 0, len(config.Fixtures.People))
	for _, person := range config.Fixtures.People {
		accounts = append(accounts, localauth.Account{ID: person.ID, Email: person.Email, SecondFactor: person.Subrole != nil})
	}
	handler, err := localauth.New(localauth.Options{
		Accounts: accounts, Issuer: localenv.AuthIssuer,
		Password: config.Fixtures.TestPassword, Code: config.Fixtures.TestCode,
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
