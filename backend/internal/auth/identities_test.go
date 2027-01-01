package auth

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/liboxapp/libox/backend/internal/localauth"
)

const (
	testServiceKey = "the-key-of-the-service"
	newSubject     = "b1000000-0000-4000-8000-000000000001"
	newEmail       = "ana@libox.test"
	newPassword    = "una-clave-de-ana"
)

// gate is a provider in front of which the test can stand.
type gate struct {
	*Identities
	log      *bytes.Buffer
	paths    []string
	password *Service
	// refuse answers in place of the provider the paths that end like this.
	refuse string
}

func newGate(t *testing.T, key string) *gate {
	t.Helper()
	inner, err := localauth.New(localauth.Options{
		Accounts: []localauth.Account{{ID: testSubject, Email: "rosa@libox.test"}},
		Password: testPassword, Code: testCode, Issuer: testIssuer, ServiceKey: testServiceKey,
	})
	if err != nil {
		t.Fatal(err)
	}
	g := &gate{log: &bytes.Buffer{}}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.paths = append(g.paths, r.Method+" "+strings.TrimPrefix(r.URL.Path, "/auth/v1"))
		if g.refuse != "" && strings.HasSuffix(r.URL.Path, g.refuse) {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		inner.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	logger := slog.New(slog.NewJSONHandler(g.log, nil))
	g.Identities = NewIdentities(server.URL+"/auth/v1", key, server.Client(), logger)
	g.password = New(server.URL+"/auth/v1", testIssuer, server.Client(), &memory{closed: map[string]string{}}, logger)
	return g
}

func (g *gate) create(t *testing.T) {
	t.Helper()
	if err := g.Create(t.Context(), newSubject, newEmail, newPassword); err != nil {
		t.Fatal(err)
	}
}

func TestAnIdentityIsCreatedConfirmedAndEnters(t *testing.T) {
	g := newGate(t, testServiceKey)
	g.create(t)
	if is, err := g.IsConfirmed(t.Context(), newSubject); is || err != nil {
		t.Errorf("before the code: IsConfirmed = %v, %v", is, err)
	}
	_, err := g.password.SignIn(t.Context(), testTrace, newEmail, newPassword)
	wantCode(t, "before the code", err, CodeInvalidCredentials)
	if err := g.SendCode(t.Context(), newEmail); err != nil {
		t.Fatal(err)
	}
	if err := g.Confirm(t.Context(), testTrace, newEmail, testCode); err != nil {
		t.Fatal(err)
	}
	if is, err := g.IsConfirmed(t.Context(), newSubject); !is || err != nil {
		t.Errorf("after the code: IsConfirmed = %v, %v", is, err)
	}
	if _, err := g.password.SignIn(t.Context(), testTrace, newEmail, newPassword); err != nil {
		t.Errorf("after the code: %v", err)
	}
}

func TestTheSessionThatConfirmingOpensIsEnded(t *testing.T) {
	for _, refuse := range []string{"", "/logout"} {
		g := newGate(t, testServiceKey)
		g.create(t)
		g.SendCode(t.Context(), newEmail)
		g.refuse = refuse
		if err := g.Confirm(t.Context(), testTrace, newEmail, testCode); err != nil {
			t.Errorf("refusing %q: %v", refuse, err)
		}
		if last := g.paths[len(g.paths)-1]; last != "POST /logout" {
			t.Errorf("the last call was %s", last)
		}
		if warned := strings.Contains(g.log.String(), testTrace); warned != (refuse != "") {
			t.Errorf("refusing %q, the log is %q", refuse, g.log)
		}
	}
}

func TestABadCodeIsNotATroubleOfTheProvider(t *testing.T) {
	g := newGate(t, testServiceKey)
	g.create(t)
	wantCode(t, "never asked for", g.Confirm(t.Context(), testTrace, newEmail, testCode), CodeInvalidCredentials)
	g.SendCode(t.Context(), newEmail)
	wantCode(t, "wrong", g.Confirm(t.Context(), testTrace, newEmail, "000000"), CodeInvalidCredentials)
	g.refuse = "/verify"
	wantCode(t, "no answer", g.Confirm(t.Context(), testTrace, newEmail, testCode), CodeUnavailable)
}

func TestAnEmailThatCannotBeCreated(t *testing.T) {
	g := newGate(t, testServiceKey)
	if err := g.Create(t.Context(), newSubject, "rosa@libox.test", newPassword); !errors.Is(err, ErrEmailTaken) {
		t.Errorf("taken: %v", err)
	}
	if err := g.Create(t.Context(), newSubject, "ana@example.com", newPassword); !errors.Is(err, ErrEmailRefused) {
		t.Errorf("refused: %v", err)
	}
}

func TestDeletingAnIdentityTwiceIsNoTrouble(t *testing.T) {
	g := newGate(t, testServiceKey)
	g.create(t)
	for range 2 {
		if err := g.Delete(t.Context(), newSubject); err != nil {
			t.Error(err)
		}
	}
	g.create(t) // the email is free
	g.refuse = newSubject
	wantCode(t, "no answer", g.Delete(t.Context(), newSubject), CodeUnavailable)
	_, err := g.IsConfirmed(t.Context(), newSubject)
	wantCode(t, "no answer", err, CodeUnavailable)
}

func TestNobodyIsConfirmedWithoutAnIdentity(t *testing.T) {
	if is, err := newGate(t, testServiceKey).IsConfirmed(t.Context(), newSubject); is || err != nil {
		t.Errorf("IsConfirmed = %v, %v", is, err)
	}
}

// A wrong service key is a mistake in our configuration. It must not look like the visitor's.
func TestAServiceKeyThatIsRefusedIsOurTrouble(t *testing.T) {
	g := newGate(t, "another-key")
	wantCode(t, "Create", g.Create(t.Context(), newSubject, newEmail, newPassword), CodeUnavailable)
	wantCode(t, "Delete", g.Delete(t.Context(), newSubject), CodeUnavailable)
	_, err := g.IsConfirmed(t.Context(), newSubject)
	wantCode(t, "IsConfirmed", err, CodeUnavailable)
}

func TestWhatTheProviderSaysToTheService(t *testing.T) {
	for _, test := range []struct {
		status     int
		code, want string
	}{
		{429, "over_email_send_rate_limit", CodeRateLimited},
		{400, "validation_failed", CodeUnavailable}, // what we sent was checked before
		{403, "not_admin", CodeUnavailable},
		{403, "bad_jwt", CodeUnavailable},
		{500, "unexpected_failure", CodeUnavailable},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(test.status)
			fmt.Fprintf(w, `{"error_code": %q}`, test.code)
		}))
		identities := NewIdentities(server.URL, testServiceKey, server.Client(), slog.New(slog.DiscardHandler))
		name := fmt.Sprintf("%d %q", test.status, test.code)
		wantCode(t, "Create, "+name, identities.Create(t.Context(), newSubject, newEmail, newPassword), test.want)
		wantCode(t, "SendCode, "+name, identities.SendCode(t.Context(), newEmail), test.want)
		server.Close()
	}
}

func TestAnotherIdentityThanTheOneAskedForIsRefused(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `{"id": "b1000000-0000-4000-8000-00000000000f", "email_confirmed_at": "2027-01-01T15:00:00Z"}`)
	}))
	defer server.Close()
	identities := NewIdentities(server.URL, testServiceKey, server.Client(), slog.New(slog.DiscardHandler))
	wantCode(t, "Create", identities.Create(t.Context(), newSubject, newEmail, newPassword), CodeUnavailable)
	is, err := identities.IsConfirmed(t.Context(), newSubject)
	wantCode(t, "IsConfirmed", err, CodeUnavailable)
	if is {
		t.Error("the answer about somebody else was taken")
	}
}

func TestNothingOfASignUpReachesTheLogOrTheErrors(t *testing.T) {
	g := newGate(t, testServiceKey)
	g.create(t)
	said := []error{
		g.Create(context.Background(), newSubject, newEmail, newPassword),
		g.Confirm(t.Context(), testTrace, newEmail, "987654"),
	}
	g.SendCode(t.Context(), newEmail)
	g.refuse = "/logout"
	said = append(said, g.Confirm(t.Context(), testTrace, newEmail, testCode))
	text := g.log.String() + fmt.Sprint(said)
	for _, secret := range []string{newEmail, newPassword, "987654", testCode, testServiceKey} {
		if strings.Contains(text, secret) {
			t.Errorf("%q can be read in %s", secret, text)
		}
	}
}
