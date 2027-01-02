package httpapi

import (
	"context"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	maxEmailRunes    = 254
	maxPasswordRunes = 128  // the one of the contract
	maxTokenBytes    = 8192 // the one of the contract
	accessSeconds    = 900  // the one of the contract, set in the provider
)

var codePattern = regexp.MustCompile(`\A[0-9]{6}\z`)

// Auth signs people in and tells who sends each request.
type Auth interface {
	SignIn(ctx context.Context, trace, email, password string) (auth.Grant, error)
	Refresh(ctx context.Context, trace, refresh, access string) (auth.Grant, error)
	Factors(ctx context.Context, trace, access string) ([]auth.Factor, error)
	VerifyCode(ctx context.Context, trace, access, factorID, code string) (auth.Grant, error)
	SignOut(ctx context.Context, trace, access string) error
	Authenticate(ctx context.Context, trace, access string) (store.Actor, error)
}

func (s *server) authRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v2/auth/login", s.handle(http.StatusOK, s.signIn))
	mux.HandleFunc("POST /api/v2/auth/refresh", s.handle(http.StatusOK, s.refresh))
	mux.HandleFunc("GET /api/v2/auth/mfa/factors", s.handle(http.StatusOK, s.listFactors))
	mux.HandleFunc("POST /api/v2/auth/mfa/challenge", s.handle(http.StatusOK, s.verifyCode))
	mux.HandleFunc("POST /api/v2/auth/sessions/revoke", s.handle(http.StatusOK, s.signOut))
	mux.HandleFunc("GET /api/v2/auth/session", s.handle(http.StatusOK, s.getSession))
}

// bearerOf is the only place a token comes from: never a cookie, never the address.
func bearerOf(r *http.Request) string {
	scheme, token, _ := strings.Cut(r.Header.Get("Authorization"), " ")
	if !strings.EqualFold(scheme, "Bearer") {
		return ""
	}
	return token
}

func (s *server) actorOf(r *http.Request) (clients.Actor, error) {
	return s.auth.Authenticate(r.Context(), traceOf(r), bearerOf(r))
}

type grantBody struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	TokenType    string `json:"token_type"`
	ExpiresIn    int    `json:"expires_in"`
	SessionID    string `json:"session_id"`
	AAL          string `json:"aal"`
	TraceID      string `json:"trace_id"`
}

func grantOf(r *http.Request, grant auth.Grant, err error) (any, error) {
	if err != nil {
		return nil, err
	}
	return grantBody{grant.AccessToken, grant.RefreshToken, "Bearer", accessSeconds, grant.Token.SessionID, grant.Token.AAL, traceOf(r)}, nil
}

func (s *server) signIn(r *http.Request) (any, error) {
	var input struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if strings.TrimSpace(input.Email) == "" || input.Password == "" {
		return nil, invalid("Escribe tu correo y tu contraseña.")
	}
	if utf8.RuneCountInString(input.Email) > maxEmailRunes || utf8.RuneCountInString(input.Password) > maxPasswordRunes {
		return nil, &clients.Error{Code: auth.CodeInvalidCredentials}
	}
	grant, err := s.auth.SignIn(r.Context(), traceOf(r), input.Email, input.Password)
	return grantOf(r, grant, err)
}

// refresh takes the old access token too, if it comes: it names the session when the provider tells
// that a token was used twice.
func (s *server) refresh(r *http.Request) (any, error) {
	var input struct {
		RefreshToken string `json:"refresh_token"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if input.RefreshToken == "" || len(input.RefreshToken) > maxTokenBytes {
		return nil, invalid(unreadableMessage)
	}
	grant, err := s.auth.Refresh(r.Context(), traceOf(r), input.RefreshToken, bearerOf(r))
	return grantOf(r, grant, err)
}

func (s *server) listFactors(r *http.Request) (any, error) {
	type factorBody struct {
		ID        string `json:"factor_id"`
		Kind      string `json:"factor_kind"`
		Status    string `json:"status"`
		CreatedAt string `json:"created_at"`
	}
	found, err := s.auth.Factors(r.Context(), traceOf(r), bearerOf(r))
	if err != nil {
		return nil, err
	}
	items := make([]factorBody, 0, len(found))
	for _, factor := range found {
		items = append(items, factorBody(factor))
	}
	return struct {
		Items   []factorBody `json:"items"`
		TraceID string       `json:"trace_id"`
	}{items, traceOf(r)}, nil
}

func (s *server) verifyCode(r *http.Request) (any, error) {
	var input struct {
		FactorID string `json:"factor_id"`
		Code     string `json:"code"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if !store.IsUUID(input.FactorID) {
		return nil, invalid(unreadableMessage)
	}
	if !codePattern.MatchString(input.Code) {
		return nil, invalid("El código tiene seis cifras.")
	}
	grant, err := s.auth.VerifyCode(r.Context(), traceOf(r), bearerOf(r), input.FactorID, input.Code)
	return grantOf(r, grant, err)
}

func (s *server) signOut(r *http.Request) (any, error) {
	var input struct {
		Scope string `json:"scope"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if input.Scope != "CURRENT" {
		return nil, invalid("Por ahora solo se puede cerrar esta sesión.")
	}
	if err := s.auth.SignOut(r.Context(), traceOf(r), bearerOf(r)); err != nil {
		return nil, err
	}
	return struct {
		Scope   string `json:"scope"`
		Status  string `json:"status"`
		TraceID string `json:"trace_id"`
	}{input.Scope, "REVOKED", traceOf(r)}, nil
}

// unnamed is how the header calls whoever signed up, who is not in the fixtures.
const unnamed = "Tu cuenta"

// getSession is not in the contract. The name and the role are the fixtures': no table has them yet.
func (s *server) getSession(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	verified, err := s.service.Verified(r.Context(), []string{actor.ID})
	if err != nil {
		return nil, err
	}
	body := struct {
		ID       string `json:"user_id"`
		Name     string `json:"name"`
		Role     string `json:"role"`
		Staff    bool   `json:"staff"`
		Verified bool   `json:"verified"`
		TraceID  string `json:"trace_id"`
	}{ID: actor.ID, Name: unnamed, Staff: actor.IsStaff(), Verified: verified[actor.ID], TraceID: traceOf(r)}
	for _, person := range s.people {
		if person.ID == actor.ID {
			body.Name, body.Role = person.Name, person.Role
		}
	}
	return body, nil
}
