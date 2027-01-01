package pii

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"errors"
	"fmt"
)

// TestKeys stands in for the key service in the local stack and in the sandbox. Its keys are in the
// repository, for everybody to see: they protect nothing, and only seal the data of people who do not exist.
type TestKeys struct {
	name string
	data []byte
	macs map[string][]byte
}

// NewTestKeys takes one data key, with its name, and a key for the hash of each purpose.
func NewTestKeys(name string, data []byte, macs map[string][]byte) (*TestKeys, error) {
	if name == "" {
		return nil, errors.New("the data key has no name")
	}
	all := [][]byte{data}
	for _, purpose := range []string{Email, Phone, IP, Device} {
		all = append(all, macs[purpose])
	}
	for i, key := range all {
		if len(key) != 32 {
			return nil, errors.New("there must be a data key and one for each purpose, of 32 bytes")
		}
		for _, other := range all[:i] {
			if bytes.Equal(key, other) {
				return nil, errors.New("a key has two uses")
			}
		}
	}
	return &TestKeys{name, data, macs}, nil
}

// Current implements Keys.
func (k *TestKeys) Current(context.Context) (string, []byte, error) { return k.name, k.data, nil }

// DataKey implements Keys.
func (k *TestKeys) DataKey(_ context.Context, name string) ([]byte, error) {
	if name != k.name {
		return nil, ErrUnknownKey
	}
	return k.data, nil
}

// MAC implements Keys.
func (k *TestKeys) MAC(_ context.Context, purpose, message string) ([]byte, error) {
	key := k.macs[purpose]
	if key == nil {
		return nil, fmt.Errorf("there is no key for the purpose %q", purpose)
	}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(message))
	return mac.Sum(nil), nil
}
