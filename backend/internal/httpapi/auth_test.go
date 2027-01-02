package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	sessionID = "b1000000-0000-4000-8000-000000000001"
	factorID  = "f1000000-0000-4000-8000-000000000001"
)

// fakeAuth lets in whoever sends the id of a person as a token, and records the rest.
// newcomerID signed up: it is not one of the fixtures.
const newcomerID = "b9000000-0000-4000-8000-000000000001"

type fakeAuth struct {
	calls [][]string
	err   error
}

func (f *fakeAuth) record(call ...string) error {
	f.calls = append(f.calls, call)
	return f.err
}

// known refuses the token of nobody, as the service does.
func (f *fakeAuth) known(access string) error {
	if f.err == nil && access != ownerID && access != staffID && access != newcomerID {
		return &store.Error{Code: auth.CodeExpired}
	}
	return nil
}

func (f *fakeAuth) grant() auth.Grant {
	if f.err != nil {
		return auth.Grant{}
	}
	return auth.Grant{AccessToken: "access", RefreshToken: "refresh", Token: auth.Token{SessionID: sessionID, AAL: "aal1"}}
}

func (f *fakeAuth) SignIn(_ context.Context, trace, email, password string) (auth.Grant, error) {
	return f.grant(), f.record("SignIn", trace, email, password)
}

func (f *fakeAuth) Refresh(_ context.Context, trace, refresh, access string) (auth.Grant, error) {
	return f.grant(), f.record("Refresh", trace, refresh, access)
}

func (f *fakeAuth) Factors(_ context.Context, trace, access string) ([]auth.Factor, error) {
	return []auth.Factor{{ID: factorID, Kind: "TOTP", Status: "VERIFIED", CreatedAt: "2026-12-30T15:00:00Z"}}, errors.Join(f.known(access), f.record("Factors", trace, access))
}

func (f *fakeAuth) VerifyCode(_ context.Context, trace, access, factor, code string) (auth.Grant, error) {
	return f.grant(), errors.Join(f.known(access), f.record("VerifyCode", trace, access, factor, code))
}

func (f *fakeAuth) SignOut(_ context.Context, trace, access string) error {
	return errors.Join(f.known(access), f.record("SignOut", trace, access))
}

func (f *fakeAuth) Authenticate(_ context.Context, _, access string) (store.Actor, error) {
	switch {
	case f.err != nil:
		return store.Actor{}, f.err
	case access == ownerID:
		return store.Actor{ID: ownerID}, nil
	case access == newcomerID:
		return store.Actor{ID: newcomerID}, nil
	case access == staffID:
		return store.Actor{ID: staffID, Subrole: "ADMIN_COMPLIANCE"}, nil
	}
	return store.Actor{}, &store.Error{Code: auth.CodeExpired}
}

const grantJSON = `{"access_token": "access", "refresh_token": "refresh", "token_type": "Bearer", "expires_in": 900,
	"session_id": "` + sessionID + `", "aal": "aal1", "trace_id": "` + traceID + `"}`

func TestAuthRoutes(t *testing.T) {
	for name, test := range map[string]struct {
		method, path, token, body, want string
		call                            []string
	}{
		"login": {"POST", "/auth/login", "", `{"email": "rosa@libox.test", "password": " with spaces "}`, grantJSON,
			[]string{"SignIn", traceID, "rosa@libox.test", " with spaces "}},
		"refresh": {"POST", "/auth/refresh", "", `{"refresh_token": "old"}`, grantJSON,
			[]string{"Refresh", traceID, "old", ""}},
		"refresh that names its session": {"POST", "/auth/refresh", "expired", `{"refresh_token": "old"}`, grantJSON,
			[]string{"Refresh", traceID, "old", "expired"}},
		"factors": {"GET", "/auth/mfa/factors", staffID, "", `{"items": [{"factor_id": "` + factorID + `", "factor_kind": "TOTP",
			"status": "VERIFIED", "created_at": "2026-12-30T15:00:00Z"}], "trace_id": "` + traceID + `"}`,
			[]string{"Factors", traceID, staffID}},
		"code": {"POST", "/auth/mfa/challenge", staffID, `{"factor_id": "` + factorID + `", "code": "012345"}`, grantJSON,
			[]string{"VerifyCode", traceID, staffID, factorID, "012345"}},
		"sign out": {"POST", "/auth/sessions/revoke", ownerID, `{"scope": "CURRENT"}`,
			`{"scope": "CURRENT", "status": "REVOKED", "trace_id": "` + traceID + `"}`,
			[]string{"SignOut", traceID, ownerID}},
	} {
		t.Run(name, func(t *testing.T) {
			api := newTestAPI()
			assertJSON(t, api.do(test.method, "/api/v2"+test.path, test.token, test.body), http.StatusOK, test.want)
			if want := [][]string{test.call}; !reflect.DeepEqual(api.auth.calls, want) {
				t.Errorf("calls %q, want %q", api.auth.calls, want)
			}
		})
	}
}

func TestAuthRoutesRefuseWhatCannotBeRight(t *testing.T) {
	for name, test := range map[string]struct{ path, body string }{
		"no email":        {"/auth/login", `{"email": " ", "password": "x"}`},
		"no password":     {"/auth/login", `{"email": "rosa@libox.test", "password": ""}`},
		"extra field":     {"/auth/login", `{"email": "rosa@libox.test", "password": "x", "role": "ADMIN_SUPER"}`},
		"no token":        {"/auth/refresh", `{"refresh_token": ""}`},
		"short code":      {"/auth/mfa/challenge", `{"factor_id": "` + factorID + `", "code": "12345"}`},
		"code of letters": {"/auth/mfa/challenge", `{"factor_id": "` + factorID + `", "code": "12345a"}`},
		"code with more":  {"/auth/mfa/challenge", `{"factor_id": "` + factorID + `", "code": "123456\n"}`},
		"no factor":       {"/auth/mfa/challenge", `{"factor_id": "../../admin", "code": "123456"}`},
		"every session":   {"/auth/sessions/revoke", `{"scope": "ALL"}`},
		"no scope":        {"/auth/sessions/revoke", `{}`},
	} {
		t.Run(name, func(t *testing.T) {
			api := newTestAPI()
			assertError(t, api.do("POST", "/api/v2"+test.path, ownerID, test.body), http.StatusBadRequest, "ERR_REQUEST_INVALID")
			if len(api.auth.calls) != 0 {
				t.Errorf("calls %q", api.auth.calls)
			}
		})
	}
}

// Longer than any real one, it is a wrong password and not a riddle about the limits.
func TestAPasswordTooLongIsAWrongPassword(t *testing.T) {
	api := newTestAPI()
	response := api.do("POST", "/api/v2/auth/login", "", `{"email": "rosa@libox.test", "password": "`+strings.Repeat("a", 129)+`"}`)
	assertError(t, response, http.StatusUnauthorized, "ERR_AUTH_INVALID_CREDENTIALS")
	if len(api.auth.calls) != 0 {
		t.Errorf("calls %q", api.auth.calls)
	}
}

func TestAuthErrorsBecomeHTTP(t *testing.T) {
	for code, want := range map[string]struct {
		status  int
		message string
	}{
		// The messages are the ones of L3 V27.
		"ERR_AUTH_INVALID_CREDENTIALS": {http.StatusUnauthorized, "Los datos de acceso no son correctos."},
		"ERR_AUTH_MFA_REQUIRED":        {http.StatusUnauthorized, "Se requiere verificación adicional."},
		"ERR_AUTH_TOKEN_EXPIRED":       {http.StatusUnauthorized, "La sesión expiró. Ingresa nuevamente."},
		"ERR_AUTH_TOKEN_REUSE":         {http.StatusUnauthorized, "Se detectó un problema de seguridad. Ingresa nuevamente."},
		"ERR_AUTH_RATE_LIMITED":        {http.StatusTooManyRequests, "Demasiados intentos. Espera unos minutos."},
		"ERR_AUTH_UNAVAILABLE":         {http.StatusServiceUnavailable, "Ahora mismo no podemos comprobar tu acceso. Inténtalo en unos minutos."},
	} {
		api := newTestAPI()
		api.auth.err = &store.Error{Code: code}
		for _, response := range []*httptest.ResponseRecorder{
			api.do("POST", "/api/v2/auth/login", "", `{"email": "rosa@libox.test", "password": "x"}`),
			api.do("GET", "/api/v2/clients", ownerID, ""),
		} {
			if message := assertError(t, response, want.status, code); message != want.message {
				t.Errorf("%s: %q, want %q", code, message, want.message)
			}
			if got := response.Header().Get("WWW-Authenticate"); (got == "Bearer") != (want.status == http.StatusUnauthorized) {
				t.Errorf("%s: WWW-Authenticate %q", code, got)
			}
		}
		assertCalls(t, api.service)
	}
}

func TestSessionTellsWhoItIs(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", "/api/v2/auth/session", ownerID, ""), http.StatusOK, `{"user_id": "`+ownerID+`", "name": "Rosa Quispe",
		"role": "Titular", "staff": false, "verified": true, "trace_id": "`+traceID+`"}`)
	assertCalls(t, api.service, call{"Verified", clients.Actor{}, []string{ownerID}})
	assertJSON(t, newTestAPI().do("GET", "/api/v2/auth/session", staffID, ""), http.StatusOK, `{"user_id": "`+staffID+`", "name": "Carmen Salas",
		"role": "Cumplimiento", "staff": true, "verified": false, "trace_id": "`+traceID+`"}`)
}

// Whoever signed up gave no name.
func TestASessionOfANewAccountHasNoNameOfItsOwn(t *testing.T) {
	assertJSON(t, newTestAPI().do("GET", "/api/v2/auth/session", newcomerID, ""), http.StatusOK, `{"user_id": "`+newcomerID+`",
		"name": "Tu cuenta", "role": "", "staff": false, "verified": false, "trace_id": "`+traceID+`"}`)
}

// open are the routes that nobody has to sign in for. Any other one of this package is private, also
// the ones written after this test.
var open = []string{
	"/", "GET /healthz", "GET /api/v2/local/people", "GET /api/v2/raffles", "GET /api/v2/raffles/{ref}",
	"POST /api/v2/auth/login", "POST /api/v2/auth/refresh",
	"GET /api/v2/auth/register/requirements", "POST /api/v2/auth/register", "POST /api/v2/auth/verify-contact", "POST /api/v2/auth/resend-contact",
}

// bodies of the routes that read theirs before they ask who sends it.
var bodies = map[string]string{
	"POST /api/v2/auth/mfa/challenge":   `{"factor_id": "` + factorID + `", "code": "123456"}`,
	"POST /api/v2/auth/sessions/revoke": `{"scope": "CURRENT"}`,
}

func TestEveryPrivateRouteNeedsASession(t *testing.T) {
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	private := 0
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		content, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, found := range regexp.MustCompile(`mux\.HandleFunc\("([^"]+)"`).FindAllStringSubmatch(string(content), -1) {
			if slices.Contains(open, found[1]) {
				continue
			}
			private++
			method, path, _ := strings.Cut(found[1], " ")
			path = strings.ReplaceAll(path, "{id}", clientID)
			t.Run(found[1], func(t *testing.T) {
				for name, dress := range map[string]func(*http.Request){
					"nothing":           func(*http.Request) {},
					"the old header":    func(r *http.Request) { r.Header.Set("X-Libox-Local-Actor", ownerID) },
					"a cookie":          func(r *http.Request) { r.AddCookie(&http.Cookie{Name: "libox_access", Value: ownerID}) },
					"another scheme":    func(r *http.Request) { r.Header.Set("Authorization", "Basic "+ownerID) },
					"a query":           func(r *http.Request) { r.URL.RawQuery = "access_token=" + ownerID },
					"a token of nobody": func(r *http.Request) { r.Header.Set("Authorization", "Bearer a.b.c") },
				} {
					api := newTestAPI()
					request := httptest.NewRequest(method, path, strings.NewReader(bodies[found[1]]))
					request.Host = "127.0.0.1:8080"
					request.Header.Set("X-Trace-Id", traceID)
					dress(request)
					response := httptest.NewRecorder()
					api.handler.ServeHTTP(response, request)
					if response.Code != http.StatusUnauthorized {
						t.Errorf("with %s: %d %s", name, response.Code, response.Body)
					}
					if len(api.service.calls) != 0 || len(api.raffles.calls) != 0 {
						t.Errorf("with %s, the service was used: %v %v", name, api.service.calls, api.raffles.calls)
					}
				}
			})
		}
	}
	if private < 25 {
		t.Errorf("only %d private routes were found: does the test still know how to look for them?", private)
	}
}
