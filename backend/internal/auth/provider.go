package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/liboxapp/libox/backend/internal/store"
)

// The codes of L3 V27, plus the one for a provider that does not answer.
const (
	CodeInvalidCredentials = "ERR_AUTH_INVALID_CREDENTIALS"
	CodeCodeRequired       = "ERR_AUTH_MFA_REQUIRED"
	CodeExpired            = "ERR_AUTH_TOKEN_EXPIRED"
	CodeReuse              = "ERR_AUTH_TOKEN_REUSE"
	CodeRateLimited        = "ERR_AUTH_RATE_LIMITED"
	CodeUnavailable        = "ERR_AUTH_UNAVAILABLE"
)

const maxAnswerBytes = 64 << 10

// translations of the error codes of Supabase Auth. Any other refusal says nothing of the session: taking
// it for one that is over would sign out whoever renewed it twice at once.
var translations = map[string]string{
	"invalid_credentials":        CodeInvalidCredentials,
	"validation_failed":          CodeInvalidCredentials,
	"email_not_confirmed":        CodeInvalidCredentials,
	"user_banned":                CodeInvalidCredentials,
	"mfa_verification_failed":    CodeInvalidCredentials,
	"mfa_challenge_expired":      CodeInvalidCredentials,
	"mfa_factor_not_found":       store.CodeNotFound,
	"refresh_token_already_used": CodeReuse,
	"refresh_token_not_found":    CodeExpired,
	"session_not_found":          CodeExpired,
	"session_expired":            CodeExpired,
	"user_not_found":             CodeExpired,
	"bad_jwt":                    CodeExpired,
	"no_authorization":           CodeExpired,
}

// Factor is a second factor of somebody, as the contract shows it.
type Factor struct {
	ID        string
	Kind      string
	Status    string
	CreatedAt string
}

type pair struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
}

// provider talks to Supabase Auth. Its errors never carry a password, a token or an email.
type provider struct {
	url    string
	client *http.Client
}

func (p *provider) signIn(ctx context.Context, email, password string) (pair, error) {
	return p.pair(ctx, "/token?grant_type=password", "", map[string]string{
		"email": strings.ToLower(strings.TrimSpace(email)), "password": password,
	})
}

func (p *provider) refresh(ctx context.Context, token string) (pair, error) {
	return p.pair(ctx, "/token?grant_type=refresh_token", "", map[string]string{"refresh_token": token})
}

func (p *provider) factors(ctx context.Context, access string) ([]Factor, error) {
	var user struct {
		Factors []struct {
			ID        string `json:"id"`
			Kind      string `json:"factor_type"`
			Status    string `json:"status"`
			CreatedAt string `json:"created_at"`
		} `json:"factors"`
	}
	if err := p.call(ctx, http.MethodGet, "/user", access, nil, &user); err != nil {
		return nil, err
	}
	found := []Factor{}
	for _, factor := range user.Factors {
		if factor.Kind == "totp" { // the only kind of the contract
			found = append(found, Factor{factor.ID, "TOTP", strings.ToUpper(factor.Status), factor.CreatedAt})
		}
	}
	return found, nil
}

func (p *provider) verifyCode(ctx context.Context, access, factorID, code string) (pair, error) {
	path := "/factors/" + url.PathEscape(factorID)
	var challenge struct {
		ID string `json:"id"`
	}
	if err := p.call(ctx, http.MethodPost, path+"/challenge", access, map[string]string{}, &challenge); err != nil {
		return pair{}, err
	}
	return p.pair(ctx, path+"/verify", access, map[string]string{"challenge_id": challenge.ID, "code": code})
}

// signOut ends the session of the token. One that is over already is no trouble; a token that the
// provider does not take is, because its session goes on.
func (p *provider) signOut(ctx context.Context, access string) error {
	err := p.call(ctx, http.MethodPost, "/logout?scope=local", access, map[string]string{}, nil)
	var said refusal
	if errors.As(err, &said) && (said.code == "session_not_found" || said.code == "session_expired") {
		return nil
	}
	return err
}

// refusal is a call that the provider did not accept, and its code if it gave one.
type refusal struct {
	status int
	code   string
}

func (r refusal) Error() string { return fmt.Sprintf("the provider answered %d %q", r.status, r.code) }

func (p *provider) pair(ctx context.Context, path, access string, body map[string]string) (pair, error) {
	var got pair
	if err := p.call(ctx, http.MethodPost, path, access, body, &got); err != nil {
		return pair{}, err
	}
	if got.AccessToken == "" || got.RefreshToken == "" {
		return pair{}, unavailable(errors.New("it gave no tokens"))
	}
	return got, nil
}

func (p *provider) call(ctx context.Context, method, path, access string, body map[string]string, into any) error {
	var content io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		content = bytes.NewReader(encoded)
	}
	request, err := http.NewRequestWithContext(ctx, method, p.url+path, content)
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	if access != "" {
		request.Header.Set("Authorization", "Bearer "+access)
	}
	response, err := p.client.Do(request)
	if err != nil {
		return unavailable(err)
	}
	defer response.Body.Close()
	answer := json.NewDecoder(io.LimitReader(response.Body, maxAnswerBytes))
	switch {
	case response.StatusCode == http.StatusTooManyRequests:
		return &store.Error{Code: CodeRateLimited}
	case response.StatusCode >= http.StatusInternalServerError:
		return unavailable(fmt.Errorf("it answered %d", response.StatusCode))
	case response.StatusCode >= http.StatusBadRequest:
		var said struct {
			Code string `json:"error_code"`
		}
		answer.Decode(&said) // it may have no code
		cause := refusal{response.StatusCode, said.Code}
		if code := translations[said.Code]; code != "" {
			return &store.Error{Code: code, Cause: cause}
		}
		return unavailable(cause)
	case into == nil:
		return nil
	}
	if err := answer.Decode(into); err != nil {
		return unavailable(err)
	}
	return nil
}

func unavailable(cause error) error {
	return &store.Error{Code: CodeUnavailable, Cause: fmt.Errorf("%w: %w", ErrUnavailable, cause)}
}
