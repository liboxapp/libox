package localauth

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const (
	ownerID  = "a1000000-0000-4000-8000-000000000001"
	staffID  = "a1000000-0000-4000-8000-000000000003"
	issuer   = "https://auth.libox.test"
	password = "test-password"
	code     = "123456"
)

// clock is the time of the provider, moved by hand.
type clock struct{ now time.Time }

func (c *clock) Now() time.Time          { return c.now }
func (c *clock) advance(d time.Duration) { c.now = c.now.Add(d) }

type api struct {
	t       *testing.T
	handler http.Handler
	clock   *clock
}

func newAPI(t *testing.T) *api {
	t.Helper()
	time := &clock{now: time.Date(2026, 12, 30, 15, 0, 0, 0, time.UTC)}
	handler, err := New(Options{
		Accounts: []Account{
			{ID: ownerID, Email: "rosa@libox.test"},
			{ID: staffID, Email: "carmen@libox.test", SecondFactor: true},
		},
		Password: password, Code: code, Issuer: issuer, Now: time.Now,
	})
	if err != nil {
		t.Fatal(err)
	}
	return &api{t: t, clock: time, handler: handler}
}

type answer struct {
	Status       int    `json:"-"`
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	ErrorCode    string `json:"error_code"`
	ID           string `json:"id"`
	ConfirmedAt  string `json:"email_confirmed_at"`
	Factors      []struct {
		ID     string `json:"id"`
		Type   string `json:"factor_type"`
		Status string `json:"status"`
	} `json:"factors"`
}

func (a *api) do(method, path, bearer string, body map[string]string) answer {
	a.t.Helper()
	content, _ := json.Marshal(body)
	request := httptest.NewRequest(method, "/auth/v1"+path, strings.NewReader(string(content)))
	request.Host = "127.0.0.1:8090"
	if bearer != "" {
		request.Header.Set("Authorization", "Bearer "+bearer)
	}
	response := httptest.NewRecorder()
	a.handler.ServeHTTP(response, request)
	got := answer{Status: response.Code}
	if response.Body.Len() > 0 {
		if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil {
			a.t.Fatalf("%s %s: unreadable answer %q", method, path, response.Body.String())
		}
	}
	return got
}

func (a *api) signIn(email string) answer {
	a.t.Helper()
	got := a.do("POST", "/token?grant_type=password", "", map[string]string{"email": email, "password": password})
	if got.Status != http.StatusOK {
		a.t.Fatalf("sign in as %s: %+v", email, got)
	}
	return got
}

func (a *api) refresh(token string) answer {
	a.t.Helper()
	return a.do("POST", "/token?grant_type=refresh_token", "", map[string]string{"refresh_token": token})
}

type claims struct {
	Issuer    string `json:"iss"`
	Audience  string `json:"aud"`
	Subject   string `json:"sub"`
	SessionID string `json:"session_id"`
	AAL       string `json:"aal"`
	ExpiresAt int64  `json:"exp"`
}

func claimsOf(t *testing.T, token string) claims {
	t.Helper()
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Fatalf("not a token: %q", token)
	}
	content, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		t.Fatal(err)
	}
	var got claims
	if err := json.Unmarshal(content, &got); err != nil {
		t.Fatal(err)
	}
	return got
}

func TestSigningInGivesATokenOfFifteenMinutes(t *testing.T) {
	a := newAPI(t)
	got := a.signIn("rosa@libox.test")
	if got.TokenType != "bearer" || got.ExpiresIn != 900 || got.RefreshToken == "" {
		t.Errorf("unexpected grant: %+v", got)
	}
	token := claimsOf(t, got.AccessToken)
	if token.SessionID == "" {
		t.Error("the token names no session")
	}
	want := claims{issuer, "authenticated", ownerID, token.SessionID, "aal1", a.clock.now.Add(15 * time.Minute).Unix()}
	if token != want {
		t.Errorf("claims = %+v, want %+v", token, want)
	}
	if again := claimsOf(t, a.signIn("rosa@libox.test").AccessToken); again.SessionID == token.SessionID {
		t.Error("two sign-ins share a session")
	}
}

func TestAWrongPasswordAndAnUnknownEmailAreTheSameAnswer(t *testing.T) {
	a := newAPI(t)
	wrong := a.do("POST", "/token?grant_type=password", "", map[string]string{"email": "rosa@libox.test", "password": "other"})
	unknown := a.do("POST", "/token?grant_type=password", "", map[string]string{"email": "nobody@libox.test", "password": password})
	for name, got := range map[string]answer{"wrong password": wrong, "unknown email": unknown} {
		if got.Status != http.StatusBadRequest || got.ErrorCode != "invalid_credentials" || got.AccessToken != "" {
			t.Errorf("%s: %+v", name, got)
		}
	}
}

func TestRenewingKeepsTheSession(t *testing.T) {
	a := newAPI(t)
	first := a.signIn("rosa@libox.test")
	a.clock.advance(14 * time.Minute)
	second := a.refresh(first.RefreshToken)
	if second.Status != http.StatusOK || second.RefreshToken == first.RefreshToken || second.RefreshToken == "" {
		t.Fatalf("renewal: %+v", second)
	}
	before, after := claimsOf(t, first.AccessToken), claimsOf(t, second.AccessToken)
	if after.SessionID != before.SessionID || after.ExpiresAt != a.clock.now.Add(15*time.Minute).Unix() {
		t.Errorf("claims = %+v, before %+v", after, before)
	}
}

// Two tabs renew at once, or an answer is lost on its way.
func TestTheTokenBeforeTheCurrentOneGivesTheCurrentOne(t *testing.T) {
	a := newAPI(t)
	first := a.signIn("rosa@libox.test")
	second := a.refresh(first.RefreshToken)
	a.clock.advance(time.Hour)
	again := a.refresh(first.RefreshToken)
	if again.Status != http.StatusOK || again.RefreshToken != second.RefreshToken {
		t.Errorf("the previous token gave %+v, want the token %s", again, second.RefreshToken)
	}
}

func TestAnOldTokenEndsTheSession(t *testing.T) {
	a := newAPI(t)
	first := a.signIn("rosa@libox.test")
	second := a.refresh(first.RefreshToken)
	a.clock.advance(time.Second)
	third := a.refresh(second.RefreshToken)
	if got := a.refresh(first.RefreshToken); got.Status != http.StatusOK || got.RefreshToken != third.RefreshToken {
		t.Fatalf("within ten seconds: %+v", got)
	}
	a.clock.advance(11 * time.Second)
	if got := a.refresh(first.RefreshToken); got.Status != http.StatusBadRequest || got.ErrorCode != "refresh_token_already_used" {
		t.Errorf("an old token: %+v", got)
	}
	if got := a.refresh(third.RefreshToken); got.Status != http.StatusBadRequest || got.ErrorCode != "refresh_token_not_found" {
		t.Errorf("the session went on after a reuse: %+v", got)
	}
}

func TestTheCodeRaisesTheSameSession(t *testing.T) {
	a := newAPI(t)
	grant := a.signIn("carmen@libox.test")
	user := a.do("GET", "/user", grant.AccessToken, nil)
	if user.ID != staffID || len(user.Factors) != 1 || user.Factors[0].Type != "totp" || user.Factors[0].Status != "verified" {
		t.Fatalf("user: %+v", user)
	}
	factor := "/factors/" + user.Factors[0].ID
	challenge := a.do("POST", factor+"/challenge", grant.AccessToken, map[string]string{})
	if challenge.Status != http.StatusOK || challenge.ID == "" {
		t.Fatalf("challenge: %+v", challenge)
	}
	wrong := a.do("POST", factor+"/verify", grant.AccessToken, map[string]string{"challenge_id": challenge.ID, "code": "000000"})
	if wrong.Status != http.StatusUnprocessableEntity || wrong.ErrorCode != "mfa_verification_failed" {
		t.Errorf("wrong code: %+v", wrong)
	}
	right := a.do("POST", factor+"/verify", grant.AccessToken, map[string]string{"challenge_id": challenge.ID, "code": code})
	if right.Status != http.StatusOK {
		t.Fatalf("right code: %+v", right)
	}
	before, after := claimsOf(t, grant.AccessToken), claimsOf(t, right.AccessToken)
	if after.AAL != "aal2" || after.SessionID != before.SessionID {
		t.Errorf("claims = %+v, before %+v", after, before)
	}
	if renewed := claimsOf(t, a.refresh(right.RefreshToken).AccessToken); renewed.AAL != "aal2" {
		t.Errorf("a renewal lost the second factor: %+v", renewed)
	}
}

func TestAnOwnerHasNoSecondFactor(t *testing.T) {
	a := newAPI(t)
	if user := a.do("GET", "/user", a.signIn("rosa@libox.test").AccessToken, nil); user.ID != ownerID || len(user.Factors) != 0 {
		t.Errorf("user: %+v", user)
	}
}

func TestSomebodyElsesFactorIsNotFound(t *testing.T) {
	a := newAPI(t)
	staff := a.do("GET", "/user", a.signIn("carmen@libox.test").AccessToken, nil)
	got := a.do("POST", "/factors/"+staff.Factors[0].ID+"/challenge", a.signIn("rosa@libox.test").AccessToken, map[string]string{})
	if got.Status != http.StatusNotFound || got.ErrorCode != "mfa_factor_not_found" {
		t.Errorf("somebody else's factor: %+v", got)
	}
}

func TestSigningOutEndsOnlyThatSession(t *testing.T) {
	a := newAPI(t)
	leaving, staying := a.signIn("rosa@libox.test"), a.signIn("rosa@libox.test")
	if got := a.do("POST", "/logout?scope=local", leaving.AccessToken, nil); got.Status != http.StatusNoContent {
		t.Fatalf("sign out: %+v", got)
	}
	if got := a.refresh(leaving.RefreshToken); got.ErrorCode != "refresh_token_not_found" {
		t.Errorf("renewal after signing out: %+v", got)
	}
	if got := a.do("GET", "/user", leaving.AccessToken, nil); got.Status != http.StatusForbidden || got.ErrorCode != "session_not_found" {
		t.Errorf("use after signing out: %+v", got)
	}
	if got := a.refresh(staying.RefreshToken); got.Status != http.StatusOK {
		t.Errorf("the other session: %+v", got)
	}
}

func TestATokenOfAnotherProviderIsRefused(t *testing.T) {
	a, other := newAPI(t), newAPI(t)
	foreign := other.signIn("rosa@libox.test").AccessToken
	for name, token := range map[string]string{"foreign": foreign, "none": "", "garbage": "a.b.c"} {
		if got := a.do("GET", "/user", token, nil); got.Status != http.StatusUnauthorized {
			t.Errorf("%s: %+v", name, got)
		}
	}
}

func TestOnlyLocalhostIsAnswered(t *testing.T) {
	a := newAPI(t)
	request := httptest.NewRequest("GET", "/auth/v1/.well-known/jwks.json", nil)
	request.Host = "evil.example:8090"
	response := httptest.NewRecorder()
	a.handler.ServeHTTP(response, request)
	if response.Code != http.StatusMisdirectedRequest {
		t.Errorf("status = %d", response.Code)
	}
}

func TestThePublicKeyIsPublished(t *testing.T) {
	a := newAPI(t)
	request := httptest.NewRequest("GET", "/auth/v1/.well-known/jwks.json", nil)
	request.Host = "127.0.0.1:8090"
	response := httptest.NewRecorder()
	a.handler.ServeHTTP(response, request)
	var got struct {
		Keys []map[string]any `json:"keys"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil || len(got.Keys) != 1 {
		t.Fatalf("keys: %s", response.Body.String())
	}
	key := got.Keys[0]
	if key["kty"] != "EC" || key["crv"] != "P-256" || key["alg"] != "ES256" || key["use"] != "sig" || key["kid"] == "" {
		t.Errorf("key: %v", key)
	}
	if _, private := key["d"]; private {
		t.Error("the private key is published")
	}
}
