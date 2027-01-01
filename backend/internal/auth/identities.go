package auth

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/url"

	"github.com/liboxapp/libox/backend/internal/store"
)

var (
	// ErrEmailTaken is an email that has an identity already.
	ErrEmailTaken = errors.New("the provider has an identity with that email")
	// ErrEmailRefused is an email that the provider does not take.
	ErrEmailRefused = errors.New("the provider does not take that email")
)

// Identities creates, confirms and deletes the accounts of the provider. It has the service key, which
// can do anything there, so it is apart from what signs people in.
type Identities struct {
	provider provider
	key      string
	logger   *slog.Logger
}

// NewIdentities works over the provider at the url.
func NewIdentities(url, serviceKey string, client *http.Client, logger *slog.Logger) *Identities {
	return &Identities{provider{url: url, client: client}, serviceKey, logger}
}

// Create makes an identity with an id chosen before, so that an attempt that dies halfway leaves none
// that nobody knows. Its email is to be confirmed, and nothing is sent to it.
func (i *Identities) Create(ctx context.Context, subject, email, password string) error {
	var made struct {
		ID string `json:"id"`
	}
	err := i.provider.call(ctx, http.MethodPost, "/admin/users", i.key,
		map[string]string{"id": subject, "email": email, "password": password}, &made)
	switch {
	case saidBy(err, "email_exists"):
		return ErrEmailTaken
	case saidBy(err, "email_address_invalid"):
		return ErrEmailRefused
	case err != nil:
		return oursToMend(err)
	case made.ID != subject:
		return unavailable(errors.New("it created another identity"))
	}
	return nil
}

// Delete takes an identity away with its sessions. One that is not there is no trouble.
func (i *Identities) Delete(ctx context.Context, subject string) error {
	err := i.provider.call(ctx, http.MethodDelete, "/admin/users/"+url.PathEscape(subject), i.key, nil, nil)
	if saidBy(err, "user_not_found") {
		return nil
	}
	return oursToMend(err)
}

// IsConfirmed tells whether the email of an identity is confirmed. Somebody who confirmed it while the
// database failed cannot use the code again, and this is how the service finds out.
func (i *Identities) IsConfirmed(ctx context.Context, subject string) (bool, error) {
	var user struct {
		ID          string `json:"id"`
		ConfirmedAt string `json:"email_confirmed_at"`
	}
	err := i.provider.call(ctx, http.MethodGet, "/admin/users/"+url.PathEscape(subject), i.key, nil, &user)
	switch {
	case saidBy(err, "user_not_found"):
		return false, nil
	case err != nil:
		return false, oursToMend(err)
	case user.ID != subject:
		return false, unavailable(errors.New("it answered about another identity"))
	}
	return user.ConfirmedAt != "", nil
}

// SendCode sends a code to an email that is to be confirmed. The provider does not tell if there is none.
func (i *Identities) SendCode(ctx context.Context, email string) error {
	return oursToMend(i.provider.call(ctx, http.MethodPost, "/resend", "", map[string]string{"type": "signup", "email": email}, nil))
}

// Confirm spends the code. The provider opens a session with it, which nobody asked for and is ended.
func (i *Identities) Confirm(ctx context.Context, trace, email, code string) error {
	grant, err := i.provider.pair(ctx, "/verify", "", map[string]string{"type": "signup", "email": email, "token": code})
	if saidBy(err, "otp_expired") { // it says so of a wrong one too
		return &store.Error{Code: CodeInvalidCredentials, Cause: err}
	}
	if err != nil {
		return oursToMend(err)
	}
	endAtProvider(ctx, &i.provider, i.logger, trace, grant.AccessToken)
	return nil
}

func saidBy(err error, code string) bool {
	var said refusal
	return errors.As(err, &said) && said.code == code
}

// oursToMend keeps a refusal of the service from looking like one of the visitor, who has neither
// credentials nor a session here.
func oursToMend(err error) error {
	if err == nil || store.HasCode(err, CodeRateLimited) || store.HasCode(err, CodeUnavailable) {
		return err
	}
	return unavailable(err)
}
