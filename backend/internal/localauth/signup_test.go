package localauth

import (
	"bytes"
	"errors"
	"net/http"
	"testing"
	"time"
)

const (
	serviceKey  = "the-key-of-the-service"
	ana         = "ana@libox.test"
	anaPassword = "una-clave-de-ana"
)

// shelf keeps the accounts the way a table would, and fails when it is told to.
type shelf struct {
	kept   map[string]Registered
	broken error
}

func (s *shelf) Load() ([]Registered, error) {
	var all []Registered
	for _, account := range s.kept {
		all = append(all, account)
	}
	return all, s.broken
}

func (s *shelf) Save(account Registered) error {
	if s.broken == nil {
		s.kept[account.ID] = account
	}
	return s.broken
}

func (s *shelf) Delete(id string) error {
	if s.broken == nil {
		delete(s.kept, id)
	}
	return s.broken
}

// newSignUpAPI starts a provider over what the shelf keeps, so calling it again is a restart.
func newSignUpAPI(t *testing.T, kept *shelf) *api {
	t.Helper()
	time := &clock{now: time.Date(2027, 1, 1, 15, 0, 0, 0, time.UTC)}
	handler, err := New(Options{
		Accounts: []Account{{ID: ownerID, Email: "rosa@libox.test"}},
		Password: password, Code: code, Issuer: issuer, Now: time.Now, ServiceKey: serviceKey, Store: kept,
	})
	if err != nil {
		t.Fatal(err)
	}
	return &api{t: t, clock: time, handler: handler}
}

func newShelf() *shelf { return &shelf{kept: map[string]Registered{}} }

func (a *api) create(email, secret string) answer {
	a.t.Helper()
	return a.do("POST", "/admin/users", serviceKey, map[string]string{"email": email, "password": secret})
}

func (a *api) enter(email, secret string) answer {
	a.t.Helper()
	return a.do("POST", "/token?grant_type=password", "", map[string]string{"email": email, "password": secret})
}

func (a *api) send(email string) answer {
	a.t.Helper()
	return a.do("POST", "/resend", "", map[string]string{"type": "signup", "email": email})
}

func (a *api) confirm(email, token string) answer {
	a.t.Helper()
	return a.do("POST", "/verify", "", map[string]string{"type": "signup", "email": email, "token": token})
}

// expect checks the status and the code of an answer: a code of Supabase Auth, or none.
func expect(t *testing.T, what string, got answer, status int, errorCode string) {
	t.Helper()
	if got.Status != status || got.ErrorCode != errorCode {
		t.Errorf("%s: %d %q, want %d %q", what, got.Status, got.ErrorCode, status, errorCode)
	}
}

func TestANewAccountEntersOnlyAfterConfirmingItsEmail(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	created := a.create(ana, anaPassword)
	if created.Status != http.StatusOK || created.ID == "" {
		t.Fatalf("create: %+v", created)
	}
	expect(t, "before confirming", a.enter(ana, anaPassword), http.StatusBadRequest, "email_not_confirmed")
	expect(t, "send", a.send(ana), http.StatusOK, "")
	if got := a.confirm(ana, code); got.Status != http.StatusOK || got.AccessToken == "" {
		t.Errorf("confirm: %+v, want tokens as Supabase gives", got)
	}
	entered := a.enter(ana, anaPassword)
	if entered.Status != http.StatusOK || claimsOf(t, entered.AccessToken).Subject != created.ID {
		t.Errorf("after confirming: %+v", entered)
	}
}

func TestAWrongPasswordDoesNotTellThatTheEmailIsNotConfirmed(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	a.create(ana, anaPassword)
	expect(t, "wrong password", a.enter(ana, "otra-clave-distinta"), http.StatusBadRequest, "invalid_credentials")
	expect(t, "password of the seed", a.enter(ana, password), http.StatusBadRequest, "invalid_credentials")
}

// Or else the clock would tell whether an email has an account.
func TestAnUnknownEmailTakesAsLongAsOneWithAnAccount(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	a.create(ana, anaPassword)
	fastest := func(email string) time.Duration {
		best := time.Hour
		for range 5 {
			started := time.Now()
			expect(t, email, a.enter(email, "otra-clave-distinta"), http.StatusBadRequest, "invalid_credentials")
			best = min(best, time.Since(started))
		}
		return best
	}
	known, unknown := fastest(ana), fastest("nadie@libox.test")
	if unknown < known/2 {
		t.Errorf("an unknown email takes %s, and one with an account %s", unknown, known)
	}
}

func TestTheSeedKeepsItsPasswordAndItsPlace(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	expect(t, "create", a.create("rosa@libox.test", anaPassword), http.StatusUnprocessableEntity, "email_exists")
	expect(t, "delete", a.do("DELETE", "/admin/users/"+ownerID, serviceKey, nil), http.StatusNotFound, "user_not_found")
	a.signIn("rosa@libox.test")
}

func TestAnEmailHasOneAccount(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	a.create(ana, anaPassword)
	expect(t, "again", a.create(ana, "otra-clave-distinta"), http.StatusUnprocessableEntity, "email_exists")
}

func TestOnlyInventedEmailsHaveAnAccount(t *testing.T) {
	kept := newShelf()
	a := newSignUpAPI(t, kept)
	for _, email := range []string{"ana@example.com", "ana@otherlibox.test", "ana@libox.test.pe", "libox.test"} {
		expect(t, email, a.create(email, anaPassword), http.StatusBadRequest, "email_address_invalid")
	}
	if len(kept.kept) != 0 {
		t.Errorf("%d accounts were created", len(kept.kept))
	}
}

func TestTheServiceChoosesTheIDAndAsksIfItIsConfirmed(t *testing.T) {
	const chosen = "b1000000-0000-4000-8000-000000000001"
	a := newSignUpAPI(t, newShelf())
	look := func(id string) answer { return a.do("GET", "/admin/users/"+id, serviceKey, nil) }
	made := a.do("POST", "/admin/users", serviceKey, map[string]string{"id": chosen, "email": ana, "password": anaPassword})
	if made.ID != chosen {
		t.Errorf("the id is %q, want %q", made.ID, chosen)
	}
	if got := look(chosen); got.ID != chosen || got.ConfirmedAt != "" {
		t.Errorf("before confirming: %+v", got)
	}
	a.send(ana)
	a.confirm(ana, code)
	if got := look(chosen); got.ConfirmedAt != "2027-01-01T15:00:00Z" {
		t.Errorf("after confirming: %+v", got)
	}
	expect(t, "nobody", look("b1000000-0000-4000-8000-000000000002"), http.StatusNotFound, "user_not_found")
	expect(t, "without the key", a.do("GET", "/admin/users/"+chosen, "", nil), http.StatusUnauthorized, "no_authorization")
	again := map[string]string{"id": chosen, "email": "eva@libox.test", "password": anaPassword}
	expect(t, "the id of another", a.do("POST", "/admin/users", serviceKey, again), http.StatusInternalServerError, "unexpected_failure")
	again["id"] = "one"
	expect(t, "not an id", a.do("POST", "/admin/users", serviceKey, again), http.StatusBadRequest, "validation_failed")
}

func TestTheCodeIsGoodOnceAskedForOnceAndForTenMinutes(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	a.create(ana, anaPassword)
	expect(t, "never sent", a.confirm(ana, code), http.StatusForbidden, "otp_expired")
	a.send(ana)
	expect(t, "wrong", a.confirm(ana, "000000"), http.StatusForbidden, "otp_expired")
	expect(t, "of nobody", a.confirm("eva@libox.test", code), http.StatusForbidden, "otp_expired")
	a.clock.advance(10*time.Minute + time.Second)
	expect(t, "late", a.confirm(ana, code), http.StatusForbidden, "otp_expired")
	a.send(ana)
	a.clock.advance(10 * time.Minute)
	expect(t, "just in time", a.confirm(ana, code), http.StatusOK, "")
	expect(t, "twice", a.confirm(ana, code), http.StatusForbidden, "otp_expired")
}

func TestAskingForACodeNeverTellsWhoHasAnAccount(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	expect(t, "nobody", a.send("eva@libox.test"), http.StatusOK, "")
	expect(t, "confirmed", a.send("rosa@libox.test"), http.StatusOK, "")
	expect(t, "of the seed", a.confirm("rosa@libox.test", code), http.StatusForbidden, "otp_expired")
}

func TestAConfirmedAccountIsNotConfirmedAgain(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	a.create(ana, anaPassword)
	a.send(ana)
	a.confirm(ana, code)
	expect(t, "asking for another code", a.send(ana), http.StatusOK, "")
	expect(t, "using it", a.confirm(ana, code), http.StatusForbidden, "otp_expired")
	expect(t, "entering", a.enter(ana, anaPassword), http.StatusOK, "")
}

func TestADeletedAccountLosesItsSessionsAndItsEmail(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	created := a.create(ana, anaPassword)
	a.send(ana)
	open := a.confirm(ana, code)
	rosa := a.signIn("rosa@libox.test")
	expect(t, "delete", a.do("DELETE", "/admin/users/"+created.ID, serviceKey, nil), http.StatusOK, "")
	expect(t, "its session", a.do("GET", "/user", open.AccessToken, nil), http.StatusForbidden, "session_not_found")
	expect(t, "the session of somebody else", a.do("GET", "/user", rosa.AccessToken, nil), http.StatusOK, "")
	expect(t, "entering", a.enter(ana, anaPassword), http.StatusBadRequest, "invalid_credentials")
	expect(t, "deleting twice", a.do("DELETE", "/admin/users/"+created.ID, serviceKey, nil), http.StatusNotFound, "user_not_found")
	if again := a.create(ana, "otra-clave-distinta"); again.Status != http.StatusOK || again.ID == created.ID {
		t.Errorf("the email is not free, or the new account has the old id: %+v", again)
	}
	expect(t, "the code of the old one", a.confirm(ana, code), http.StatusForbidden, "otp_expired")
}

func TestOnlyTheServiceCreatesAndDeletes(t *testing.T) {
	kept := newShelf()
	a := newSignUpAPI(t, kept)
	rosa := a.signIn("rosa@libox.test")
	for name, key := range map[string]string{"no key": "", "another key": "x", "the token of a person": rosa.AccessToken} {
		expect(t, name+", create", a.do("POST", "/admin/users", key, map[string]string{"email": ana, "password": anaPassword}),
			http.StatusUnauthorized, "no_authorization")
		expect(t, name+", delete", a.do("DELETE", "/admin/users/"+ownerID, key, nil), http.StatusUnauthorized, "no_authorization")
	}
	if len(kept.kept) != 0 {
		t.Errorf("%d accounts were created", len(kept.kept))
	}
	// newAPI gives no service key: then nobody is the service, not even who sends an empty one.
	expect(t, "without a service key", newAPI(t).do("POST", "/admin/users", "", map[string]string{"email": ana, "password": anaPassword}),
		http.StatusUnauthorized, "no_authorization")
}

// Keeping it ran out of time after doing it: then the account is where it lasts, and not in memory.
func TestAnAccountKeptWithoutAnAnswerCanBeDeleted(t *testing.T) {
	kept := newShelf()
	a := newSignUpAPI(t, kept)
	const lost = "d3000000-0000-4000-8000-000000000001"
	kept.kept[lost] = Registered{ID: lost, Email: ana}
	expect(t, "delete", a.do("DELETE", "/admin/users/"+lost, serviceKey, nil), http.StatusNotFound, "user_not_found")
	if len(kept.kept) != 0 {
		t.Errorf("it is still there: %+v", kept.kept)
	}
}

func TestTheAccountsOutliveTheProgram(t *testing.T) {
	kept := newShelf()
	before := newSignUpAPI(t, kept)
	before.create(ana, anaPassword)
	before.create("eva@libox.test", anaPassword)
	before.send(ana)
	before.confirm(ana, code)

	after := newSignUpAPI(t, kept)
	expect(t, "the confirmed one", after.enter(ana, anaPassword), http.StatusOK, "")
	expect(t, "the other one", after.enter("eva@libox.test", anaPassword), http.StatusBadRequest, "email_not_confirmed")
}

func TestThePasswordIsNotKept(t *testing.T) {
	kept := newShelf()
	a := newSignUpAPI(t, kept)
	a.create(ana, anaPassword)
	a.create("eva@libox.test", anaPassword)
	var hashes [][]byte
	for _, account := range kept.kept {
		if bytes.Contains(account.PasswordHash, []byte(anaPassword)) || len(account.PasswordHash) == 0 {
			t.Errorf("the hash of %s is %q", account.Email, account.PasswordHash)
		}
		hashes = append(hashes, account.PasswordHash)
	}
	if len(hashes) != 2 || bytes.Equal(hashes[0], hashes[1]) {
		t.Error("two people with one password have one hash")
	}
}

func TestWhatIsNotKeptDidNotHappen(t *testing.T) {
	kept := newShelf()
	a := newSignUpAPI(t, kept)
	a.create(ana, anaPassword)
	a.send(ana)
	kept.broken = errors.New("no table")
	expect(t, "create", a.create("eva@libox.test", anaPassword), http.StatusInternalServerError, "unexpected_failure")
	expect(t, "confirm", a.confirm(ana, code), http.StatusInternalServerError, "unexpected_failure")
	expect(t, "send", a.send(ana), http.StatusInternalServerError, "unexpected_failure")
	for id := range kept.kept {
		expect(t, "delete", a.do("DELETE", "/admin/users/"+id, serviceKey, nil), http.StatusInternalServerError, "unexpected_failure")
	}
	kept.broken = nil
	expect(t, "ana is still to be confirmed", a.enter(ana, anaPassword), http.StatusBadRequest, "email_not_confirmed")
	expect(t, "eva can be created", a.create("eva@libox.test", anaPassword), http.StatusOK, "")
}

func TestAStoreThatCannotBeReadStopsTheStart(t *testing.T) {
	if _, err := New(Options{Password: password, Code: code, Issuer: issuer, Store: &shelf{broken: errors.New("no table")}}); err == nil {
		t.Error("the provider started without its accounts")
	}
}

func TestOnlyASignUpIsConfirmedAndResent(t *testing.T) {
	a := newSignUpAPI(t, newShelf())
	a.create(ana, anaPassword)
	for _, kind := range []string{"", "recovery", "sms"} {
		expect(t, "resend "+kind, a.do("POST", "/resend", "", map[string]string{"type": kind, "email": ana}), http.StatusBadRequest, "validation_failed")
		expect(t, "verify "+kind, a.do("POST", "/verify", "", map[string]string{"type": kind, "email": ana, "token": code}), http.StatusBadRequest, "validation_failed")
	}
	expect(t, "no password", a.create("eva@libox.test", ""), http.StatusBadRequest, "validation_failed")
	expect(t, "no email", a.create("", anaPassword), http.StatusBadRequest, "validation_failed")
}
