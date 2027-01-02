package localauth

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	codeLife       = 10 * time.Minute // the one of L3 V27 §7.3, set in the provider
	saltBytes      = 16
	hashIterations = 100_000
	// inventedDomain ends every address, so that nobody leaves a real one in a database for tests.
	inventedDomain = "@libox.test"
)

// Registered is an account that somebody created, and not one of the seed.
type Registered struct {
	ID    string
	Email string
	// PasswordHash starts with its salt.
	PasswordHash []byte
	// SentAt is when its last code was asked for, and zero if there is none to use.
	SentAt      time.Time
	ConfirmedAt time.Time
}

// Store keeps the registered accounts when the program stops. The sandbox stops after fifteen minutes alone.
type Store interface {
	Load() ([]Registered, error)
	// Save writes an account, new or not.
	Save(Registered) error
	Delete(id string) error
}

// nowhere is the store of a provider that forgets.
type nowhere struct{}

func (nowhere) Load() ([]Registered, error) { return nil, nil }
func (nowhere) Save(Registered) error       { return nil }
func (nowhere) Delete(string) error         { return nil }

// asService lets in only who has the service key. Without one, nobody is the service.
func (p *provider) asService(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		given, _ := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if p.options.ServiceKey == "" || subtle.ConstantTimeCompare([]byte(given), []byte(p.options.ServiceKey)) != 1 {
			fail(w, http.StatusUnauthorized, "no_authorization")
			return
		}
		next(w, r)
	}
}

// createUser writes an account without sending it anything, as the admin route of Supabase Auth does.
// Who asks can choose its id.
func (p *provider) createUser(w http.ResponseWriter, r *http.Request) {
	var input struct {
		ID       string `json:"id"`
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if json.NewDecoder(r.Body).Decode(&input) != nil || input.Email == "" || input.Password == "" ||
		(input.ID != "" && !store.IsUUID(input.ID)) {
		fail(w, http.StatusBadRequest, "validation_failed")
		return
	}
	if !strings.HasSuffix(input.Email, inventedDomain) {
		fail(w, http.StatusBadRequest, "email_address_invalid")
		return
	}
	if p.registered(input.Email) != nil || p.isOfTheSeed(input.Email) {
		fail(w, http.StatusUnprocessableEntity, "email_exists")
		return
	}
	if input.ID == "" {
		input.ID = newID()
	}
	if _, isUsed := p.accounts[input.ID]; isUsed {
		fail(w, http.StatusInternalServerError, "unexpected_failure")
		return
	}
	salt := make([]byte, saltBytes)
	rand.Read(salt) // never fails: it aborts the program instead
	account := Registered{ID: input.ID, Email: input.Email, PasswordHash: append(salt, hashOf(input.Password, salt)...)}
	if !p.keep(w, account) {
		return
	}
	write(w, http.StatusOK, map[string]string{"id": account.ID, "email": account.Email})
}

func (p *provider) getUser(w http.ResponseWriter, r *http.Request) {
	account, ok := p.accounts[r.PathValue("id")]
	if !ok {
		fail(w, http.StatusNotFound, "user_not_found")
		return
	}
	body := map[string]string{"id": account.ID, "email": account.Email}
	if !account.ConfirmedAt.IsZero() {
		body["email_confirmed_at"] = account.ConfirmedAt.UTC().Format(time.RFC3339)
	}
	write(w, http.StatusOK, body)
}

func (p *provider) deleteUser(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	// It may be there and not here: keeping it can fail after doing it.
	if err := p.options.Store.Delete(id); err != nil {
		fail(w, http.StatusInternalServerError, "unexpected_failure")
		return
	}
	if _, ok := p.accounts[id]; !ok {
		fail(w, http.StatusNotFound, "user_not_found")
		return
	}
	delete(p.accounts, id)
	for _, open := range p.sessions {
		if open.account.ID == id {
			delete(p.sessions, open.id)
		}
	}
	write(w, http.StatusOK, map[string]string{})
}

// resend stands for sending the code, which here is always the one of the fixtures. The answer is the
// same if there is nobody to send it to. How often it can be asked for is for the database to say.
func (p *provider) resend(w http.ResponseWriter, r *http.Request) {
	input, ok := signUpInput(w, r)
	if !ok {
		return
	}
	if account := p.registered(input.Email); account != nil && account.ConfirmedAt.IsZero() {
		sent := *account
		sent.SentAt = p.options.Now()
		if !p.keep(w, sent) {
			return
		}
	}
	write(w, http.StatusOK, map[string]string{})
}

// confirm takes the code once, and opens a session as Supabase Auth does.
func (p *provider) confirm(w http.ResponseWriter, r *http.Request) {
	input, ok := signUpInput(w, r)
	if !ok {
		return
	}
	account := p.registered(input.Email)
	if account == nil || p.options.Now().After(account.SentAt.Add(codeLife)) || input.Token != p.options.Code {
		fail(w, http.StatusForbidden, "otp_expired")
		return
	}
	confirmed := *account
	confirmed.SentAt, confirmed.ConfirmedAt = time.Time{}, p.options.Now()
	if !p.keep(w, confirmed) {
		return
	}
	p.open(w, Account{ID: confirmed.ID, Email: confirmed.Email})
}

type signUp struct {
	Type  string `json:"type"`
	Email string `json:"email"`
	Token string `json:"token"`
}

func signUpInput(w http.ResponseWriter, r *http.Request) (signUp, bool) {
	var input signUp
	if json.NewDecoder(r.Body).Decode(&input) != nil || input.Type != "signup" || input.Email == "" {
		fail(w, http.StatusBadRequest, "validation_failed")
		return signUp{}, false
	}
	return input, true
}

// keep writes the account where it lasts, and only then here.
func (p *provider) keep(w http.ResponseWriter, account Registered) bool {
	if err := p.options.Store.Save(account); err != nil {
		fail(w, http.StatusInternalServerError, "unexpected_failure")
		return false
	}
	p.accounts[account.ID] = account
	return true
}

func (p *provider) registered(email string) *Registered {
	for _, account := range p.accounts {
		if account.Email == email {
			return &account
		}
	}
	return nil
}

func (p *provider) isOfTheSeed(email string) bool {
	for _, account := range p.options.Accounts {
		if account.Email == email {
			return true
		}
	}
	return false
}

// nobody stands for an unknown email. No password is the one of this hash, and it takes as long to find out.
var nobody = &Registered{PasswordHash: make([]byte, saltBytes+sha256.Size)}

func (r Registered) hasPassword(password string) bool {
	if len(r.PasswordHash) <= saltBytes {
		return false
	}
	salt, hash := r.PasswordHash[:saltBytes], r.PasswordHash[saltBytes:]
	return subtle.ConstantTimeCompare(hash, hashOf(password, salt)) == 1
}

func hashOf(password string, salt []byte) []byte {
	hash, err := pbkdf2.Key(sha256.New, password, salt, hashIterations, sha256.Size)
	if err != nil {
		panic(err) // only for a length that is not this one
	}
	return hash
}
