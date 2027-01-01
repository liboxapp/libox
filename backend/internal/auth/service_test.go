package auth

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/liboxapp/libox/backend/internal/localauth"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	staffSubject = "a1000000-0000-4000-8000-000000000003"
	testPassword = "test-password"
	testCode     = "123456"
	testTrace    = "e1000000-0000-4000-8000-000000000001"
)

// memory is the sessions table without its rules: each test says what the database answers.
type memory struct {
	calls  []string
	closed map[string]string
	staff  map[string]string // subrole by subject
	refuse error
	during func() // what else happens while the database works
	// refuseToClose is the reason to close that the database cannot take.
	refuseToClose string
	hangs         string // the reason to close that never gets an answer
	hiccups       int    // closes that fail before the database is well again
}

func (m *memory) Open(_ context.Context, trace string, token Token) error {
	m.calls = append(m.calls, "open "+token.Subject+" "+token.AAL)
	if m.during != nil {
		m.during()
	}
	return m.refuse
}

func (m *memory) Check(_ context.Context, trace string, token Token, passive bool) (Session, error) {
	call := "check " + token.AAL
	if passive {
		call += " passive"
	}
	m.calls = append(m.calls, call)
	if m.refuse != nil {
		return Session{}, m.refuse
	}
	if m.closed[token.SessionID] != "" {
		return Session{}, &store.Error{Code: CodeExpired}
	}
	subrole := m.staff[token.Subject]
	return Session{Actor: store.Actor{ID: token.Subject, Subrole: subrole}, NeedsCode: subrole != "" && token.AAL != AAL2}, nil
}

func (m *memory) Close(ctx context.Context, trace string, token Token, reason string) error {
	m.calls = append(m.calls, "close "+reason)
	if m.during != nil {
		m.during()
	}
	if m.hangs == reason {
		<-ctx.Done()
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if m.hiccups > 0 {
		m.hiccups--
		return errors.New("connection reset by peer")
	}
	if m.refuseToClose == reason {
		return errors.New("no partition of relation risk_events")
	}
	m.closed[token.SessionID] = reason
	return nil
}

type world struct {
	t        *testing.T
	service  *Service
	sessions *memory
	clock    *testClock
	log      *bytes.Buffer
	// interrupt answers in place of the provider while it is not zero.
	interrupt atomic.Int32
	signedOut atomic.Int32 // times that the provider ended a session
	provider  *httptest.Server
}

func newWorld(t *testing.T) *world {
	t.Helper()
	w := &world{t: t, clock: &testClock{testNow}, log: &bytes.Buffer{}}
	now := func() time.Time { return w.clock.now }
	inner, err := localauth.New(localauth.Options{
		Accounts: []localauth.Account{
			{ID: testSubject, Email: "rosa@libox.test"},
			{ID: staffSubject, Email: "carmen@libox.test", SecondFactor: true},
		},
		Password: testPassword, Code: testCode, Issuer: testIssuer, Now: now,
	})
	if err != nil {
		t.Fatal(err)
	}
	w.provider = httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		if status := w.interrupt.Load(); status != 0 {
			rw.WriteHeader(int(status))
			return
		}
		if strings.HasSuffix(r.URL.Path, "/logout") {
			w.signedOut.Add(1)
		}
		inner.ServeHTTP(rw, r)
	}))
	t.Cleanup(w.provider.Close)
	w.sessions = &memory{closed: map[string]string{}, staff: map[string]string{staffSubject: "ADMIN_COMPLIANCE"}}
	w.service = New(w.provider.URL+"/auth/v1", testIssuer, w.provider.Client(), w.sessions, slog.New(slog.NewJSONHandler(w.log, nil)))
	w.service.verifier.Now, w.service.verifier.Keys.now = now, now
	return w
}

func (w *world) signIn(email string) Grant {
	w.t.Helper()
	grant, err := w.service.SignIn(context.Background(), testTrace, email, testPassword)
	if err != nil {
		w.t.Fatalf("SignIn(%s): %v", email, err)
	}
	w.sessions.calls = nil
	return grant
}

func wantCode(t *testing.T, what string, err error, code string) {
	t.Helper()
	if !store.HasCode(err, code) {
		t.Errorf("%s: %v, want %s", what, err, code)
	}
}

func (w *world) wantCalls(what string, calls ...string) {
	w.t.Helper()
	if !reflect.DeepEqual(w.sessions.calls, calls) {
		w.t.Errorf("%s: the database got %q, want %q", what, w.sessions.calls, calls)
	}
}

func TestSignInOpensASession(t *testing.T) {
	w := newWorld(t)
	grant, err := w.service.SignIn(context.Background(), testTrace, "  Rosa@Libox.Test ", testPassword)
	if err != nil {
		t.Fatal(err)
	}
	if grant.AccessToken == "" || grant.RefreshToken == "" || grant.Token.Subject != testSubject || grant.Token.AAL != AAL1 {
		t.Errorf("grant = %+v", grant)
	}
	w.wantCalls("sign in", "open "+testSubject+" aal1")
}

func TestSignInDoesNotTellWhichPartIsWrong(t *testing.T) {
	w := newWorld(t)
	_, wrong := w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", "other")
	_, unknown := w.service.SignIn(context.Background(), testTrace, "nobody@libox.test", testPassword)
	wantCode(t, "wrong password", wrong, CodeInvalidCredentials)
	wantCode(t, "unknown email", unknown, CodeInvalidCredentials)
	w.wantCalls("refused sign-ins")
}

// The password is right and the account cannot come in. Saying so would tell that the account exists.
func TestAnAccountThatTheDatabaseRefusesGetsTheSameAnswer(t *testing.T) {
	w := newWorld(t)
	w.sessions.refuse = &store.Error{Code: "ERR_APP_SESSION_TRANSITION"}
	grant, err := w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", testPassword)
	wantCode(t, "refused account", err, CodeInvalidCredentials)
	if grant != (Grant{}) {
		t.Errorf("a refused account got %+v", grant)
	}
	if !strings.Contains(w.log.String(), "ERR_APP_SESSION_TRANSITION") {
		t.Errorf("the reason is not in the log: %s", w.log)
	}
	if w.signedOut.Load() != 1 {
		t.Error("the provider keeps a session of an account that was refused")
	}
}

func TestARefusedAccountIsSignedOutThoughTheVisitorLeft(t *testing.T) {
	w := newWorld(t)
	ctx, leave := context.WithCancel(context.Background())
	w.sessions.refuse, w.sessions.during = &store.Error{Code: "ERR_APP_SESSION_TRANSITION"}, leave
	w.service.SignIn(ctx, testTrace, "rosa@libox.test", testPassword)
	if w.signedOut.Load() != 1 {
		t.Error("the provider keeps the session")
	}
}

func TestADatabaseThatFailsIsNotAWrongPassword(t *testing.T) {
	w := newWorld(t)
	w.sessions.refuse = errors.New("connection refused")
	_, err := w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", testPassword)
	if err == nil || store.HasCode(err, CodeInvalidCredentials) {
		t.Errorf("SignIn = %v", err)
	}
}

func TestAProviderInTrouble(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	for status, code := range map[int32]string{
		http.StatusTooManyRequests: CodeRateLimited, http.StatusBadGateway: CodeUnavailable, http.StatusInternalServerError: CodeUnavailable,
	} {
		w.interrupt.Store(status)
		_, err := w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", testPassword)
		wantCode(t, "SignIn", err, code)
		_, err = w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, "")
		wantCode(t, "Refresh", err, code)
	}
	w.wantCalls("a provider in trouble closes nothing")
	w.provider.Close()
	_, err := w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", testPassword)
	wantCode(t, "without provider", err, CodeUnavailable)
}

func TestOnlyWhatEndsASessionSaysThatItIsOver(t *testing.T) {
	for _, test := range []struct {
		status     int
		code, want string
	}{
		{400, "refresh_token_not_found", CodeExpired},
		{403, "session_not_found", CodeExpired},
		{403, "session_expired", CodeExpired},
		{403, "user_not_found", CodeExpired},
		{401, "bad_jwt", CodeExpired},
		{401, "no_authorization", CodeExpired},
		{400, "refresh_token_already_used", CodeReuse},
		{400, "user_banned", CodeInvalidCredentials},
		{409, "conflict", CodeUnavailable}, // two renewals at once
		{401, "", CodeUnavailable},         // what stands before the provider, and not the provider
		{422, "something_new", CodeUnavailable},
		{503, "session_not_found", CodeUnavailable}, // in trouble, whatever it says
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(test.status)
			fmt.Fprintf(w, `{"error_code": %q}`, test.code)
		}))
		_, err := (&provider{url: server.URL, client: server.Client()}).refresh(context.Background(), "token")
		wantCode(t, fmt.Sprintf("%d %q", test.status, test.code), err, test.want)
		server.Close()
	}
}

func TestASessionThatIsOverNeedsNoSignOut(t *testing.T) {
	for code, isOver := range map[string]bool{"session_not_found": true, "session_expired": true, "bad_jwt": false, "": false} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusForbidden)
			fmt.Fprintf(w, `{"error_code": %q}`, code)
		}))
		err := (&provider{url: server.URL, client: server.Client()}).signOut(context.Background(), "token")
		if (err == nil) != isOver {
			t.Errorf("%q: %v", code, err)
		}
		server.Close()
	}
}

func TestAuthenticate(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	actor, err := w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	if err != nil || actor != (store.Actor{ID: testSubject}) {
		t.Fatalf("Authenticate = %+v, %v", actor, err)
	}
	w.wantCalls("a request", "check aal1")

	for name, token := range map[string]string{"none": "", "refresh token": grant.RefreshToken, "garbage": "a.b.c"} {
		_, err := w.service.Authenticate(context.Background(), testTrace, token)
		wantCode(t, name, err, CodeExpired)
	}
	w.clock.now = testNow.Add(15 * time.Minute)
	_, err = w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	wantCode(t, "expired", err, CodeExpired)
}

// The database may close a session that the provider keeps: idle, or of an account that was suspended.
func TestASessionThatIsOverEndsAtTheProvider(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	w.sessions.refuse = errors.New("connection refused")
	w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	if w.signedOut.Load() != 0 {
		t.Error("a database in trouble ended a session")
	}
	w.sessions.refuse = nil
	w.sessions.closed[grant.Token.SessionID] = "IDLE_TIMEOUT"
	_, err := w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	wantCode(t, "closed session", err, CodeExpired)
	if w.signedOut.Load() != 1 {
		t.Error("the provider keeps the session")
	}
	w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	if strings.Contains(w.log.String(), "WARN") {
		t.Errorf("ending it twice is no trouble: %s", w.log)
	}
}

func TestStaffNeedTheCode(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("carmen@libox.test")
	_, err := w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	wantCode(t, "with the password only", err, CodeCodeRequired)

	factors, err := w.service.Factors(context.Background(), testTrace, grant.AccessToken)
	if err != nil || len(factors) != 1 || factors[0].Kind != "TOTP" || factors[0].Status != "VERIFIED" || factors[0].CreatedAt == "" {
		t.Fatalf("Factors = %+v, %v", factors, err)
	}
	_, err = w.service.VerifyCode(context.Background(), testTrace, grant.AccessToken, factors[0].ID, "000000")
	wantCode(t, "wrong code", err, CodeInvalidCredentials)
	_, err = w.service.VerifyCode(context.Background(), testTrace, grant.AccessToken, "f1000000-0000-4000-8000-000000000001", testCode)
	wantCode(t, "unknown factor", err, store.CodeNotFound)

	raised, err := w.service.VerifyCode(context.Background(), testTrace, grant.AccessToken, factors[0].ID, testCode)
	if err != nil || raised.Token.AAL != AAL2 || raised.Token.SessionID != grant.Token.SessionID {
		t.Fatalf("VerifyCode = %+v, %v", raised, err)
	}
	actor, err := w.service.Authenticate(context.Background(), testTrace, raised.AccessToken)
	if err != nil || actor != (store.Actor{ID: staffSubject, Subrole: "ADMIN_COMPLIANCE"}) {
		t.Errorf("Authenticate = %+v, %v", actor, err)
	}
}

func TestTheCodeTellsTheDatabase(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("carmen@libox.test")
	factors, _ := w.service.Factors(context.Background(), testTrace, grant.AccessToken)
	w.sessions.calls = nil
	if _, err := w.service.VerifyCode(context.Background(), testTrace, grant.AccessToken, factors[0].ID, testCode); err != nil {
		t.Fatal(err)
	}
	w.wantCalls("the code", "check aal1", "check aal2")
}

func TestRefreshIsNotActivity(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	w.clock.now = testNow.Add(20 * time.Minute)
	renewed, err := w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, "")
	if err != nil || renewed.Token.SessionID != grant.Token.SessionID || renewed.RefreshToken == grant.RefreshToken {
		t.Fatalf("Refresh = %+v, %v", renewed, err)
	}
	w.wantCalls("a renewal", "check aal1 passive")
}

func TestStaffRenewBeforeTheCode(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("carmen@libox.test")
	if _, err := w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, ""); err != nil {
		t.Errorf("Refresh = %v", err)
	}
}

func TestAClosedSessionIsNotRenewed(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	w.sessions.closed[grant.Token.SessionID] = "IDLE_TIMEOUT"
	renewed, err := w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, "")
	wantCode(t, "closed session", err, CodeExpired)
	if renewed != (Grant{}) {
		t.Errorf("a closed session got %+v", renewed)
	}
	// And the provider ended its own, so that the renewed token is good for nothing.
	delete(w.sessions.closed, grant.Token.SessionID)
	_, err = w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, "")
	wantCode(t, "afterwards", err, CodeExpired)
}

func TestAReuseClosesTheSession(t *testing.T) {
	w := newWorld(t)
	first := w.signIn("rosa@libox.test")
	second, _ := w.service.Refresh(context.Background(), testTrace, first.RefreshToken, "")
	third, _ := w.service.Refresh(context.Background(), testTrace, second.RefreshToken, "")
	w.clock.now = testNow.Add(20 * time.Minute) // the access token is long gone, and still names the session
	w.sessions.calls = nil
	_, err := w.service.Refresh(context.Background(), testTrace, first.RefreshToken, first.AccessToken)
	wantCode(t, "reuse", err, CodeReuse)
	w.wantCalls("reuse", "close TOKEN_REUSE")
	if w.sessions.closed[first.Token.SessionID] != "TOKEN_REUSE" {
		t.Errorf("closed: %v", w.sessions.closed)
	}
	_, err = w.service.Refresh(context.Background(), testTrace, third.RefreshToken, "")
	wantCode(t, "the last good token", err, CodeExpired)
}

// used is a pair of tokens that was renewed twice since: presenting it again is a reuse.
func (w *world) used() Grant {
	w.t.Helper()
	first := w.signIn("rosa@libox.test")
	second, _ := w.service.Refresh(context.Background(), testTrace, first.RefreshToken, "")
	w.service.Refresh(context.Background(), testTrace, second.RefreshToken, "")
	w.clock.now = w.clock.now.Add(20 * time.Minute)
	w.sessions.calls = nil
	return first
}

func TestAReuseThatCannotBeRecordedClosesTheSessionAnyway(t *testing.T) {
	w := newWorld(t)
	w.sessions.refuseToClose = reasonReuse
	grant := w.used()
	_, err := w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, grant.AccessToken)
	wantCode(t, "reuse", err, CodeReuse)
	w.wantCalls("reuse", "close TOKEN_REUSE", "close TOKEN_REUSE", "close LOGOUT")
	if w.sessions.closed[grant.Token.SessionID] != reasonLogout {
		t.Errorf("closed: %v", w.sessions.closed)
	}
	// Nothing else tells that there was a reuse.
	if log := w.log.String(); !strings.Contains(log, `"level":"ERROR"`) || !strings.Contains(log, grant.Token.SessionID) || !strings.Contains(log, "risk_events") {
		t.Errorf("the log does not tell it: %s", log)
	}
}

func TestAFailureThatPassesDoesNotLoseTheRecordOfAReuse(t *testing.T) {
	w := newWorld(t)
	w.sessions.hiccups = 1
	grant := w.used()
	w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, grant.AccessToken)
	if got := w.sessions.closed[grant.Token.SessionID]; got != reasonReuse {
		t.Errorf("closed for %q, want %s", got, reasonReuse)
	}
}

func TestASlowDatabaseClosesAReusedSessionAnyway(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		slow := &memory{closed: map[string]string{}, hangs: reasonReuse}
		s := &Service{sessions: slow, logger: slog.New(slog.DiscardHandler)}
		s.closeReused(t.Context(), testTrace, Token{Subject: testSubject, SessionID: testTrace})
		if got := slow.closed[testTrace]; got != reasonLogout {
			t.Errorf("closed for %q, want %s", got, reasonLogout)
		}
	})
}

func TestAReuseClosesTheSessionThoughTheVisitorLeft(t *testing.T) {
	w := newWorld(t)
	grant := w.used()
	ctx, leave := context.WithCancel(context.Background())
	w.sessions.during = leave
	w.service.Refresh(ctx, testTrace, grant.RefreshToken, grant.AccessToken)
	if w.sessions.closed[grant.Token.SessionID] != reasonReuse {
		t.Errorf("closed: %v", w.sessions.closed)
	}
}

func TestAReuseWithAForgedTokenClosesNothing(t *testing.T) {
	w := newWorld(t)
	victim, thief := w.signIn("carmen@libox.test"), w.signIn("rosa@libox.test")
	second, _ := w.service.Refresh(context.Background(), testTrace, thief.RefreshToken, "")
	w.service.Refresh(context.Background(), testTrace, second.RefreshToken, "")
	w.clock.now = testNow.Add(20 * time.Minute)
	w.sessions.calls = nil
	parts := strings.Split(victim.AccessToken, ".")
	_, err := w.service.Refresh(context.Background(), testTrace, thief.RefreshToken, parts[0]+"."+parts[1]+"."+b64(make([]byte, 64)))
	wantCode(t, "reuse", err, CodeReuse)
	w.wantCalls("a forged token")
}

func TestSignOut(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	if err := w.service.SignOut(context.Background(), testTrace, grant.AccessToken); err != nil {
		t.Fatal(err)
	}
	w.wantCalls("sign out", "close LOGOUT")
	if w.signedOut.Load() != 1 {
		t.Error("the provider keeps the session")
	}
	_, err := w.service.Authenticate(context.Background(), testTrace, grant.AccessToken)
	wantCode(t, "a good token of a closed session", err, CodeExpired)
	_, err = w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, "")
	wantCode(t, "renewal afterwards", err, CodeExpired)
}

func TestSignOutWithAnOldToken(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	w.clock.now = testNow.Add(time.Hour)
	if err := w.service.SignOut(context.Background(), testTrace, grant.AccessToken); err != nil {
		t.Fatal(err)
	}
	w.wantCalls("sign out", "close LOGOUT")
	// The provider takes no old token, so its own session goes on.
	if !strings.Contains(w.log.String(), "WARN") {
		t.Errorf("nothing tells that the provider keeps the session: %s", w.log)
	}
	wantCode(t, "without a token", w.service.SignOut(context.Background(), testTrace, ""), CodeExpired)
}

func TestSignOutWithoutTheProvider(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	w.interrupt.Store(http.StatusBadGateway)
	if err := w.service.SignOut(context.Background(), testTrace, grant.AccessToken); err != nil {
		t.Errorf("SignOut = %v", err)
	}
	w.wantCalls("sign out", "close LOGOUT")
}

func TestNoSecretReachesTheLog(t *testing.T) {
	w := newWorld(t)
	grant := w.signIn("rosa@libox.test")
	w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", "a-wrong-password")
	w.interrupt.Store(http.StatusBadGateway)
	w.service.SignIn(context.Background(), testTrace, "rosa@libox.test", testPassword)
	w.service.Refresh(context.Background(), testTrace, grant.RefreshToken, grant.AccessToken)
	w.service.SignOut(context.Background(), testTrace, grant.AccessToken)
	for _, secret := range []string{testPassword, "a-wrong-password", grant.AccessToken, grant.RefreshToken, "rosa@libox.test"} {
		if strings.Contains(w.log.String(), secret) {
			t.Errorf("the log has %q", secret)
		}
	}
}

// The first visitor leaves before the keys arrive. The next one must not pay for it.
func TestAVisitorWhoLeavesDoesNotSpoilTheKeys(t *testing.T) {
	signer := newSigner(t, "one")
	verifier, _ := newVerifier(newKeyServer(t, signer))
	gone, leave := context.WithCancel(context.Background())
	leave()
	verifier.Verify(gone, signer.token(nil, nil))
	if _, err := verifier.Verify(context.Background(), signer.token(nil, nil)); err != nil {
		t.Error(err)
	}
}
