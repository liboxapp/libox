package auth

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/liboxapp/libox/backend/internal/store"
)

// Reasons to close a session, from the closed list of the database.
const (
	reasonLogout = "LOGOUT"
	reasonReuse  = "TOKEN_REUSE"

	cleanupTimeout = 5 * time.Second
)

// Session is what the database knows about a session that is open.
type Session struct {
	Actor store.Actor
	// NeedsCode is a session of the staff that has only shown a password. It lets nobody act yet, so
	// it does not say who.
	NeedsCode bool
}

// Sessions is the table of sessions. Its rules are the database's: who may open one, when it is
// over and which subroles are in force.
type Sessions interface {
	Open(ctx context.Context, trace string, token Token) error
	Check(ctx context.Context, trace string, token Token, passive bool) (Session, error)
	Close(ctx context.Context, trace string, token Token, reason string) error
}

// Grant is a pair of tokens and what the access token says.
type Grant struct {
	AccessToken  string
	RefreshToken string
	Token        Token
}

// Service signs people in and tells who is behind each request.
type Service struct {
	provider provider
	verifier *Verifier
	sessions Sessions
	logger   *slog.Logger
}

// New builds the service over the provider at the url, whose tokens are signed as the issuer.
func New(url, issuer string, client *http.Client, sessions Sessions, logger *slog.Logger) *Service {
	return &Service{
		provider: provider{url: url, client: client},
		verifier: &Verifier{Issuer: issuer, Keys: NewKeys(url+"/.well-known/jwks.json", client), Now: time.Now},
		sessions: sessions,
		logger:   logger,
	}
}

// SignIn opens a session. An account that the database refuses gets the answer of a wrong password:
// any other would tell that it exists.
func (s *Service) SignIn(ctx context.Context, trace, email, password string) (Grant, error) {
	grant, err := s.granted(ctx)(s.provider.signIn(ctx, email, password))
	if err != nil {
		return Grant{}, err
	}
	if err := s.sessions.Open(ctx, trace, grant.Token); err != nil {
		s.endAtProvider(ctx, trace, grant.AccessToken)
		var rejection *store.Error
		if errors.As(err, &rejection) {
			s.logger.Info("account refused", "trace_id", trace, "code", rejection.Code, "auth_subject", grant.Token.Subject)
			return Grant{}, &store.Error{Code: CodeInvalidCredentials, Cause: err}
		}
		return Grant{}, err
	}
	return grant, nil
}

// Authenticate tells who sends a request, and counts it as activity. The contract has a passive
// request, the one that asks how an order goes; this service does not serve it yet.
func (s *Service) Authenticate(ctx context.Context, trace, access string) (store.Actor, error) {
	session, err := s.session(ctx, trace, access)
	if err != nil {
		return store.Actor{}, err
	}
	if session.NeedsCode {
		return store.Actor{}, &store.Error{Code: CodeCodeRequired}
	}
	return session.Actor, nil
}

// Factors are the second factors of whoever sends the request. The code may still be missing.
func (s *Service) Factors(ctx context.Context, trace, access string) ([]Factor, error) {
	if _, err := s.session(ctx, trace, access); err != nil {
		return nil, err
	}
	return s.provider.factors(ctx, access)
}

// VerifyCode raises the session with a second factor.
func (s *Service) VerifyCode(ctx context.Context, trace, access, factorID, code string) (Grant, error) {
	if _, err := s.session(ctx, trace, access); err != nil {
		return Grant{}, err
	}
	grant, err := s.granted(ctx)(s.provider.verifyCode(ctx, access, factorID, code))
	if err != nil {
		return Grant{}, err
	}
	if _, err := s.check(ctx, trace, grant.AccessToken, grant.Token, false); err != nil {
		return Grant{}, err
	}
	return grant, nil
}

// Refresh renews the tokens of a session that is still open. The access token, good or expired, is
// optional: it names the session to close when the provider tells a reuse.
func (s *Service) Refresh(ctx context.Context, trace, refresh, access string) (Grant, error) {
	grant, err := s.granted(ctx)(s.provider.refresh(ctx, refresh))
	if store.HasCode(err, CodeReuse) {
		if token, unknown := s.verifier.Identify(ctx, access); unknown == nil {
			s.closeReused(ctx, trace, token)
		} else {
			s.logger.Warn("a token was reused and nothing names its session", "trace_id", trace)
		}
	}
	if err != nil {
		return Grant{}, err
	}
	if _, err := s.check(ctx, trace, grant.AccessToken, grant.Token, true); err != nil {
		return Grant{}, err
	}
	return grant, nil
}

// SignOut closes the session of the token, expired or not. The database goes first: with its session
// closed nobody gets in, whatever happens to the provider's.
func (s *Service) SignOut(ctx context.Context, trace, access string) error {
	token, err := s.verifier.Identify(ctx, access)
	if err != nil {
		return coded(err)
	}
	if err := s.sessions.Close(ctx, trace, token, reasonLogout); err != nil {
		return err
	}
	s.endAtProvider(ctx, trace, access)
	return nil
}

func (s *Service) session(ctx context.Context, trace, access string) (Session, error) {
	token, err := s.verifier.Verify(ctx, access)
	if err != nil {
		return Session{}, coded(err)
	}
	return s.check(ctx, trace, access, token, false)
}

// check asks the database for the session of a good token. One that is over there ends at the
// provider too, or its tokens would go on being renewed.
func (s *Service) check(ctx context.Context, trace, access string, token Token, passive bool) (Session, error) {
	session, err := s.sessions.Check(ctx, trace, token, passive)
	if store.HasCode(err, CodeExpired) {
		s.endAtProvider(ctx, trace, access)
	}
	return session, err
}

// closeReused closes a session whose tokens somebody else may have, though the request is gone. The
// second try is for a failure that passes. The last one leaves no risk event: what matters most is that
// nobody goes on using the session.
func (s *Service) closeReused(ctx context.Context, trace string, token Token) {
	for _, reason := range []string{reasonReuse, reasonReuse, reasonLogout} {
		err := s.closeAnyway(ctx, trace, token, reason)
		if err == nil {
			return
		}
		s.logger.Error("a token was reused and its session was not closed", "trace_id", trace, "reason", reason,
			"auth_subject", token.Subject, "session_id", token.SessionID, "cause", err.Error())
	}
}

// closeAnyway has its own time, which neither the request nor an earlier try can use up.
func (s *Service) closeAnyway(ctx context.Context, trace string, token Token, reason string) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), cleanupTimeout)
	defer cancel()
	return s.sessions.Close(ctx, trace, token, reason)
}

// granted reads the token that the provider just signed.
func (s *Service) granted(ctx context.Context) func(pair, error) (Grant, error) {
	return func(got pair, err error) (Grant, error) {
		if err != nil {
			return Grant{}, err
		}
		token, err := s.verifier.Verify(ctx, got.AccessToken)
		if err != nil {
			return Grant{}, unavailable(err) // it signed something that this service cannot read
		}
		return Grant{got.AccessToken, got.RefreshToken, token}, nil
	}
}

// endAtProvider ends the session there. The request may be gone by now, and it is ended anyway.
func (s *Service) endAtProvider(ctx context.Context, trace, access string) {
	endAtProvider(ctx, &s.provider, s.logger, trace, access)
}

func endAtProvider(ctx context.Context, p *provider, logger *slog.Logger, trace, access string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), cleanupTimeout)
	defer cancel()
	if err := p.signOut(ctx, access); err != nil {
		logger.Warn("the provider did not end the session", "trace_id", trace, "cause", err.Error())
	}
}

func coded(err error) error {
	if errors.Is(err, ErrInvalidToken) {
		return &store.Error{Code: CodeExpired, Cause: err}
	}
	return unavailable(err)
}
