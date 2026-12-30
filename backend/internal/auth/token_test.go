package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const (
	testIssuer  = "https://auth.libox.test"
	testSubject = "a1000000-0000-4000-8000-000000000001"
	testSession = "b1000000-0000-4000-8000-000000000001"
)

var testNow = time.Date(2026, 12, 30, 15, 0, 0, 0, time.UTC)

// signer issues tokens as the provider would, and as somebody who forges them would.
type signer struct {
	t   *testing.T
	key *ecdsa.PrivateKey
	id  string
}

func newSigner(t *testing.T, id string) *signer {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return &signer{t, key, id}
}

func b64(content []byte) string { return base64.RawURLEncoding.EncodeToString(content) }

func (s *signer) coordinates() (x, y []byte) {
	point, err := s.key.PublicKey.Bytes()
	if err != nil {
		s.t.Fatal(err)
	}
	return point[1:33], point[33:]
}

func (s *signer) jwk() map[string]string {
	x, y := s.coordinates()
	return map[string]string{"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": s.id, "x": b64(x), "y": b64(y)}
}

// token signs the good claims with the changes of the case. A nil value takes the claim away.
func (s *signer) token(header, changes map[string]any) string {
	s.t.Helper()
	fullHeader := map[string]any{"alg": "ES256", "typ": "JWT", "kid": s.id}
	maps.Copy(fullHeader, header)
	claims := map[string]any{
		"iss": testIssuer, "aud": "authenticated", "sub": testSubject, "session_id": testSession, "aal": "aal1",
		"role": "service_role", "iat": testNow.Unix(), "exp": testNow.Add(15 * time.Minute).Unix(),
	}
	maps.Copy(claims, changes)
	maps.DeleteFunc(claims, func(_ string, value any) bool { return value == nil })
	head, _ := json.Marshal(fullHeader)
	payload, _ := json.Marshal(claims)
	signed := b64(head) + "." + b64(payload)
	return signed + "." + s.signature(signed)
}

func (s *signer) signature(signed string) string {
	digest := sha256.Sum256([]byte(signed))
	r, ss, err := ecdsa.Sign(rand.Reader, s.key, digest[:])
	if err != nil {
		s.t.Fatal(err)
	}
	raw := make([]byte, 64)
	r.FillBytes(raw[:32])
	ss.FillBytes(raw[32:])
	return b64(raw)
}

// keyServer publishes keys and counts how many times it is asked.
type keyServer struct {
	*httptest.Server
	asked atomic.Int32
	keys  atomic.Pointer[[]map[string]string]
	down  atomic.Bool
}

func newKeyServer(t *testing.T, signers ...*signer) *keyServer {
	t.Helper()
	server := &keyServer{}
	server.publish(signers...)
	server.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		server.asked.Add(1)
		if server.down.Load() {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"keys": *server.keys.Load()})
	}))
	t.Cleanup(server.Close)
	return server
}

func (s *keyServer) publish(signers ...*signer) {
	keys := []map[string]string{}
	for _, signer := range signers {
		keys = append(keys, signer.jwk())
	}
	s.keys.Store(&keys)
}

type testClock struct{ now time.Time }

func newVerifier(server *keyServer) (*Verifier, *testClock) {
	clock := &testClock{testNow}
	now := func() time.Time { return clock.now }
	keys := NewKeys(server.URL, server.Client())
	keys.now = now
	return &Verifier{Issuer: testIssuer, Keys: keys, Now: now}, clock
}

func TestVerifyReadsAGoodToken(t *testing.T) {
	signer := newSigner(t, "one")
	verifier, _ := newVerifier(newKeyServer(t, signer))
	got, err := verifier.Verify(context.Background(), signer.token(nil, nil))
	want := Token{Subject: testSubject, SessionID: testSession, AAL: "aal1", ExpiresAt: testNow.Add(15 * time.Minute)}
	if err != nil || !got.ExpiresAt.Equal(want.ExpiresAt) {
		t.Fatalf("Verify = %+v, %v", got, err)
	}
	if got.ExpiresAt = want.ExpiresAt; got != want {
		t.Errorf("Verify = %+v, want %+v", got, want)
	}
}

func TestVerifyReadsAnAudienceInAList(t *testing.T) {
	signer := newSigner(t, "one")
	verifier, _ := newVerifier(newKeyServer(t, signer))
	if _, err := verifier.Verify(context.Background(), signer.token(nil, map[string]any{"aud": []string{"other", "authenticated"}})); err != nil {
		t.Error(err)
	}
}

func TestVerifyRefusesAForgedToken(t *testing.T) {
	signer, stranger := newSigner(t, "one"), newSigner(t, "one")
	verifier, _ := newVerifier(newKeyServer(t, signer))
	good := signer.token(nil, nil)
	parts := strings.Split(good, ".")
	other := strings.Split(signer.token(nil, map[string]any{"sub": "a1000000-0000-4000-8000-000000000003"}), ".")

	// The classic one: the public key, which everybody has, as the secret of a symmetric signature.
	x, y := signer.coordinates()
	symmetric := func(secret []byte) string {
		header, _ := json.Marshal(map[string]string{"alg": "HS256", "typ": "JWT", "kid": "one"})
		signed := b64(header) + "." + parts[1]
		mac := hmac.New(sha256.New, secret)
		mac.Write([]byte(signed))
		return signed + "." + b64(mac.Sum(nil))
	}
	noneHeader, _ := json.Marshal(map[string]string{"alg": "none", "kid": "one"})

	for name, token := range map[string]string{
		"empty":                 "",
		"not a token":           "hello",
		"two parts":             parts[0] + "." + parts[1],
		"four parts":            good + ".x",
		"payload of another":    parts[0] + "." + other[1] + "." + parts[2],
		"signature cut":         parts[0] + "." + parts[1] + "." + parts[2][:40],
		"no signature":          parts[0] + "." + parts[1] + ".",
		"all zeros":             parts[0] + "." + parts[1] + "." + b64(make([]byte, 64)),
		"key of a stranger":     stranger.token(nil, nil),
		"none":                  b64(noneHeader) + "." + parts[1] + ".",
		"none with a signature": b64(noneHeader) + "." + parts[1] + "." + parts[2],
		"none, but signed":      signer.token(map[string]any{"alg": "none"}, nil),
		"public key as secret":  symmetric(append(append([]byte{4}, x...), y...)),
		"other algorithm":       signer.token(map[string]any{"alg": "RS256"}, nil),
		"critical extension":    signer.token(map[string]any{"crit": []string{"exp"}}, nil),
		"no key id":             signer.token(map[string]any{"kid": ""}, nil),
	} {
		if got, err := verifier.Verify(context.Background(), token); !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s: %+v, %v", name, got, err)
		}
	}
}

func TestVerifyRefusesWhatTheTokenSays(t *testing.T) {
	signer := newSigner(t, "one")
	verifier, _ := newVerifier(newKeyServer(t, signer))
	for name, changes := range map[string]map[string]any{
		"expired":             {"exp": testNow.Unix()},
		"no expiry":           {"exp": nil},
		"expiry as text":      {"exp": fmt.Sprint(testNow.Add(time.Hour).Unix())},
		"not yet valid":       {"nbf": testNow.Add(time.Hour).Unix()},
		"other issuer":        {"iss": "https://other.supabase.co/auth/v1"},
		"no issuer":           {"iss": nil},
		"other audience":      {"aud": "anon"},
		"no audience":         {"aud": nil},
		"no subject":          {"sub": nil},
		"no session":          {"session_id": nil},
		"no assurance level":  {"aal": nil},
		"anonymous":           {"is_anonymous": true},
		"subject not an id":   {"sub": "rosa"},
		"session not an id":   {"session_id": "x"},
		"assurance made up":   {"aal": "aal9"},
		"audience of numbers": {"aud": 7},
	} {
		if got, err := verifier.Verify(context.Background(), signer.token(nil, changes)); !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s: %+v, %v", name, got, err)
		}
	}
}

func TestKeysAreAskedForOnceInTenMinutes(t *testing.T) {
	signer := newSigner(t, "one")
	server := newKeyServer(t, signer)
	verifier, clock := newVerifier(server)
	verify := func() {
		t.Helper()
		token := signer.token(nil, map[string]any{"exp": clock.now.Add(time.Hour).Unix()})
		if _, err := verifier.Verify(context.Background(), token); err != nil {
			t.Fatal(err)
		}
	}
	verify()
	verify()
	clock.now = testNow.Add(9 * time.Minute)
	verify()
	if asked := server.asked.Load(); asked != 1 {
		t.Errorf("asked %d times in nine minutes", asked)
	}
	clock.now = testNow.Add(11 * time.Minute)
	verify()
	if asked := server.asked.Load(); asked != 2 {
		t.Errorf("asked %d times in eleven minutes", asked)
	}
}

func TestANewKeyIsFetchedAndMadeUpOnesDoNotFloodTheProvider(t *testing.T) {
	first, second := newSigner(t, "one"), newSigner(t, "two")
	server := newKeyServer(t, first)
	verifier, clock := newVerifier(server)
	if _, err := verifier.Verify(context.Background(), first.token(nil, nil)); err != nil {
		t.Fatal(err)
	}
	server.publish(first, second)
	clock.now = testNow.Add(11 * time.Second)
	if _, err := verifier.Verify(context.Background(), second.token(nil, nil)); err != nil {
		t.Fatalf("a key published after the first: %v", err)
	}
	for i := range 20 {
		if _, err := verifier.Verify(context.Background(), first.token(map[string]any{"kid": fmt.Sprint("made-up-", i)}, nil)); !errors.Is(err, ErrInvalidToken) {
			t.Fatalf("a made-up key: %v", err)
		}
	}
	if asked := server.asked.Load(); asked != 2 {
		t.Errorf("twenty made-up keys made %d requests", asked)
	}
}

func TestARevokedKeyStopsWorking(t *testing.T) {
	first, second := newSigner(t, "one"), newSigner(t, "two")
	server := newKeyServer(t, first)
	verifier, clock := newVerifier(server)
	token := first.token(nil, nil)
	if _, err := verifier.Verify(context.Background(), token); err != nil {
		t.Fatal(err)
	}
	server.publish(second)
	clock.now = testNow.Add(11 * time.Minute)
	if _, err := verifier.Verify(context.Background(), token); !errors.Is(err, ErrInvalidToken) {
		t.Errorf("the token of a revoked key: %v", err)
	}
}

// Nobody is signed out because the provider had a bad moment.
func TestAProviderThatDoesNotAnswerIsNotABadToken(t *testing.T) {
	signer := newSigner(t, "one")
	server := newKeyServer(t, signer)
	server.down.Store(true)
	verifier, clock := newVerifier(server)
	token := signer.token(nil, nil)
	if _, err := verifier.Verify(context.Background(), token); !errors.Is(err, ErrUnavailable) || errors.Is(err, ErrInvalidToken) {
		t.Errorf("without keys: %v", err)
	}
	server.down.Store(false)
	clock.now = testNow.Add(11 * time.Second)
	if _, err := verifier.Verify(context.Background(), token); err != nil {
		t.Fatalf("once it is back: %v", err)
	}
	server.down.Store(true)
	clock.now = testNow.Add(12 * time.Minute)
	if _, err := verifier.Verify(context.Background(), token); err != nil {
		t.Errorf("with the keys of before: %v", err)
	}
}

func TestTheProviderIsNotAskedAgainWhileItIsDown(t *testing.T) {
	signer := newSigner(t, "one")
	server := newKeyServer(t, signer)
	server.down.Store(true)
	verifier, _ := newVerifier(server)
	for range 5 {
		if _, err := verifier.Verify(context.Background(), signer.token(nil, nil)); !errors.Is(err, ErrUnavailable) {
			t.Errorf("Verify = %v", err)
		}
	}
	if asked := server.asked.Load(); asked != 1 {
		t.Errorf("asked %d times within ten seconds", asked)
	}
}
