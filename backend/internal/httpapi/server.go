// Package httpapi exposes the use cases of an organizer and of a raffle over HTTP. It checks the form of what
// arrives and translates what the service answers; it decides no business rule.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/raffles"
	"github.com/liboxapp/libox/backend/internal/signup"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	traceHeader = "X-Trace-Id"

	maxBodyBytes   = 64 << 10
	maxNameRunes   = 120
	maxReasonRunes = 2000
)

type server struct {
	auth    Auth
	signUp  SignUp
	service clients.Service
	raffles raffles.Service
	people  []localenv.Person
	test    testAccess
	logger  *slog.Logger
}

// testAccess is what everybody signs in with in local. It is public, and good for nothing else.
type testAccess struct {
	Password string `json:"password"`
	Code     string `json:"code"`
}

// New builds the handler of the whole service. Without a sign-up, its routes do not exist.
func New(access Auth, signUp SignUp, service clients.Service, raffleService raffles.Service, fixtures localenv.Fixtures, logger *slog.Logger) http.Handler {
	s := &server{auth: access, signUp: signUp, service: service, raffles: raffleService, people: fixtures.People,
		test: testAccess{fixtures.TestPassword, fixtures.TestCode}, logger: logger}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.handle(http.StatusOK, s.health))
	mux.HandleFunc("GET /api/v2/clients", s.handle(http.StatusOK, s.listClients))
	mux.HandleFunc("POST /api/v2/clients", s.handle(http.StatusCreated, s.createClient))
	mux.HandleFunc("GET /api/v2/clients/{id}", s.handle(http.StatusOK, s.getClient))
	mux.HandleFunc("POST /api/v2/clients/{id}/kyb", s.handle(http.StatusAccepted, s.submitKYB))
	mux.HandleFunc("POST /api/v2/clients/{id}/kyb/decisions", s.handle(http.StatusCreated, s.decideKYB))
	mux.HandleFunc("POST /api/v2/clients/{id}/activation", s.handle(http.StatusOK, s.activateClient))
	mux.HandleFunc("GET /api/v2/local/people", s.handle(http.StatusOK, s.listPeople))
	mux.HandleFunc("POST /api/v2/local/identity-verifications", s.handle(http.StatusOK, s.verifyIdentity))
	s.authRoutes(mux)
	if signUp != nil {
		s.signUpRoutes(mux)
	}
	s.raffleRoutes(mux)
	s.raffleReads(mux)
	s.purchaseReads(mux)
	mux.HandleFunc("/", s.handle(http.StatusOK, s.notFound))
	return s.withTrace(mux)
}

// --- plumbing ---------------------------------------------------------------------------

type traceKey struct{}

func traceOf(r *http.Request) string {
	trace, _ := r.Context().Value(traceKey{}).(string)
	return trace
}

// withTrace gives every request its trace id, limits its body and survives its panics.
func (s *server) withTrace(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		trace := r.Header.Get(traceHeader)
		if !store.IsUUID(trace) {
			trace = store.NewID()
		}
		r = r.WithContext(context.WithValue(r.Context(), traceKey{}, trace))
		r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
		// A page of another site can point its own name at this machine. Its Host gives it away.
		if !localenv.IsLoopbackHost((&url.URL{Host: r.Host}).Hostname()) {
			http.Error(w, "this service only answers to localhost", http.StatusMisdirectedRequest)
			return
		}
		w.Header().Set(traceHeader, trace)
		w.Header().Set("Cache-Control", "no-store")
		defer func() {
			if reason := recover(); reason != nil {
				s.writeError(w, r, fmt.Errorf("panic: %v\n%s", reason, debug.Stack()))
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// handle writes what an endpoint returns: its body with the given status, or its error.
func (s *server) handle(status int, endpoint func(*http.Request) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := endpoint(r)
		if err != nil {
			s.writeError(w, r, err)
			return
		}
		s.writeJSON(w, r, status, body)
	}
}

func (s *server) writeError(w http.ResponseWriter, r *http.Request, err error) {
	type detail struct {
		Code    string `json:"code"`
		Message string `json:"message"`
		TraceID string `json:"trace_id"`
	}
	result := failureOf(err)
	level := slog.LevelInfo
	if result.status == http.StatusInternalServerError || result.code == codeCatalogIncomplete ||
		result.code == auth.CodeUnavailable || result.code == signup.CodeNoEffectiveVersion {
		level = slog.LevelError
	}
	if result.status == http.StatusUnauthorized {
		w.Header().Set("WWW-Authenticate", "Bearer")
	}
	var soon *signup.TooSoon
	if errors.As(err, &soon) {
		w.Header().Set("Retry-After", strconv.Itoa(int(soon.After.Seconds())))
	}
	s.logger.Log(r.Context(), level, "request rejected", "trace_id", traceOf(r), "code", result.code,
		"status", result.status, "method", r.Method, "path", r.URL.Path, "cause", err.Error())
	s.writeJSON(w, r, result.status, map[string]detail{"error": {result.code, result.message, traceOf(r)}})
}

func (s *server) writeJSON(w http.ResponseWriter, r *http.Request, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		s.logger.Warn("response not written", "trace_id", traceOf(r), "cause", err.Error())
	}
}

// --- input ------------------------------------------------------------------------------

// actorAndID reads who acts and the id of the path, in that order.
func (s *server) actorAndID(r *http.Request) (clients.Actor, string, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return clients.Actor{}, "", err
	}
	id, err := idOf(r)
	return actor, id, err
}

func idOf(r *http.Request) (string, error) {
	id := r.PathValue("id")
	if !store.IsUUID(id) {
		return "", &clients.Error{Code: codeNotFound}
	}
	return id, nil
}

// decode reads one JSON object with no unknown fields and nothing after it.
func decode(r *http.Request, into any) error { return decodeFrom(r.Body, into) }

func decodeFrom(body io.Reader, into any) error {
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(into); err != nil {
		return &invalidRequest{unreadableMessage, err}
	}
	if _, err := decoder.Token(); !errors.Is(err, io.EOF) {
		return &invalidRequest{unreadableMessage, errors.New("there is something after the JSON object")}
	}
	return nil
}

func invalid(message string) error { return &invalidRequest{message: message} }

// isHidden tells the characters that Unicode defines as not drawn, as a line break or as a change in
// how the rest reads, and the ones without a drawing of their own.
func isHidden(r rune) bool {
	return unicode.In(r, unicode.Cc, unicode.Cf, unicode.Co, unicode.Zl, unicode.Zp,
		unicode.Other_Default_Ignorable_Code_Point, unicode.Variation_Selector) ||
		r == '\u2800' // the blank Braille pattern, a symbol like the others for Unicode
}

func hasHidden(name string) bool {
	var previous rune
	for _, r := range name {
		// The keyboard of a phone writes many emoji as a symbol and the selector that colours it.
		if isHidden(r) && !(r == '\ufe0f' && unicode.IsSymbol(previous)) {
			return true
		}
		previous = r
	}
	return false
}

func isVisible(r rune) bool {
	return !isHidden(r) && !unicode.IsSpace(r) && !unicode.IsMark(r)
}

func cleanName(name string) (string, error) {
	name = strings.TrimSpace(name)
	switch {
	case !strings.ContainsFunc(name, isVisible):
		return "", invalid("Escribe el nombre comercial.")
	case utf8.RuneCountInString(name) > maxNameRunes:
		return "", invalid("El nombre comercial admite hasta 120 caracteres. Acórtalo.")
	case hasHidden(name):
		return "", invalid("El nombre comercial tiene caracteres que no se admiten. Escríbelo de nuevo.")
	}
	return name, nil
}

// cleanReason leaves the minimum length to the database.
func cleanReason(reason string) (string, error) {
	reason = strings.TrimSpace(reason)
	switch {
	case reason == "":
		return "", invalid("Escribe el motivo.")
	case utf8.RuneCountInString(reason) > maxReasonRunes:
		return "", invalid("El motivo admite hasta 2000 caracteres. Acórtalo.")
	case strings.ContainsRune(reason, 0): // PostgreSQL cannot store it
		return "", invalid("El motivo tiene caracteres que no se admiten. Escríbelo de nuevo.")
	}
	return reason, nil
}

// checkDate accepts a calendar date. Whether it is in the future is up to the database.
func checkDate(date string) error {
	parsed, err := time.Parse(time.DateOnly, date)
	if err != nil || parsed.Year() < 1 { // PostgreSQL has no year zero
		return &invalidRequest{"Escribe una fecha de vencimiento válida.", err}
	}
	return nil
}

// --- endpoints --------------------------------------------------------------------------

type clientBody struct {
	ID          string  `json:"client_id"`
	DisplayName string  `json:"display_name"`
	Kind        string  `json:"kind"`
	Market      string  `json:"market"`
	Status      string  `json:"status"`
	KYBStatus   *string `json:"kyb_status"`
}

type kybBody struct {
	ID      string `json:"verification_id"`
	Status  string `json:"status"`
	TraceID string `json:"trace_id"`
}

func (s *server) health(*http.Request) (any, error) {
	return map[string]string{"status": "ok"}, nil
}

func (s *server) notFound(*http.Request) (any, error) {
	return nil, &clients.Error{Code: codeNotFound}
}

func (s *server) listClients(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	found, err := s.service.List(r.Context(), actor)
	if err != nil {
		return nil, err
	}
	items := make([]clientBody, 0, len(found))
	for _, client := range found {
		items = append(items, clientBody(client))
	}
	return map[string][]clientBody{"clients": items}, nil
}

func (s *server) getClient(r *http.Request) (any, error) {
	actor, id, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	client, err := s.service.Get(r.Context(), actor, id)
	if err != nil {
		return nil, err
	}
	return struct {
		clientBody
		TraceID string `json:"trace_id"`
	}{clientBody(client), traceOf(r)}, nil
}

func (s *server) createClient(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Kind        string `json:"kind"`
		DisplayName string `json:"display_name"`
		Market      string `json:"market"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if input.Kind != "NATURAL" {
		return nil, invalid("Por ahora solo se dan de alta personas naturales.")
	}
	if input.Market != "PE" {
		return nil, invalid("Por ahora solo se dan de alta organizadores de Perú.")
	}
	name, err := cleanName(input.DisplayName)
	if err != nil {
		return nil, err
	}
	client, err := s.service.Create(r.Context(), actor, traceOf(r), name)
	if err != nil {
		return nil, err
	}
	return struct {
		ID          string `json:"client_id"`
		DisplayName string `json:"display_name"`
		Status      string `json:"status"`
		TraceID     string `json:"trace_id"`
	}{client.ID, client.DisplayName, client.Status, traceOf(r)}, nil
}

func (s *server) submitKYB(r *http.Request) (any, error) {
	actor, id, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	kyb, err := s.service.SubmitKYB(r.Context(), actor, traceOf(r), id)
	if err != nil {
		return nil, err
	}
	return kybBody{kyb.ID, kyb.Status, traceOf(r)}, nil
}

func (s *server) decideKYB(r *http.Request) (any, error) {
	actor, id, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Outcome   string `json:"outcome"`
		Reason    string `json:"reason"`
		ExpiresOn string `json:"expires_on"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if input.Outcome != "APPROVED" {
		return nil, invalid("Por ahora un expediente solo se puede aprobar.")
	}
	reason, err := cleanReason(input.Reason)
	if err != nil {
		return nil, err
	}
	if err := checkDate(input.ExpiresOn); err != nil {
		return nil, err
	}
	kyb, err := s.service.ApproveKYB(r.Context(), actor, traceOf(r), id, reason, input.ExpiresOn)
	if err != nil {
		return nil, err
	}
	return kybBody{kyb.ID, kyb.Status, traceOf(r)}, nil
}

func (s *server) activateClient(r *http.Request) (any, error) {
	actor, id, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Reason string `json:"reason"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	reason, err := cleanReason(input.Reason)
	if err != nil {
		return nil, err
	}
	status, err := s.service.Activate(r.Context(), actor, traceOf(r), id, reason)
	if err != nil {
		return nil, err
	}
	return struct {
		ID      string `json:"client_id"`
		Status  string `json:"status"`
		TraceID string `json:"trace_id"`
	}{id, status, traceOf(r)}, nil
}

// listPeople gives the accounts of the seed and what they sign in with, for the page that asks for it.
func (s *server) listPeople(*http.Request) (any, error) {
	type personBody struct {
		Name  string `json:"name"`
		Role  string `json:"role"`
		Email string `json:"email"`
		Staff bool   `json:"staff"`
	}
	items := make([]personBody, 0, len(s.people))
	for _, person := range s.people {
		items = append(items, personBody{person.Name, person.Role, person.Email, person.Subrole != nil})
	}
	return struct {
		People []personBody `json:"people"`
		testAccess
	}{items, s.test}, nil
}

func (s *server) verifyIdentity(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Result string `json:"result"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	if input.Result != "PASS" && input.Result != "FAIL" {
		return nil, invalid("Elige si la verificación pasa o no pasa.")
	}
	verified, err := s.service.VerifyIdentity(r.Context(), actor, traceOf(r), input.Result)
	if store.HasCode(err, codeIdentityRequired) {
		// Here it means that the account has no document, and nothing of ours can write it yet.
		return nil, &retold{failure{http.StatusForbidden, codeIdentityRequired, "Las cuentas nuevas todavía no pueden verificar su identidad. " +
			"Para seguir la prueba, ingresa con una cuenta de ensayo."}, err}
	}
	if err != nil {
		return nil, err
	}
	return struct {
		Verified bool   `json:"verified"`
		TraceID  string `json:"trace_id"`
	}{verified, traceOf(r)}, nil
}
