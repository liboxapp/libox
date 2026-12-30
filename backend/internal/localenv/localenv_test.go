package localenv

import (
	"os"
	"path/filepath"
	"testing"
)

const validFixtures = `{
  "people": [
    {"id": "a1000000-0000-4000-8000-000000000001", "name": "Rosa Quispe", "email": "rosa@libox.test", "role": "Titular", "subrole": null},
    {"id": "a1000000-0000-4000-8000-000000000003", "name": "Carmen Salas", "email": "carmen@libox.test", "role": "Cumplimiento", "subrole": "ADMIN_COMPLIANCE"}
  ],
  "test_password": "test-password",
  "test_code": "123456",
  "identity_provider": "IDP_LOCAL",
  "legal_documents": ["a3000000-0000-4000-8000-000000000001"]
}`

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
		"LIBOX_ENV":            "local",
		"LIBOX_AUTH_ADDR":      "127.0.0.1:8090",
		"LIBOX_AUTH_URL":       "http://127.0.0.1:8090/auth/v1",
		"LIBOX_DATABASE_URL":   "postgres://libox_api@127.0.0.1:55417/mod_esquema",
		"LIBOX_API_ADDR":       "127.0.0.1:8080",
		"LIBOX_LOCAL_FIXTURES": writeFixtures(t, validFixtures),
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
	for _, value := range []string{"", "production", "LOCAL"} {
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
	if config.Addr != "127.0.0.1:8090" || config.Fixtures.TestPassword != "test-password" || config.Fixtures.TestCode != "123456" {
		t.Errorf("unexpected config: %+v", config)
	}
	if config.Fixtures.People[0].Email != "rosa@libox.test" {
		t.Errorf("unexpected person: %+v", config.Fixtures.People[0])
	}
}

func TestLoadProviderRefusesToRunAnywhereElse(t *testing.T) {
	for name, override := range map[string]map[string]string{
		"production":     {"LIBOX_ENV": "production"},
		"no environment": {"LIBOX_ENV": ""},
		"every address":  {"LIBOX_AUTH_ADDR": "0.0.0.0:8090"},
		"no address":     {"LIBOX_AUTH_ADDR": ""},
		"no password":    {"LIBOX_LOCAL_FIXTURES": writeFixtures(t, `{"people": [{"id": "a", "name": "A", "email": "a@x"}], "test_code": "123456"}`)},
		"no code":        {"LIBOX_LOCAL_FIXTURES": writeFixtures(t, `{"people": [{"id": "a", "name": "A", "email": "a@x"}], "test_password": "p"}`)},
	} {
		if _, err := LoadProvider(environment(t, override)); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}
