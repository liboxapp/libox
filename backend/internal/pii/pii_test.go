package pii

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"testing"
)

var (
	dataKey  = bytes.Repeat([]byte{1}, 32)
	emailKey = bytes.Repeat([]byte{2}, 32)
	phoneKey = bytes.Repeat([]byte{3}, 32)

	emailOfAna = Place{Table: "users", Column: "email_enc", Row: "a1000000-0000-4000-8000-000000000001"}
)

func newVault(t *testing.T) *Vault {
	t.Helper()
	keys, err := NewTestKeys("local-1", dataKey, map[string][]byte{Email: emailKey, Phone: phoneKey})
	if err != nil {
		t.Fatal(err)
	}
	return New(keys)
}

func seal(t *testing.T, vault *Vault, at Place, value string) []byte {
	t.Helper()
	sealed, err := vault.Seal(t.Context(), at, value)
	if err != nil {
		t.Fatal(err)
	}
	return sealed
}

func TestWhatIsSealedOpensInItsPlace(t *testing.T) {
	vault := newVault(t)
	for _, value := range []string{"ana@libox.test", "", "1990-02-28", strings.Repeat("ñ", 500)} {
		sealed := seal(t, vault, emailOfAna, value)
		if value != "" && bytes.Contains(sealed, []byte(value)) {
			t.Errorf("the sealed value shows %q", value)
		}
		got, err := vault.Open(t.Context(), emailOfAna, sealed)
		if err != nil || got != value {
			t.Errorf("Open = %q, %v; want %q", got, err, value)
		}
	}
}

func TestTheSameValueIsNeverSealedTwiceAlike(t *testing.T) {
	vault := newVault(t)
	if bytes.Equal(seal(t, vault, emailOfAna, "ana@libox.test"), seal(t, vault, emailOfAna, "ana@libox.test")) {
		t.Error("two seals of one value are equal")
	}
}

func TestAValueMovedToAnotherPlaceDoesNotOpen(t *testing.T) {
	vault := newVault(t)
	sealed := seal(t, vault, emailOfAna, "ana@libox.test")
	for name, at := range map[string]Place{
		"table":  {Table: "leads", Column: emailOfAna.Column, Row: emailOfAna.Row},
		"column": {Table: emailOfAna.Table, Column: "phone_enc", Row: emailOfAna.Row},
		"row":    {Table: emailOfAna.Table, Column: emailOfAna.Column, Row: "a1000000-0000-4000-8000-000000000002"},
		// The same letters, cut in another point.
		"limits": {Table: "user", Column: "semail_enc", Row: emailOfAna.Row},
	} {
		if got, err := vault.Open(t.Context(), at, sealed); !errors.Is(err, ErrUnreadable) {
			t.Errorf("another %s: Open = %q, %v; want ErrUnreadable", name, got, err)
		}
	}
}

func TestASealedValueWithAnyByteChangedOrCutDoesNotOpen(t *testing.T) {
	vault := newVault(t)
	sealed := seal(t, vault, emailOfAna, "ana@libox.test")
	for i := range sealed {
		changed := bytes.Clone(sealed)
		changed[i] ^= 1
		if _, err := vault.Open(t.Context(), emailOfAna, changed); err == nil {
			t.Errorf("it opens with byte %d changed", i)
		}
		if _, err := vault.Open(t.Context(), emailOfAna, sealed[:i]); !errors.Is(err, ErrUnreadable) {
			t.Errorf("cut at %d: %v; want ErrUnreadable", i, err)
		}
	}
}

func TestTheSealNamesItsKey(t *testing.T) {
	sealed := seal(t, newVault(t), emailOfAna, "ana@libox.test")
	if want := append([]byte{1, 7}, "local-1"...); !bytes.HasPrefix(sealed, want) {
		t.Errorf("the seal starts with %x, want %x", sealed[:9], want)
	}
	other, err := NewTestKeys("local-2", dataKey, map[string][]byte{Email: emailKey, Phone: phoneKey})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := New(other).Open(t.Context(), emailOfAna, sealed); !errors.Is(err, ErrUnknownKey) {
		t.Errorf("with other keys: %v, want ErrUnknownKey", err)
	}
}

func TestAPlaceWithAHoleIsNotSealed(t *testing.T) {
	for _, at := range []Place{{}, {Table: "users", Column: "email_enc"}, {Table: "users", Row: "x"}, {Column: "email_enc", Row: "x"}} {
		if _, err := newVault(t).Seal(t.Context(), at, "ana@libox.test"); err == nil {
			t.Errorf("%+v was sealed", at)
		}
	}
}

func TestTheHashesAreTheOnesOfTheSpecification(t *testing.T) {
	of := func(key []byte, message string) string {
		mac := hmac.New(sha256.New, key)
		mac.Write([]byte(message))
		return hex.EncodeToString(mac.Sum(nil))
	}
	vault := newVault(t)
	for _, written := range []string{"ana@libox.test", "  Ana@Libox.TEST\n"} {
		if got, err := vault.EmailHash(t.Context(), written); err != nil || got != of(emailKey, "email:ana@libox.test") {
			t.Errorf("EmailHash(%q) = %q, %v", written, got, err)
		}
	}
	if got, err := vault.PhoneHash(t.Context(), "+51999888777"); err != nil || got != of(phoneKey, "phone:+51999888777") {
		t.Errorf("PhoneHash = %q, %v", got, err)
	}
}

func TestOnlyAnEmailInItsFormHasAHash(t *testing.T) {
	for _, email := range []string{"", "ana", "ana@", "@libox.test", "ana@libox", "a b@libox.test", "ana@libox.test, eva@libox.test",
		"Ana <ana@libox.test>", "ana@@libox.test", "añá@libox.test", "ana@libox.test\x00", strings.Repeat("a", 250) + "@libox.test"} {
		if got, err := newVault(t).EmailHash(t.Context(), email); !errors.Is(err, ErrBadEmail) {
			t.Errorf("EmailHash(%q) = %q, %v; want ErrBadEmail", email, got, err)
		}
	}
	// Two addresses for who receives the mail, although many providers send both to one box.
	plain, _ := NormalizeEmail("ana.ruiz@libox.test")
	tagged, err := NormalizeEmail("ana.ruiz+sorteos@libox.test")
	if err != nil || plain == tagged {
		t.Errorf("the tag was lost: %q, %v", tagged, err)
	}
}

func TestOnlyAnInternationalPhoneHasAHash(t *testing.T) {
	for _, phone := range []string{"", "999888777", "+0999888777", "+51 999888777", "51999888777", "+5199988", "+5199988877766554", "+51999888777 "} {
		if got, err := newVault(t).PhoneHash(t.Context(), phone); !errors.Is(err, ErrBadPhone) {
			t.Errorf("PhoneHash(%q) = %q, %v; want ErrBadPhone", phone, got, err)
		}
	}
}

func TestNoErrorQuotesTheValue(t *testing.T) {
	vault := newVault(t)
	_, badEmail := vault.EmailHash(t.Context(), "secreta")
	_, badPhone := vault.PhoneHash(t.Context(), "999888777")
	for _, err := range []error{badEmail, badPhone} {
		if text := err.Error(); strings.Contains(text, "secreta") || strings.Contains(text, "999888777") {
			t.Errorf("the error quotes the value: %s", text)
		}
	}
}

// failingKeys is a key service that does not answer.
type failingKeys struct{}

var errDown = errors.New("down")

func (failingKeys) Current(context.Context) (string, []byte, error)     { return "", nil, errDown }
func (failingKeys) DataKey(context.Context, string) ([]byte, error)     { return nil, errDown }
func (failingKeys) MAC(context.Context, string, string) ([]byte, error) { return nil, errDown }

func TestAKeyServiceThatDoesNotAnswerIsAnError(t *testing.T) {
	sealed := seal(t, newVault(t), emailOfAna, "ana@libox.test")
	vault := New(failingKeys{})
	_, sealing := vault.Seal(t.Context(), emailOfAna, "ana@libox.test")
	_, opening := vault.Open(t.Context(), emailOfAna, sealed)
	_, hashing := vault.EmailHash(t.Context(), "ana@libox.test")
	for name, err := range map[string]error{"Seal": sealing, "Open": opening, "EmailHash": hashing} {
		if !errors.Is(err, errDown) {
			t.Errorf("%s: %v, want the cause", name, err)
		}
	}
}

// oddKeys gives a data key that does not fit.
type oddKeys struct {
	failingKeys
	name string
	key  []byte
}

func (k oddKeys) Current(context.Context) (string, []byte, error) { return k.name, k.key, nil }
func (k oddKeys) DataKey(context.Context, string) ([]byte, error) { return k.key, nil }

func TestTheNameOfTheKeyCannotBeChangedEvenIfTheKeyIsTheSame(t *testing.T) {
	vault := New(oddKeys{name: "local-1", key: dataKey})
	sealed := seal(t, vault, emailOfAna, "ana@libox.test")
	sealed[len("xxlocal-1")-1] = '2'
	if _, err := vault.Open(t.Context(), emailOfAna, sealed); !errors.Is(err, ErrUnreadable) {
		t.Errorf("Open: %v, want ErrUnreadable", err)
	}
}

func TestNothingIsSealedWithAKeyThatDoesNotFit(t *testing.T) {
	for name, keys := range map[string]oddKeys{
		"without a name":  {key: dataKey},
		"with a long one": {name: strings.Repeat("k", 256), key: dataKey},
		"of 128 bits":     {name: "local-1", key: dataKey[:16]},
		"empty":           {name: "local-1"},
	} {
		if _, err := New(keys).Seal(t.Context(), emailOfAna, "ana@libox.test"); err == nil {
			t.Errorf("a key %s sealed a value", name)
		}
	}
	sealed := seal(t, newVault(t), emailOfAna, "ana@libox.test")
	if _, err := New(oddKeys{key: dataKey[:16]}).Open(t.Context(), emailOfAna, sealed); err == nil {
		t.Error("a key of 128 bits opened a value")
	}
}

func TestTheTestKeysNeedEveryKeyAndNoneRepeated(t *testing.T) {
	for name, build := range map[string]func() (*TestKeys, error){
		"short data key": func() (*TestKeys, error) {
			return NewTestKeys("local-1", dataKey[:16], map[string][]byte{Email: emailKey, Phone: phoneKey})
		},
		"no name": func() (*TestKeys, error) {
			return NewTestKeys("", dataKey, map[string][]byte{Email: emailKey, Phone: phoneKey})
		},
		"no key for the phone": func() (*TestKeys, error) {
			return NewTestKeys("local-1", dataKey, map[string][]byte{Email: emailKey})
		},
		"one key for two purposes": func() (*TestKeys, error) {
			return NewTestKeys("local-1", dataKey, map[string][]byte{Email: emailKey, Phone: emailKey})
		},
	} {
		if _, err := build(); err == nil {
			t.Errorf("%s: it was accepted", name)
		}
	}
}
