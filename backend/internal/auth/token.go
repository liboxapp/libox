// Package auth tells who is behind a request. The provider (Supabase Auth, or its stand-in) checks
// the password and signs a token; this package checks the token and asks the database for the
// session. It reads no role from the token: Libox decides who may do what.
package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"strings"
	"time"

	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	algorithm = "ES256" // the only one accepted
	audience  = "authenticated"

	signatureBytes = 64 // r and s, 32 bytes each

	// AAL1 is a password; AAL2, a password and a second factor.
	AAL1 = "aal1"
	AAL2 = "aal2"
)

var (
	// ErrInvalidToken is a token that proves nothing. Its cause is for the log.
	ErrInvalidToken = errors.New("invalid token")
	// ErrUnavailable is a provider that does not answer: nobody knows whether the token is good.
	ErrUnavailable = errors.New("the provider does not answer")
)

func refused(cause string) error { return fmt.Errorf("%w: %s", ErrInvalidToken, cause) }

// Token is what a good token says.
type Token struct {
	Subject   string
	SessionID string
	AAL       string
	ExpiresAt time.Time
}

// Verifier checks the tokens of one provider.
type Verifier struct {
	Issuer string
	Keys   *Keys
	Now    func() time.Time
}

// audiences is one text or a list of them.
type audiences []string

func (a *audiences) UnmarshalJSON(content []byte) error {
	var one string
	if json.Unmarshal(content, &one) == nil {
		*a = audiences{one}
		return nil
	}
	return json.Unmarshal(content, (*[]string)(a))
}

type claims struct {
	Issuer    string    `json:"iss"`
	Audience  audiences `json:"aud"`
	Subject   string    `json:"sub"`
	SessionID string    `json:"session_id"`
	AAL       string    `json:"aal"`
	ExpiresAt int64     `json:"exp"`
	NotBefore int64     `json:"nbf"`
	Anonymous bool      `json:"is_anonymous"`
}

// Verify reads a token that is good now.
func (v *Verifier) Verify(ctx context.Context, raw string) (Token, error) {
	token, err := v.Identify(ctx, raw)
	if err == nil && !v.Now().Before(token.ExpiresAt) {
		return Token{}, refused("expired")
	}
	return token, err
}

// Identify reads a token that was good once: it names its session, and lets nobody in. It checks the
// signature first, because until then nothing else in the token is worth reading.
func (v *Verifier) Identify(ctx context.Context, raw string) (Token, error) {
	parts := strings.Split(raw, ".")
	if len(parts) != 3 {
		return Token{}, refused("it has no three parts")
	}
	var header struct {
		Algorithm string          `json:"alg"`
		KeyID     string          `json:"kid"`
		Critical  json.RawMessage `json:"crit"`
	}
	if err := decodePart(parts[0], &header); err != nil {
		return Token{}, refused("unreadable header")
	}
	// The algorithm is this program's choice, never the token's.
	if header.Algorithm != algorithm || header.Critical != nil || header.KeyID == "" {
		return Token{}, refused("unsupported header")
	}
	signature, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil || len(signature) != signatureBytes {
		return Token{}, refused("unreadable signature")
	}
	key, err := v.Keys.find(ctx, header.KeyID)
	if err != nil {
		return Token{}, err
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	r, s := new(big.Int).SetBytes(signature[:signatureBytes/2]), new(big.Int).SetBytes(signature[signatureBytes/2:])
	if !ecdsa.Verify(key, digest[:], r, s) {
		return Token{}, refused("wrong signature")
	}
	var said claims
	if err := decodePart(parts[1], &said); err != nil {
		return Token{}, refused("unreadable claims")
	}
	return v.read(said)
}

func (v *Verifier) read(said claims) (Token, error) {
	switch {
	case said.Issuer != v.Issuer:
		return Token{}, refused("another issuer")
	case !slices.Contains(said.Audience, audience), said.Anonymous:
		return Token{}, refused("another audience")
	case v.Now().Before(time.Unix(said.NotBefore, 0)):
		return Token{}, refused("not valid yet")
	case !store.IsUUID(said.Subject), !store.IsUUID(said.SessionID):
		return Token{}, refused("no subject or no session")
	case said.AAL != AAL1 && said.AAL != AAL2:
		return Token{}, refused("unknown assurance level")
	}
	return Token{Subject: said.Subject, SessionID: said.SessionID, AAL: said.AAL, ExpiresAt: time.Unix(said.ExpiresAt, 0)}, nil
}

func decodePart(part string, into any) error {
	content, err := base64.RawURLEncoding.DecodeString(part)
	if err != nil {
		return err
	}
	return json.Unmarshal(content, into)
}
