// Package localenv reads the environment of the local stack: where to listen, which database
// to use and the fictitious people who can act. Besides a developer's machine it only means
// something in the sandbox, the test environment on Render, behind the password of frontdoor.
package localenv

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/liboxapp/libox/backend/internal/pii"
)

// Person is one of the fictitious people of the seed. Subrole is nil for an owner.
type Person struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Email   string  `json:"email"`
	Role    string  `json:"role"`
	Subrole *string `json:"subrole"`
}

// TestKeys stand for the key service, in hexadecimal. They are in the repository, so they protect
// nothing: whoever signs up here does not exist.
type TestKeys struct {
	Data   string `json:"data"`
	Email  string `json:"email"`
	Phone  string `json:"phone"`
	IP     string `json:"ip"`
	Device string `json:"device"`
}

// Fixtures is what the seed and the service share.
type Fixtures struct {
	People           []Person `json:"people"`
	TestPassword     string   `json:"test_password"`
	TestCode         string   `json:"test_code"`
	TestKeys         TestKeys `json:"test_keys"`
	IdentityProvider string   `json:"identity_provider"`
	LegalDocuments   []string `json:"legal_documents"`
}

// Sandbox is the LIBOX_ENV of the test environment on Render. The other one is local.
const Sandbox = "sandbox"

// dataKeyName goes with every value that the key seals.
const dataKeyName = "local-1"

// applicationRole is who the service is in the database, there and here.
const applicationRole = "libox_api"

var errNotLocal = errors.New("LIBOX_ENV must be local or sandbox: this is for tests, with people who do not exist")

// Config is everything the service needs to start. ServiceKey lets it create and delete accounts in
// the provider: whoever starts both draws one for each run.
type Config struct {
	DatabaseURL string
	Addr        string
	AuthURL     string
	ServiceKey  string
	Keys        *pii.TestKeys
	Fixtures    Fixtures
}

// ProviderConfig is what the stand-in for Supabase Auth starts with.
type ProviderConfig struct {
	DatabaseURL string
	Addr        string
	ServiceKey  string
	Fixtures    Fixtures
}

// AuthIssuer is who signs the tokens of the seed's accounts.
const AuthIssuer = "https://auth.libox.test"

// Load refuses to configure the service unless LIBOX_ENV is one of the two for tests and it
// listens on loopback: the password of the fixtures' people is public, so anyone who reaches it
// can sign in as them.
func Load(getenv func(string) string) (Config, error) {
	if !isForTests(getenv) {
		return Config{}, errNotLocal
	}
	config := Config{Addr: getenv("LIBOX_API_ADDR"), AuthURL: getenv("LIBOX_AUTH_URL")}
	var err error
	if config.DatabaseURL, err = databaseURL(getenv); err != nil {
		return Config{}, err
	}
	if config.ServiceKey, err = serviceKey(getenv); err != nil {
		return Config{}, err
	}
	if err := checkLoopback(config.Addr); err != nil {
		return Config{}, fmt.Errorf("LIBOX_API_ADDR: %w", err)
	}
	provider, err := url.Parse(config.AuthURL)
	if err != nil || provider.Scheme != "http" || !IsLoopbackHost(provider.Hostname()) {
		return Config{}, errors.New("LIBOX_AUTH_URL must point to this machine")
	}
	fixtures, err := readFixtures(getenv("LIBOX_LOCAL_FIXTURES"))
	if err != nil {
		return Config{}, fmt.Errorf("LIBOX_LOCAL_FIXTURES: %w", err)
	}
	config.Fixtures = fixtures
	if config.Keys, err = fixtures.TestKeys.open(); err != nil {
		return Config{}, fmt.Errorf("LIBOX_LOCAL_FIXTURES: the test keys: %w", err)
	}
	return config, nil
}

// LoadProvider reads the environment of the stand-in for Supabase Auth.
func LoadProvider(getenv func(string) string) (ProviderConfig, error) {
	if !isForTests(getenv) {
		return ProviderConfig{}, errNotLocal
	}
	config := ProviderConfig{Addr: getenv("LIBOX_AUTH_ADDR")}
	var err error
	if config.DatabaseURL, err = databaseURL(getenv); err != nil {
		return ProviderConfig{}, err
	}
	if config.ServiceKey, err = serviceKey(getenv); err != nil {
		return ProviderConfig{}, err
	}
	if err := checkLoopback(config.Addr); err != nil {
		return ProviderConfig{}, fmt.Errorf("LIBOX_AUTH_ADDR: %w", err)
	}
	fixtures, err := readFixtures(getenv("LIBOX_LOCAL_FIXTURES"))
	if err != nil {
		return ProviderConfig{}, fmt.Errorf("LIBOX_LOCAL_FIXTURES: %w", err)
	}
	if fixtures.TestPassword == "" || fixtures.TestCode == "" {
		return ProviderConfig{}, errors.New("LIBOX_LOCAL_FIXTURES: the test password or the test code is missing")
	}
	config.Fixtures = fixtures
	return config, nil
}

func databaseURL(getenv func(string) string) (string, error) {
	address := getenv("LIBOX_DATABASE_URL")
	if address == "" {
		return "", errors.New("LIBOX_DATABASE_URL is missing")
	}
	check := checkLocalDatabase
	if getenv("LIBOX_ENV") == Sandbox {
		check = checkSandboxDatabase
	}
	if err := check(address); err != nil {
		return "", fmt.Errorf("LIBOX_DATABASE_URL %w", err)
	}
	return address, nil
}

func serviceKey(getenv func(string) string) (string, error) {
	key := getenv("LIBOX_AUTH_SERVICE_KEY")
	if key == "" {
		return "", errors.New("LIBOX_AUTH_SERVICE_KEY is missing")
	}
	return key, nil
}

func (k TestKeys) open() (*pii.TestKeys, error) {
	var failures []error
	bytesOf := func(text string) []byte {
		key, err := hex.DecodeString(text)
		failures = append(failures, err)
		return key
	}
	data := bytesOf(k.Data)
	macs := map[string][]byte{
		pii.Email: bytesOf(k.Email), pii.Phone: bytesOf(k.Phone), pii.IP: bytesOf(k.IP), pii.Device: bytesOf(k.Device),
	}
	if err := errors.Join(failures...); err != nil {
		return nil, err
	}
	return pii.NewTestKeys(dataKeyName, data, macs)
}

func isForTests(getenv func(string) string) bool {
	return slices.Contains([]string{"local", Sandbox}, getenv("LIBOX_ENV"))
}

func checkLocalDatabase(address string) error {
	database, err := url.Parse(address)
	if err != nil {
		return errors.New("is not a URL") // the cause would quote it
	}
	if !IsLoopbackHost(database.Hostname()) || database.Query().Has("host") {
		return errors.New("must point to this machine")
	}
	return nil
}

// checkSandboxDatabase looks at what the driver understands, which reads more than the URL shows.
// The owner of the database can do what the application must not, and its data crosses the
// internet. A login through the connection pooler of Supabase carries its project: role.project.
func checkSandboxDatabase(address string) error {
	config, err := pgconn.ParseConfig(address)
	if err != nil {
		return errors.New("is not a connection string") // the cause could quote it
	}
	if role, _, _ := strings.Cut(config.User, "."); role != applicationRole {
		return fmt.Errorf("must enter as %s, and it enters as %q", applicationRole, config.User)
	}
	isPlain := func(attempt *pgconn.FallbackConfig) bool { return attempt.TLSConfig == nil }
	if config.TLSConfig == nil || slices.ContainsFunc(config.Fallbacks, isPlain) {
		return errors.New("must ask for encryption: add sslmode=require")
	}
	return nil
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
	seen := make(map[string]bool, 2*len(fixtures.People))
	for _, person := range fixtures.People {
		switch {
		case person.ID == "":
			return Fixtures{}, fmt.Errorf("%q has no id", person.Name)
		case seen[person.ID]:
			return Fixtures{}, fmt.Errorf("the id %s is repeated", person.ID)
		case person.Email == "" || seen[person.Email]:
			return Fixtures{}, fmt.Errorf("the email of %s is empty or repeated", person.ID)
		case person.Subrole != nil && *person.Subrole == "":
			return Fixtures{}, fmt.Errorf("the subrole of %s is empty: use null for an owner", person.ID)
		}
		seen[person.ID], seen[person.Email] = true, true
	}
	return fixtures, nil
}
