// Package localauth stands in for Supabase Auth on a developer's machine: the few routes that Libox
// uses, with the same shapes and error codes, over fictitious people who share one password and those
// who create an account. The sessions are only in memory. The service itself never imports it.
package localauth

import (
	"cmp"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/liboxapp/libox/backend/internal/localenv"
)

const (
	audience      = "authenticated"
	accessLife    = 15 * time.Minute
	reuseInterval = 10 * time.Second // the default of Supabase Auth
	maxBodyBytes  = 16 << 10
)

// Account is somebody who can sign in. SecondFactor is for the staff: a code after the password.
type Account struct {
	ID           string
	Email        string
	SecondFactor bool
}

// Options is what the provider starts with. The accounts of the seed share the password, and
// everybody the code.
type Options struct {
	Accounts []Account
	Password string
	Code     string
	Issuer   string
	Now      func() time.Time
	// ServiceKey is what the service shows to create and delete accounts. Without it, nobody can.
	ServiceKey string
	// Store keeps the accounts that people create. Without it they last as long as the program.
	Store Store
}

type session struct {
	id      string
	account Account
	aal     string
	current string
	// parent is the token before the current one: Supabase answers it with the current one.
	parent string
}

// refreshToken remembers the ones already used, to tell a reuse from a token that never was.
type refreshToken struct {
	session string
	usedAt  time.Time
}

type provider struct {
	options Options
	key     *ecdsa.PrivateKey
	keyID   string
	started time.Time

	mu       sync.Mutex
	sessions map[string]*session
	tokens   map[string]*refreshToken
	accounts map[string]Registered // by id
}

// New builds the handler, with a signing key of its own that lasts as long as it does. It fails if the
// store does not give its accounts.
func New(options Options) (http.Handler, error) {
	if options.Now == nil {
		options.Now = time.Now
	}
	if options.Store == nil {
		options.Store = nowhere{}
	}
	kept, err := options.Store.Load()
	if err != nil {
		return nil, fmt.Errorf("the accounts that people created: %w", err)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		panic(err) // the system has no randomness
	}
	p := &provider{options: options, key: key, keyID: newID(), started: options.Now(),
		sessions: map[string]*session{}, tokens: map[string]*refreshToken{}, accounts: map[string]Registered{}}
	for _, account := range kept {
		p.accounts[account.ID] = account
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /auth/v1/.well-known/jwks.json", p.publishKey)
	mux.HandleFunc("POST /auth/v1/token", p.grant)
	mux.HandleFunc("GET /auth/v1/user", p.withSession(p.user))
	mux.HandleFunc("POST /auth/v1/factors/{id}/challenge", p.withSession(p.challenge))
	mux.HandleFunc("POST /auth/v1/factors/{id}/verify", p.withSession(p.verify))
	mux.HandleFunc("POST /auth/v1/logout", p.withSession(p.signOut))
	mux.HandleFunc("POST /auth/v1/admin/users", p.asService(p.createUser))
	mux.HandleFunc("GET /auth/v1/admin/users/{id}", p.asService(p.getUser))
	mux.HandleFunc("DELETE /auth/v1/admin/users/{id}", p.asService(p.deleteUser))
	mux.HandleFunc("POST /auth/v1/resend", p.resend)
	mux.HandleFunc("POST /auth/v1/verify", p.confirm)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// A page of another site can point its own name at this machine. Its Host gives it away.
		if !localenv.IsLoopbackHost((&url.URL{Host: r.Host}).Hostname()) {
			http.Error(w, "this provider only answers to localhost", http.StatusMisdirectedRequest)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		p.mu.Lock()
		defer p.mu.Unlock()
		mux.ServeHTTP(w, r)
	}), nil
}

// --- routes -----------------------------------------------------------------------------

func (p *provider) publishKey(w http.ResponseWriter, _ *http.Request) {
	point, err := p.key.PublicKey.Bytes() // 0x04, X and Y
	if err != nil {
		panic(err)
	}
	write(w, http.StatusOK, map[string]any{"keys": []map[string]string{{
		"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": p.keyID,
		"x": encode(point[1:33]), "y": encode(point[33:]),
	}}})
}

func (p *provider) grant(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Email        string `json:"email"`
		Password     string `json:"password"`
		RefreshToken string `json:"refresh_token"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil {
		fail(w, http.StatusBadRequest, "bad_json")
		return
	}
	switch r.URL.Query().Get("grant_type") {
	case "password":
		p.signIn(w, input.Email, input.Password)
	case "refresh_token":
		p.renew(w, input.RefreshToken)
	default:
		fail(w, http.StatusBadRequest, "invalid_credentials")
	}
}

func (p *provider) signIn(w http.ResponseWriter, email, password string) {
	for _, account := range p.options.Accounts {
		if account.Email != email || password != p.options.Password {
			continue
		}
		p.open(w, account)
		return
	}
	registered := cmp.Or(p.registered(email), nobody)
	switch {
	case !registered.hasPassword(password):
		fail(w, http.StatusBadRequest, "invalid_credentials")
	case registered.ConfirmedAt.IsZero():
		fail(w, http.StatusBadRequest, "email_not_confirmed") // only who knows the password gets here
	default:
		p.open(w, Account{ID: registered.ID, Email: registered.Email})
	}
}

func (p *provider) open(w http.ResponseWriter, account Account) {
	opened := &session{id: newID(), account: account, aal: "aal1"}
	p.sessions[opened.id] = opened
	p.rotate(opened)
	p.writeGrant(w, opened)
}

// renew has the two exceptions of Supabase Auth: a token is good again for ten seconds, and the one
// before the current always gives the current. Any other reuse ends the session.
func (p *provider) renew(w http.ResponseWriter, token string) {
	known := p.tokens[token]
	if known == nil || p.sessions[known.session] == nil {
		fail(w, http.StatusBadRequest, "refresh_token_not_found")
		return
	}
	open := p.sessions[known.session]
	switch {
	case token == open.current:
		p.rotate(open)
	case token == open.parent, p.options.Now().Sub(known.usedAt) <= reuseInterval:
	default:
		delete(p.sessions, open.id)
		fail(w, http.StatusBadRequest, "refresh_token_already_used")
		return
	}
	p.writeGrant(w, open)
}

func (p *provider) user(w http.ResponseWriter, _ *http.Request, open *session) {
	factors := []map[string]string{}
	if open.account.SecondFactor {
		factors = append(factors, map[string]string{"id": factorOf(open.account), "factor_type": "totp", "status": "verified",
			"created_at": p.started.UTC().Format(time.RFC3339)})
	}
	write(w, http.StatusOK, map[string]any{"id": open.account.ID, "email": open.account.Email, "factors": factors})
}

func (p *provider) challenge(w http.ResponseWriter, r *http.Request, open *session) {
	if !open.account.SecondFactor || r.PathValue("id") != factorOf(open.account) {
		fail(w, http.StatusNotFound, "mfa_factor_not_found")
		return
	}
	write(w, http.StatusOK, map[string]any{"id": newID(), "type": "totp", "expires_at": p.options.Now().Add(5 * time.Minute).Unix()})
}

func (p *provider) verify(w http.ResponseWriter, r *http.Request, open *session) {
	if !open.account.SecondFactor || r.PathValue("id") != factorOf(open.account) {
		fail(w, http.StatusNotFound, "mfa_factor_not_found")
		return
	}
	var input struct {
		ChallengeID string `json:"challenge_id"`
		Code        string `json:"code"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil || input.ChallengeID == "" || input.Code != p.options.Code {
		fail(w, http.StatusUnprocessableEntity, "mfa_verification_failed")
		return
	}
	open.aal = "aal2"
	p.rotate(open)
	p.writeGrant(w, open)
}

func (p *provider) signOut(w http.ResponseWriter, _ *http.Request, open *session) {
	delete(p.sessions, open.id)
	w.WriteHeader(http.StatusNoContent)
}

// --- tokens -----------------------------------------------------------------------------

func (p *provider) rotate(open *session) {
	if used := p.tokens[open.current]; used != nil {
		used.usedAt = p.options.Now()
	}
	open.parent, open.current = open.current, newID()
	p.tokens[open.current] = &refreshToken{session: open.id}
}

func (p *provider) writeGrant(w http.ResponseWriter, open *session) {
	write(w, http.StatusOK, map[string]any{
		"access_token": p.sign(open), "token_type": "bearer", "expires_in": int(accessLife.Seconds()),
		"expires_at": p.options.Now().Add(accessLife).Unix(), "refresh_token": open.current,
		"user": map[string]string{"id": open.account.ID, "email": open.account.Email},
	})
}

func (p *provider) sign(open *session) string {
	now := p.options.Now()
	header, _ := json.Marshal(map[string]string{"alg": "ES256", "typ": "JWT", "kid": p.keyID})
	payload, _ := json.Marshal(map[string]any{
		"iss": p.options.Issuer, "aud": audience, "sub": open.account.ID, "email": open.account.Email,
		"role": "authenticated", "aal": open.aal, "session_id": open.id, "is_anonymous": false,
		"iat": now.Unix(), "exp": now.Add(accessLife).Unix(),
	})
	signed := encode(header) + "." + encode(payload)
	digest := sha256.Sum256([]byte(signed))
	r, s, err := ecdsa.Sign(rand.Reader, p.key, digest[:])
	if err != nil {
		panic(err)
	}
	signature := make([]byte, 64)
	r.FillBytes(signature[:32])
	s.FillBytes(signature[32:])
	return signed + "." + encode(signature)
}

// withSession finds the session of a token that this provider signed.
func (p *provider) withSession(next func(http.ResponseWriter, *http.Request, *session)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		id, ok := p.sessionIn(token)
		if !ok {
			fail(w, http.StatusUnauthorized, "bad_jwt")
			return
		}
		open := p.sessions[id]
		if open == nil {
			fail(w, http.StatusForbidden, "session_not_found")
			return
		}
		next(w, r, open)
	}
}

func (p *provider) sessionIn(token string) (string, bool) {
	end := strings.LastIndexByte(token, '.')
	if end < 0 {
		return "", false
	}
	signed, signature := token[:end], token[end+1:]
	raw, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil || len(raw) != 64 {
		return "", false
	}
	digest := sha256.Sum256([]byte(signed))
	if !ecdsa.Verify(&p.key.PublicKey, digest[:], new(big.Int).SetBytes(raw[:32]), new(big.Int).SetBytes(raw[32:])) {
		return "", false
	}
	_, payload, _ := strings.Cut(signed, ".")
	content, err := base64.RawURLEncoding.DecodeString(payload)
	if err != nil {
		return "", false
	}
	var claims struct {
		SessionID string `json:"session_id"`
		ExpiresAt int64  `json:"exp"`
	}
	if json.Unmarshal(content, &claims) != nil || p.options.Now().Unix() >= claims.ExpiresAt {
		return "", false
	}
	return claims.SessionID, true
}

// --- small things -----------------------------------------------------------------------

// factorOf derives the id of the factor from its owner, so that it survives a restart.
func factorOf(account Account) string {
	sum := sha256.Sum256([]byte("factor:" + account.ID))
	return formatID(sum[:16])
}

func newID() string {
	b := make([]byte, 16)
	rand.Read(b) // never fails: it aborts the program instead
	return formatID(b)
}

func formatID(b []byte) string {
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	text := hex.EncodeToString(b)
	return fmt.Sprintf("%s-%s-%s-%s-%s", text[:8], text[8:12], text[12:16], text[16:20], text[20:])
}

func encode(content []byte) string { return base64.RawURLEncoding.EncodeToString(content) }

func write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(body) // the client may be gone: there is nobody left to tell
}

func fail(w http.ResponseWriter, status int, code string) {
	write(w, status, map[string]any{"code": status, "error_code": code, "msg": code})
}
