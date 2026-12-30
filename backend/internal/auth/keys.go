package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

const (
	keysLife     = 10 * time.Minute // as long as Supabase itself caches them
	keysRetry    = 10 * time.Second // between two requests, whatever the reason
	keysTimeout  = 5 * time.Second
	maxKeysBytes = 64 << 10
)

// Keys are the public keys of the provider, kept for a while so that it is not asked on every
// request. A provider that does not answer does not take away the keys already known.
type Keys struct {
	url    string
	client *http.Client
	now    func() time.Time

	mu      sync.Mutex
	known   map[string]*ecdsa.PublicKey
	fetched time.Time // the last answer
	asked   time.Time // the last request, answered or not
}

// NewKeys reads the keys published at the url (the JWKS of the provider).
func NewKeys(url string, client *http.Client) *Keys {
	return &Keys{url: url, client: client, now: time.Now}
}

func (k *Keys) find(ctx context.Context, id string) (*ecdsa.PublicKey, error) {
	k.mu.Lock()
	defer k.mu.Unlock()
	now := k.now()
	key, found := k.known[id]
	if found && now.Sub(k.fetched) < keysLife {
		return key, nil
	}
	var failed error
	if k.asked.IsZero() || now.Sub(k.asked) >= keysRetry {
		k.asked = now
		fresh, err := k.fetch(ctx)
		if err == nil {
			k.known, k.fetched = fresh, now
			key, found = fresh[id]
		}
		failed = err
	}
	switch {
	case found:
		return key, nil
	case failed != nil:
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, failed)
	case k.known == nil:
		return nil, fmt.Errorf("%w: its keys could not be read a moment ago", ErrUnavailable)
	}
	return nil, refused("signed with an unknown key")
}

// fetch goes on without the request that asked for it: the keys are for everybody.
func (k *Keys) fetch(ctx context.Context) (map[string]*ecdsa.PublicKey, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), keysTimeout)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, k.url, nil)
	if err != nil {
		return nil, err
	}
	response, err := k.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the keys answered %d", response.StatusCode)
	}
	var published struct {
		Keys []struct {
			Type      string `json:"kty"`
			Curve     string `json:"crv"`
			Algorithm string `json:"alg"`
			ID        string `json:"kid"`
			X         string `json:"x"`
			Y         string `json:"y"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, maxKeysBytes)).Decode(&published); err != nil {
		return nil, err
	}
	keys := make(map[string]*ecdsa.PublicKey, len(published.Keys))
	for _, found := range published.Keys {
		// Supabase may publish keys of other algorithms next to the one in use.
		if found.Type != "EC" || found.Curve != "P-256" || found.Algorithm != algorithm || found.ID == "" {
			continue
		}
		key, err := pointOf(found.X, found.Y)
		if err != nil {
			return nil, fmt.Errorf("key %q: %w", found.ID, err)
		}
		keys[found.ID] = key
	}
	return keys, nil
}

func pointOf(x, y string) (*ecdsa.PublicKey, error) {
	point := make([]byte, 65)
	point[0] = 4 // uncompressed
	for at, coordinate := range map[int]string{1: x, 33: y} {
		raw, err := base64.RawURLEncoding.DecodeString(coordinate)
		if err != nil || len(raw) != 32 {
			return nil, fmt.Errorf("unreadable coordinate")
		}
		copy(point[at:], raw)
	}
	return ecdsa.ParseUncompressedPublicKey(elliptic.P256(), point)
}
