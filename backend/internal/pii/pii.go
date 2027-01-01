// Package pii seals the personal data that goes to the database, and computes the hashes that find it
// again without reading it (L3 V27 §0.4). It holds no key: a key service gives them.
package pii

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/netip"
	"regexp"
	"strings"
)

// The purposes of the hashes. Each one has a key of its own.
const (
	Email  = "email"
	Phone  = "phone"
	IP     = "ip"
	Device = "device"
)

// HMACVersion goes with every hash in the database, in pii_hmac_version: it tells which key made it.
const HMACVersion = 1

// A sealed value is: format, length of the key's name, the key's name, nonce, and AES-256-GCM's text and tag.
const (
	format        = 1
	nonceBytes    = 12
	maxEmailBytes = 254
)

var (
	// ErrUnreadable is a sealed value that was changed, was cut or belongs in another place.
	ErrUnreadable = errors.New("the sealed value cannot be read")
	// ErrUnknownKey is a value sealed with a key that the key service does not have.
	ErrUnknownKey = errors.New("the key of the sealed value is unknown")
	ErrBadEmail   = errors.New("it is not an email address")
	ErrBadPhone   = errors.New("it is not a phone number in E.164")
)

var (
	// Only ASCII: the canonical form of L3 is NFC in lower case, and in ASCII every text is NFC already.
	emailPattern = regexp.MustCompile(`\A[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+\z`)
	phonePattern = regexp.MustCompile(`\A\+[1-9][0-9]{7,14}\z`)
)

// Keys is the key service.
type Keys interface {
	// Current gives the data key that seals new values, and its name.
	Current(ctx context.Context) (name string, key []byte, err error)
	// DataKey gives the key with that name, or ErrUnknownKey.
	DataKey(ctx context.Context, name string) ([]byte, error)
	// MAC is HMAC-SHA256 with the key of the purpose, which never leaves the service.
	MAC(ctx context.Context, purpose, message string) ([]byte, error)
}

// Place is where a sealed value lives. It opens nowhere else.
type Place struct{ Table, Column, Row string }

// Vault seals, opens and hashes.
type Vault struct{ keys Keys }

// New builds a vault over a key service.
func New(keys Keys) *Vault { return &Vault{keys} }

// Seal encrypts a value for its place.
func (v *Vault) Seal(ctx context.Context, at Place, value string) ([]byte, error) {
	if at.Table == "" || at.Column == "" || at.Row == "" {
		return nil, fmt.Errorf("a value needs its table, column and row: %+v", at)
	}
	name, key, err := v.keys.Current(ctx)
	if err != nil {
		return nil, fmt.Errorf("the current data key: %w", err)
	}
	if name == "" || len(name) > 255 {
		return nil, errors.New("the name of the data key does not fit in the seal")
	}
	aead, err := aeadOf(key)
	if err != nil {
		return nil, err
	}
	header := append([]byte{format, byte(len(name))}, name...)
	nonce := make([]byte, nonceBytes)
	rand.Read(nonce) // it never fails: crypto/rand ends the program instead
	sealed := append(header[:len(header):len(header)], nonce...)
	return aead.Seal(sealed, nonce, []byte(value), bound(header, at)), nil
}

// Open reads a value sealed for that place.
func (v *Vault) Open(ctx context.Context, at Place, sealed []byte) (string, error) {
	if len(sealed) < 2 || sealed[0] != format {
		return "", ErrUnreadable
	}
	end := 2 + int(sealed[1])
	if len(sealed) < end+nonceBytes {
		return "", ErrUnreadable
	}
	header, nonce, text := sealed[:end], sealed[end:end+nonceBytes], sealed[end+nonceBytes:]
	key, err := v.keys.DataKey(ctx, string(header[2:]))
	if err != nil {
		return "", fmt.Errorf("the data key of a sealed value: %w", err)
	}
	aead, err := aeadOf(key)
	if err != nil {
		return "", err
	}
	value, err := aead.Open(nil, nonce, text, bound(header, at))
	if err != nil {
		return "", ErrUnreadable
	}
	return string(value), nil
}

// EmailHash is the hash that finds an email, however it was written.
func (v *Vault) EmailHash(ctx context.Context, email string) (string, error) {
	email, err := NormalizeEmail(email)
	if err != nil {
		return "", err
	}
	return v.hash(ctx, Email, Email+":"+email)
}

// PhoneHash is the hash that finds a phone number, which has to come in E.164.
func (v *Vault) PhoneHash(ctx context.Context, phone string) (string, error) {
	if err := CheckPhone(phone); err != nil {
		return "", err
	}
	return v.hash(ctx, Phone, Phone+":"+phone)
}

// IPHash is the hash of a network address, in the form of IPText.
func (v *Vault) IPHash(ctx context.Context, address netip.Addr) (string, error) {
	if !address.IsValid() {
		return "", errors.New("there is no network address")
	}
	return v.hash(ctx, IP, IP+":"+IPText(address))
}

// DeviceHash is the hash of an installation in a platform: WEB, IOS or ANDROID (L3 V27 §3.15).
func (v *Vault) DeviceHash(ctx context.Context, platform, installation string) (string, error) {
	return v.hash(ctx, Device, "v1|"+platform+"|"+installation)
}

func (v *Vault) hash(ctx context.Context, purpose, message string) (string, error) {
	mac, err := v.keys.MAC(ctx, purpose, message)
	if err != nil {
		return "", fmt.Errorf("the hash of the %s: %w", purpose, err)
	}
	return hex.EncodeToString(mac), nil
}

// NormalizeEmail gives the form that is stored and hashed: no spaces around, in lower case. Dots and
// tags stay, because they make another address.
func NormalizeEmail(email string) (string, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	if len(email) > maxEmailBytes || !emailPattern.MatchString(email) {
		return "", ErrBadEmail
	}
	return email, nil
}

// IPText is the form of a network address that is stored and hashed: IPv4 with dots, and IPv6 as RFC 5952 says.
func IPText(address netip.Addr) string { return address.Unmap().WithZone("").String() }

// CheckPhone says if it is a phone number in E.164, as users.phone asks. It does not mend it.
func CheckPhone(phone string) error {
	if !phonePattern.MatchString(phone) {
		return ErrBadPhone
	}
	return nil
}

func aeadOf(key []byte) (cipher.AEAD, error) {
	if len(key) != 32 {
		return nil, errors.New("a data key has 32 bytes")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

// bound is what the tag covers besides the text: the header of the seal and its place.
func bound(header []byte, at Place) []byte {
	return []byte(strings.Join([]string{string(header), at.Table, at.Column, at.Row}, "\x00"))
}
