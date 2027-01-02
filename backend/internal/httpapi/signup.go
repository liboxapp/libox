package httpapi

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/netip"
	"time"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/signup"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	// The web is the only one that calls, and it says here who it calls for.
	addressHeader = "X-Forwarded-For"

	maxDocuments = 20 // the one of the contract

	// minAnswer is auth.register.min_response_ms (L3 V27 §8.2).
	minAnswer = time.Second
)

// SignUp creates accounts.
type SignUp interface {
	Requirements(ctx context.Context) (signup.Requirements, error)
	Register(ctx context.Context, trace string, in signup.Input) (string, error)
	Confirm(ctx context.Context, trace, challengeID, code string) error
	Resend(ctx context.Context, trace, challengeID string) error
}

// The contract has neither the route for the requirements nor the one for another code.
func (s *server) signUpRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v2/auth/register/requirements", s.handle(http.StatusOK, s.registerRequirements))
	mux.HandleFunc("POST /api/v2/auth/register", s.handle(http.StatusAccepted, unhurried(s.register)))
	mux.HandleFunc("POST /api/v2/auth/verify-contact", s.handle(http.StatusOK, unhurried(s.verifyContact)))
	mux.HandleFunc("POST /api/v2/auth/resend-contact", s.handle(http.StatusAccepted, unhurried(s.resendContact)))
}

// unhurried answers a floor after the request came, and no sooner: an email that has an account takes
// less work than one that has none, and the clock would tell.
func unhurried(endpoint func(*http.Request) (any, error)) func(*http.Request) (any, error) {
	return func(r *http.Request) (any, error) {
		floor := time.NewTimer(minAnswer)
		defer floor.Stop()
		body, err := endpoint(r)
		select {
		case <-floor.C:
		case <-r.Context().Done():
		}
		return body, err
	}
}

// retold is a rejection that a visitor without an account is told in another way than the rest.
type retold struct {
	failure
	cause error
}

func (e *retold) Error() string { return e.cause.Error() }
func (e *retold) Unwrap() error { return e.cause }

var (
	documentChanged = rule{http.StatusUnprocessableEntity, "Los documentos cambiaron mientras rellenabas el formulario. Acéptalos otra vez."}

	// signUpRules go before the rules of every route. The statuses are the ones of the contract.
	signUpRules = map[string]rule{
		auth.CodeInvalidCredentials:     {http.StatusUnauthorized, "No pudimos confirmar tu correo con ese código. Inténtalo otra vez o pide otro."},
		signup.CodeUnderage:             {http.StatusForbidden, "Debes ser mayor de edad para usar Libox."},
		signup.CodeNoEffectiveVersion:   {http.StatusServiceUnavailable, "Ahora mismo no se pueden crear cuentas. Inténtalo más tarde."},
		"ERR_LEGAL_ACCEPTANCE_REQUIRED": {http.StatusUnprocessableEntity, "Para crear tu cuenta tienes que aceptar los documentos."},
		"ERR_LEGAL_EVIDENCE_MISMATCH":   documentChanged,
		"ERR_LEGAL_NOT_EFFECTIVE":       documentChanged,
	}
)

// wrongInputs are what a visitor can write wrong, and how to mend it.
var wrongInputs = []struct {
	err     error
	message string
}{
	{pii.ErrBadEmail, "Escribe un correo válido, como nombre@correo.com."},
	{signup.ErrTestEmailsOnly, "Este es un entorno de pruebas. Usa un correo inventado que termine en @libox.test."},
	{pii.ErrBadPhone, "Escribe un celular válido, con el código del país."},
	{signup.ErrBadPassword, "Usa una contraseña de 12 a 72 caracteres. Las tildes y los emojis cuentan por más de uno."},
	{signup.ErrBadBirthDate, "Escribe una fecha de nacimiento válida."},
}

// waitOf tells a wait in whole minutes, and never a shorter one than it is.
func waitOf(after time.Duration) string {
	if after <= time.Minute {
		return "un minuto"
	}
	return fmt.Sprintf("%.0f minutos", math.Ceil(after.Minutes()))
}

func signUpError(err error) error {
	for _, wrong := range wrongInputs {
		if errors.Is(err, wrong.err) {
			return &invalidRequest{wrong.message, err}
		}
	}
	var soon *signup.TooSoon
	if errors.As(err, &soon) {
		message := "Espera " + waitOf(soon.After) + " e inténtalo otra vez."
		return &retold{failure{http.StatusTooManyRequests, auth.CodeRateLimited, message}, err}
	}
	var coded *store.Error
	if errors.As(err, &coded) {
		if found, ok := signUpRules[coded.Code]; ok {
			return &retold{failure{found.status, coded.Code, found.message}, err}
		}
	}
	return err
}

func (s *server) registerRequirements(r *http.Request) (any, error) {
	type document struct {
		Code         string `json:"code"`
		Title        string `json:"title"`
		Version      int    `json:"version"`
		VersionID    string `json:"document_version_id"`
		EvidenceHash string `json:"evidence_hash"`
	}
	needed, err := s.signUp.Requirements(r.Context())
	if err != nil {
		return nil, signUpError(err)
	}
	documents := make([]document, len(needed.Documents))
	for i, d := range needed.Documents {
		documents[i] = document{d.Code, d.Title, d.Version, d.VersionID, d.BodyHash}
	}
	return map[string]any{"min_age_years": needed.MinAge, "market_timezone": needed.TimeZone, "documents": documents}, nil
}

func (s *server) register(r *http.Request) (any, error) {
	var input struct {
		Email     string `json:"email"`
		Password  string `json:"password"`
		Phone     string `json:"phone"`
		BirthDate string `json:"birth_date"`
		Accepted  []struct {
			VersionID    string `json:"document_version_id"`
			EvidenceHash string `json:"evidence_hash"`
		} `json:"accepted_documents"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if len(input.Accepted) == 0 || len(input.Accepted) > maxDocuments {
		return nil, invalid(signUpRules["ERR_LEGAL_ACCEPTANCE_REQUIRED"].message)
	}
	accepted := make([]signup.Acceptance, len(input.Accepted))
	for i, a := range input.Accepted {
		if !store.IsUUID(a.VersionID) || !hashPattern.MatchString(a.EvidenceHash) {
			return nil, invalid(unreadableMessage)
		}
		accepted[i] = signup.Acceptance{VersionID: a.VersionID, EvidenceHash: a.EvidenceHash}
	}
	challenge, err := s.signUp.Register(r.Context(), traceOf(r), signup.Input{Email: input.Email, Password: input.Password, Phone: input.Phone,
		BirthDate: input.BirthDate, Accepted: accepted, Address: visitorOf(r), UserAgent: r.UserAgent()})
	if err != nil {
		return nil, signUpError(err)
	}
	return map[string]string{"challenge_id": challenge, "message": "Si corresponde, recibirás instrucciones para continuar.",
		"trace_id": traceOf(r)}, nil
}

// visitorOf is the network address of who the web calls for, or that of the web if it does not say.
func visitorOf(r *http.Request) netip.Addr {
	if address, err := netip.ParseAddr(r.Header.Get(addressHeader)); err == nil {
		return address
	}
	caller, _ := netip.ParseAddrPort(r.RemoteAddr)
	return caller.Addr()
}

func (s *server) verifyContact(r *http.Request) (any, error) {
	var input struct {
		ChallengeID string `json:"challenge_id"`
		Token       string `json:"token"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if !store.IsUUID(input.ChallengeID) {
		return nil, invalid(unreadableMessage)
	}
	if !codePattern.MatchString(input.Token) {
		return nil, invalid("Escribe los 6 números del código.")
	}
	if err := s.signUp.Confirm(r.Context(), traceOf(r), input.ChallengeID, input.Token); err != nil {
		return nil, signUpError(err)
	}
	return map[string]string{"status": "VERIFIED", "trace_id": traceOf(r)}, nil
}

func (s *server) resendContact(r *http.Request) (any, error) {
	var input struct {
		ChallengeID string `json:"challenge_id"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if !store.IsUUID(input.ChallengeID) {
		return nil, invalid(unreadableMessage)
	}
	if err := s.signUp.Resend(r.Context(), traceOf(r), input.ChallengeID); err != nil {
		return nil, signUpError(err)
	}
	return map[string]string{"message": "Si corresponde, recibirás otro código.", "trace_id": traceOf(r)}, nil
}
