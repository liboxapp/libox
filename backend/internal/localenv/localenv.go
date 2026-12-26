// Package localenv reads the environment of the local stack: where to listen, which database
// to use and the fictitious people who can act. It has no meaning outside a developer's machine.
package localenv

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
)

// Person is one of the fictitious people of the seed. Subrole is nil for an owner.
type Person struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Role    string  `json:"role"`
	Subrole *string `json:"subrole"`
}

// Fixtures is what the seed and the service share.
type Fixtures struct {
	People           []Person `json:"people"`
	IdentityProvider string   `json:"identity_provider"`
	LegalDocuments   []string `json:"legal_documents"`
}

// Config is everything the service needs to start.
type Config struct {
	DatabaseURL string
	Addr        string
	Fixtures    Fixtures
}

// Load refuses to configure the service unless LIBOX_ENV is local and it listens on loopback:
// anyone who reaches it can act as any of the fixtures' people.
func Load(getenv func(string) string) (Config, error) {
	if getenv("LIBOX_ENV") != "local" {
		return Config{}, errors.New("LIBOX_ENV must be local: this service has no real authentication")
	}
	config := Config{DatabaseURL: getenv("LIBOX_DATABASE_URL"), Addr: getenv("LIBOX_API_ADDR")}
	if config.DatabaseURL == "" {
		return Config{}, errors.New("LIBOX_DATABASE_URL is missing")
	}
	database, err := url.Parse(config.DatabaseURL)
	if err != nil {
		return Config{}, errors.New("LIBOX_DATABASE_URL is not a URL") // the cause would quote it
	}
	if !IsLoopbackHost(database.Hostname()) || database.Query().Has("host") {
		return Config{}, errors.New("LIBOX_DATABASE_URL must point to this machine")
	}
	if err := checkLoopback(config.Addr); err != nil {
		return Config{}, fmt.Errorf("LIBOX_API_ADDR: %w", err)
	}
	fixtures, err := readFixtures(getenv("LIBOX_LOCAL_FIXTURES"))
	if err != nil {
		return Config{}, fmt.Errorf("LIBOX_LOCAL_FIXTURES: %w", err)
	}
	config.Fixtures = fixtures
	return config, nil
}

func checkLoopback(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return err
	}
	if !IsLoopbackHost(host) {
		return fmt.Errorf("%q is not a loopback address", addr)
	}
	return nil
}

// IsLoopbackHost reports whether host, without its port, is this machine.
func IsLoopbackHost(host string) bool {
	return host == "localhost" || net.ParseIP(host).IsLoopback()
}

func readFixtures(path string) (Fixtures, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		return Fixtures{}, err
	}
	var fixtures Fixtures
	if err := json.Unmarshal(content, &fixtures); err != nil {
		return Fixtures{}, err
	}
	if len(fixtures.People) == 0 {
		return Fixtures{}, errors.New("there are no people")
	}
	seen := make(map[string]bool, len(fixtures.People))
	for _, person := range fixtures.People {
		switch {
		case person.ID == "":
			return Fixtures{}, fmt.Errorf("%q has no id", person.Name)
		case seen[person.ID]:
			return Fixtures{}, fmt.Errorf("the id %s is repeated", person.ID)
		case person.Subrole != nil && *person.Subrole == "":
			return Fixtures{}, fmt.Errorf("the subrole of %s is empty: use null for an owner", person.ID)
		}
		seen[person.ID] = true
	}
	return fixtures, nil
}
