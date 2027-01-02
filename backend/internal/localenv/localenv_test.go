package localenv

import (
	"maps"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/liboxapp/libox/backend/internal/pii"
)

const validFixtures = `{
  "people": [
    {"id": "a1000000-0000-4000-8000-000000000001", "name": "Rosa Quispe", "email": "rosa@libox.test", "role": "Titular", "subrole": null},
    {"id": "a1000000-0000-4000-8000-000000000003", "name": "Carmen Salas", "email": "carmen@libox.test", "role": "Cumplimiento", "subrole": "ADMIN_COMPLIANCE"}
  ],
  "test_password": "test-password",
  "test_code": "123456",
  "test_keys": {
    "data": "0101010101010101010101010101010101010101010101010101010101010101",
    "email": "0202020202020202020202020202020202020202020202020202020202020202",
    "phone": "0303030303030303030303030303030303030303030303030303030303030303",
    "ip": "0404040404040404040404040404040404040404040404040404040404040404",
    "device": "0505050505050505050505050505050505050505050505050505050505050505"
  },
  "identity_provider": "IDP_LOCAL",
  "legal_documents": ["a3000000-0000-4000-8000-000000000001"]
}`

const testServiceKey = "a-service-key-of-this-run"

func writeFixtures(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "fixtures.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

// load runs Load over a valid environment with the given variables replaced.
func environment(t *testing.T, overrides map[string]string) func(string) string {
	t.Helper()
	env := map[string]string{
		"LIBOX_ENV":              "local",
		"LIBOX_AUTH_ADDR":        "127.0.0.1:8090",
		"LIBOX_AUTH_URL":         "http://127.0.0.1:8090/auth/v1",
		"LIBOX_AUTH_SERVICE_KEY": testServiceKey,
		"LIBOX_DATABASE_URL":     "postgres://libox_api@127.0.0.1:55417/mod_esquema",
		"LIBOX_API_ADDR":         "127.0.0.1:8080",
		"LIBOX_LOCAL_FIXTURES":   writeFixtures(t, validFixtures),
	}
	for name, value := range overrides {
		env[name] = value
	}
	return func(name string) string { return env[name] }
}

func load(t *testing.T, overrides map[string]string) (Config, error) {
	t.Helper()
	return Load(environment(t, overrides))
}

const pooler = "postgresql://libox_api.abcdefghijklmnopqrst:a-secret@aws-1-us-east-1.pooler.supabase.com:5432/postgres"

// sandbox is the environment of the tests on Render, where the database is on another machine.
func sandbox(t *testing.T, overrides map[string]string) func(string) string {
	t.Helper()
	all := map[string]string{"LIBOX_ENV": "sandbox", "LIBOX_DATABASE_URL": pooler + "?sslmode=require"}
	maps.Copy(all, overrides)
	return environment(t, all)
}

func TestLoadReadsTheLocalEnvironment(t *testing.T) {
	config, err := load(t, nil)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if config.DatabaseURL != "postgres://libox_api@127.0.0.1:55417/mod_esquema" || config.Addr != "127.0.0.1:8080" {
		t.Errorf("unexpected config: %+v", config)
	}
	fixtures := config.Fixtures
	if len(fixtures.People) != 2 || fixtures.IdentityProvider != "IDP_LOCAL" || len(fixtures.LegalDocuments) != 1 {
		t.Fatalf("unexpected fixtures: %+v", fixtures)
	}
	rosa, carmen := fixtures.People[0], fixtures.People[1]
	if rosa.ID != "a1000000-0000-4000-8000-000000000001" || rosa.Name != "Rosa Quispe" || rosa.Role != "Titular" || rosa.Subrole != nil {
		t.Errorf("unexpected owner: %+v", rosa)
	}
	if carmen.Subrole == nil || *carmen.Subrole != "ADMIN_COMPLIANCE" {
		t.Errorf("unexpected staff member: %+v", carmen)
	}
}

func TestLoadReadsTheFixturesOfThisRepository(t *testing.T) {
	if _, err := load(t, map[string]string{"LIBOX_LOCAL_FIXTURES": "../../../local/fixtures.json"}); err != nil {
		t.Fatalf("Load: %v", err)
	}
}

func TestLoadGivesTheKeysOfTheFixtures(t *testing.T) {
	config, err := load(t, nil)
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	// What HMAC-SHA256 gives for that key and that message, by another tool.
	const want = "9da40b3d9cf9d5f3a9d1b6632731746dd3eb5a5fe7e693241967eec914a379f8"
	if got, err := pii.New(config.Keys).EmailHash(t.Context(), "Rosa@libox.test"); err != nil || got != want {
		t.Errorf("EmailHash: %s, %v", got, err)
	}
}

func TestLoadRefusesKeysThatDoNotServe(t *testing.T) {
	for name, change := range map[string][2]string{
		"none":                  {`"test_keys"`, `"other_keys"`},
		"one that is not there": {`"phone": "` + strings.Repeat("03", 32), `"phone": "`},
		"one that is not hex":   {strings.Repeat("04", 32), strings.Repeat("zz", 32)},
		"one with two uses":     {strings.Repeat("05", 32), strings.Repeat("02", 32)},
	} {
		content := strings.Replace(validFixtures, change[0], change[1], 1)
		if content == validFixtures {
			t.Fatalf("%s: nothing changed", name)
		}
		if _, err := load(t, map[string]string{"LIBOX_LOCAL_FIXTURES": writeFixtures(t, content)}); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestBothSidesNeedTheServiceKey(t *testing.T) {
	config, err := load(t, nil)
	provider, providerErr := LoadProvider(environment(t, nil))
	if err != nil || providerErr != nil || config.ServiceKey != testServiceKey || provider.ServiceKey != testServiceKey {
		t.Errorf("%q, %v; %q, %v", config.ServiceKey, err, provider.ServiceKey, providerErr)
	}
	missing := map[string]string{"LIBOX_AUTH_SERVICE_KEY": ""}
	if _, err := load(t, missing); err == nil {
		t.Error("the service starts without it")
	}
	if _, err := LoadProvider(environment(t, missing)); err == nil {
		t.Error("the provider starts without it")
	}
}

func TestLoadAcceptsOnlyLoopbackAddresses(t *testing.T) {
	for _, addr := range []string{"127.0.0.1:8080", "localhost:8080", "[::1]:8080"} {
		if _, err := load(t, map[string]string{"LIBOX_API_ADDR": addr}); err != nil {
			t.Errorf("%q rejected: %v", addr, err)
		}
	}
	for _, addr := range []string{"", "127.0.0.1", ":8080", "0.0.0.0:8080", "[::]:8080", "192.168.1.10:8080", "libox.pe:8080", "localhost.libox.pe:8080"} {
		if _, err := load(t, map[string]string{"LIBOX_API_ADDR": addr}); err == nil {
			t.Errorf("%q accepted", addr)
		}
	}
}

func TestLoadRejectsAnEnvironmentThatIsNotLocal(t *testing.T) {
	for _, value := range []string{"", "production", "staging", "LOCAL", "Sandbox"} {
		if _, err := load(t, map[string]string{"LIBOX_ENV": value}); err == nil {
			t.Errorf("LIBOX_ENV=%q accepted", value)
		}
	}
}

func TestLoadRequiresTheDatabaseURL(t *testing.T) {
	if _, err := load(t, map[string]string{"LIBOX_DATABASE_URL": ""}); err == nil {
		t.Error("an empty LIBOX_DATABASE_URL was accepted")
	}
}

func TestLoadRejectsADatabaseOnAnotherMachine(t *testing.T) {
	for _, address := range []string{
		"postgres://libox_api@db.example.com:5432/libox",
		"postgres://libox_api@10.0.0.5/libox",
		"postgres://libox_api@127.0.0.1/libox?host=db.example.com",
		"host=db.example.com dbname=libox",
		"postgres:///libox",
	} {
		if _, err := load(t, map[string]string{"LIBOX_DATABASE_URL": address}); err == nil {
			t.Errorf("%s was accepted", address)
		}
	}
}

func TestTheSandboxEntersAnotherMachineEncryptedAndAsTheApplication(t *testing.T) {
	for _, address := range []string{
		pooler + "?sslmode=require",
		pooler + "?sslmode=verify-full",
		"postgres://libox_api:a-secret@db.example.com/postgres?sslmode=verify-ca",
	} {
		config, err := Load(sandbox(t, map[string]string{"LIBOX_DATABASE_URL": address}))
		if err != nil || config.DatabaseURL != address {
			t.Errorf("%s: %q, %v", address, config.DatabaseURL, err)
		}
	}
	for name, address := range map[string]string{
		"missing":                      "",
		"not a connection string":      "postgresql://libox_api:a-secret@db.example.com:port/postgres?sslmode=require",
		"nothing said of encryption":   pooler,
		"encrypted only if it can":     pooler + "?sslmode=prefer",
		"not encrypted":                pooler + "?sslmode=disable",
		"a socket":                     "postgresql://libox_api:a-secret@/postgres?host=/tmp&sslmode=require",
		"the owner":                    strings.Replace(pooler, "libox_api", "postgres", 1) + "?sslmode=require",
		"the owner, said at the end":   pooler + "?sslmode=require&user=postgres",
		"nobody":                       "postgresql://db.example.com/postgres?sslmode=require",
		"somebody with a similar name": strings.Replace(pooler, "libox_api.", "libox_api_owner.", 1) + "?sslmode=require",
	} {
		_, err := Load(sandbox(t, map[string]string{"LIBOX_DATABASE_URL": address}))
		if err == nil {
			t.Errorf("%s: accepted", name)
		} else if strings.Contains(err.Error(), "a-secret") {
			t.Errorf("%s: the error tells the password: %v", name, err)
		}
	}
}

func TestTheSandboxIsReachedOnlyFromItsOwnMachine(t *testing.T) {
	for name, value := range map[string]string{
		"LIBOX_API_ADDR": "0.0.0.0:8080",
		"LIBOX_AUTH_URL": "https://project.supabase.co/auth/v1",
	} {
		if _, err := Load(sandbox(t, map[string]string{name: value})); err == nil {
			t.Errorf("%s=%s accepted", name, value)
		}
	}
	if _, err := LoadProvider(sandbox(t, nil)); err != nil {
		t.Errorf("LoadProvider: %v", err)
	}
	if _, err := LoadProvider(sandbox(t, map[string]string{"LIBOX_AUTH_ADDR": "0.0.0.0:8090"})); err == nil {
		t.Error("the provider listens to everybody")
	}
}

func TestLoadRejectsUnusableFixtures(t *testing.T) {
	if _, err := load(t, map[string]string{"LIBOX_LOCAL_FIXTURES": ""}); err == nil {
		t.Error("an empty LIBOX_LOCAL_FIXTURES was accepted")
	}
	if _, err := load(t, map[string]string{"LIBOX_LOCAL_FIXTURES": filepath.Join(t.TempDir(), "missing.json")}); err == nil {
		t.Error("a missing file was accepted")
	}
	for name, content := range map[string]string{
		"not JSON":       `people`,
		"nobody":         `{"people": []}`,
		"repeated id":    `{"people": [{"id": "a", "name": "A", "email": "a@x"}, {"id": "a", "name": "B", "email": "b@x"}]}`,
		"empty id":       `{"people": [{"id": "", "name": "A", "email": "a@x"}]}`,
		"empty subrole":  `{"people": [{"id": "a", "name": "A", "email": "a@x", "subrole": ""}]}`,
		"empty email":    `{"people": [{"id": "a", "name": "A"}]}`,
		"repeated email": `{"people": [{"id": "a", "name": "A", "email": "a@x"}, {"id": "b", "name": "B", "email": "a@x"}]}`,
	} {
		if _, err := load(t, map[string]string{"LIBOX_LOCAL_FIXTURES": writeFixtures(t, content)}); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestLoadRequiresAProviderOnThisMachine(t *testing.T) {
	config, err := load(t, nil)
	if err != nil || config.AuthURL != "http://127.0.0.1:8090/auth/v1" {
		t.Fatalf("Load: %+v, %v", config, err)
	}
	for _, address := range []string{"", "127.0.0.1:8090", "https://project.supabase.co/auth/v1", "http://192.168.1.10:8090/auth/v1"} {
		if _, err := load(t, map[string]string{"LIBOX_AUTH_URL": address}); err == nil {
			t.Errorf("%q was accepted", address)
		}
	}
}

func TestLoadProvider(t *testing.T) {
	config, err := LoadProvider(environment(t, nil))
	if err != nil {
		t.Fatalf("LoadProvider: %v", err)
	}
	if config.DatabaseURL != "postgres://libox_api@127.0.0.1:55417/mod_esquema" {
		t.Errorf("unexpected database: %q", config.DatabaseURL)
	}
	if config.Addr != "127.0.0.1:8090" || config.Fixtures.TestPassword != "test-password" || config.Fixtures.TestCode != "123456" {
		t.Errorf("unexpected config: %+v", config)
	}
	if config.Fixtures.People[0].Email != "rosa@libox.test" {
		t.Errorf("unexpected person: %+v", config.Fixtures.People[0])
	}
}

func TestLoadProviderRefusesToRunAnywhereElse(t *testing.T) {
	for name, override := range map[string]map[string]string{
		"production":      {"LIBOX_ENV": "production"},
		"no environment":  {"LIBOX_ENV": ""},
		"every address":   {"LIBOX_AUTH_ADDR": "0.0.0.0:8090"},
		"no address":      {"LIBOX_AUTH_ADDR": ""},
		"no database":     {"LIBOX_DATABASE_URL": ""},
		"a real database": {"LIBOX_DATABASE_URL": pooler},
		"no password":     {"LIBOX_LOCAL_FIXTURES": writeFixtures(t, `{"people": [{"id": "a", "name": "A", "email": "a@x"}], "test_code": "123456"}`)},
		"no code":         {"LIBOX_LOCAL_FIXTURES": writeFixtures(t, `{"people": [{"id": "a", "name": "A", "email": "a@x"}], "test_password": "p"}`)},
	} {
		if _, err := LoadProvider(environment(t, override)); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}
