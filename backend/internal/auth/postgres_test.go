package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/dbtest"
	"github.com/liboxapp/libox/backend/internal/store"
)

// watch notes what reaches the database: the only way to see how a transaction ended.
type watch struct {
	said []string
	args []any // of the last query that had any
}

func (w *watch) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	w.said = append(w.said, data.SQL)
	if len(data.Args) > 0 {
		w.args = data.Args
	}
	return ctx
}

func (w *watch) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

type table struct {
	t     *testing.T
	pool  *pgxpool.Pool
	watch *watch
	log   *bytes.Buffer
	*Postgres
}

func newTable(t *testing.T) *table {
	t.Helper()
	config := dbtest.Open(t).Config()
	w := &watch{}
	config.ConnConfig.Tracer = w
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	log := &bytes.Buffer{}
	return &table{t, pool, w, log, NewPostgres(pool, testIssuer, slog.New(slog.NewJSONHandler(log, nil)))}
}

// token is one of a new session of the provider.
func (s *table) token(subject, aal string) Token {
	s.t.Helper()
	return Token{Subject: subject, SessionID: dbtest.UUID(s.t, s.pool), AAL: aal}
}

func (s *table) open(token Token) {
	s.t.Helper()
	if err := s.Open(s.t.Context(), testTrace, token); err != nil {
		s.t.Fatalf("Open: %v", err)
	}
}

func (s *table) wantCheck(what string, token Token, want Session) {
	s.t.Helper()
	if got, err := s.Check(s.t.Context(), testTrace, token, false); err != nil || got != want {
		s.t.Errorf("%s: %+v, %v, want %+v", what, got, err, want)
	}
}

func (s *table) wantNoSession(what string, token Token) {
	s.t.Helper()
	got, err := s.Check(s.t.Context(), testTrace, token, false)
	wantCode(s.t, what, err, CodeExpired)
	if got != (Session{}) {
		s.t.Errorf("%s: it got %+v", what, got)
	}
}

func TestASessionLastsUntilItIsClosed(t *testing.T) {
	s := newTable(t)
	id, subject := dbtest.NewAccount(t, s.pool)
	token := s.token(subject, AAL1)
	s.wantNoSession("before it is open", token)
	s.open(token)
	s.open(token) // an answer that was lost
	s.wantCheck("open", token, Session{Actor: store.Actor{ID: id}})

	if err := s.Close(t.Context(), testTrace, token, reasonLogout); err != nil {
		t.Fatal(err)
	}
	s.log.Reset() // of what closing it said
	s.wantNoSession("closed", token)
	if !strings.Contains(s.log.String(), `"reason":"LOGOUT"`) {
		t.Errorf("the log does not say why the session was over: %s", s.log)
	}
	wantCode(t, "open again", s.Open(t.Context(), testTrace, token), CodeExpired)
	if err := s.Close(t.Context(), testTrace, token, reasonLogout); err != nil {
		t.Errorf("close again: %v", err)
	}
	if got := dbtest.Count(t, `SELECT count(*) FROM app_sessions
	    WHERE provider_session_id = $1 AND user_id = $2 AND status = 'REVOKED' AND revoked_reason = 'LOGOUT'`, token.SessionID, id); got != 1 {
		t.Errorf("%d sessions closed on request, want 1", got)
	}
}

func TestNobodyUsesTheSessionOfAnother(t *testing.T) {
	s := newTable(t)
	_, subject := dbtest.NewAccount(t, s.pool)
	_, another := dbtest.NewAccount(t, s.pool)
	token := s.token(subject, AAL1)
	s.open(token)
	theirs := token
	theirs.Subject = another
	s.wantNoSession("the session of another", theirs)
	wantCode(t, "opening the session of another", s.Open(t.Context(), testTrace, theirs), CodeInvalidCredentials)
	if err := s.Close(t.Context(), testTrace, theirs, reasonLogout); err != nil {
		t.Errorf("closing the session of another: %v", err)
	}
	if _, err := s.Check(t.Context(), testTrace, token, false); err != nil {
		t.Errorf("another closed it: %v", err)
	}
}

func TestAStrangerOpensNoSession(t *testing.T) {
	s := newTable(t)
	token := s.token(dbtest.UUID(t, s.pool), AAL1)
	wantCode(t, "no such account", s.Open(t.Context(), testTrace, token), CodeInvalidCredentials)

	_, subject := dbtest.NewAccount(t, s.pool)
	elsewhere := NewPostgres(s.pool, "https://another.test", s.Logger)
	wantCode(t, "another provider", elsewhere.Open(t.Context(), testTrace, s.token(subject, AAL1)), CodeInvalidCredentials)
}

func TestTheStaffHaveTheirSubroleAfterTheCode(t *testing.T) {
	s := newTable(t)
	token := s.token(staffSubject, AAL1)
	s.open(token)
	s.wantCheck("with the password only", token, Session{NeedsCode: true})
	raised := token
	raised.AAL = AAL2
	s.wantCheck("with the code", raised, Session{Actor: store.Actor{ID: staffSubject, Subrole: "ADMIN_COMPLIANCE"}})
	s.wantCheck("with an old token", token, Session{NeedsCode: true})
}

func TestAReuseLeavesARiskEvent(t *testing.T) {
	s := newTable(t)
	id, subject := dbtest.NewAccount(t, s.pool)
	token, trace := s.token(subject, AAL1), dbtest.UUID(t, s.pool)
	s.open(token)
	if err := s.Close(t.Context(), trace, token, reasonReuse); err != nil {
		t.Fatal(err)
	}
	s.wantNoSession("reused", token)
	if got := dbtest.Count(t, `SELECT count(*) FROM risk_events
	    WHERE event_kind = 'SESSION_TOKEN_REUSE' AND subject_id = $1 AND trace_id = $2`, id, trace); got != 1 {
		t.Errorf("%d risk events, want 1", got)
	}

	// Closing it again leaves no other event, and only the log can tell which of the two did.
	if err := s.Close(t.Context(), trace, token, reasonReuse); err != nil {
		t.Fatal(err)
	}
	var closes []map[string]any
	for line := range strings.Lines(s.log.String()) {
		var said map[string]any
		if err := json.Unmarshal([]byte(line), &said); err != nil {
			t.Fatal(err)
		}
		if said["msg"] == "asked to close a session" {
			closes = append(closes, said)
		}
	}
	if len(closes) != 2 {
		t.Fatalf("the log tells of %d closes, want 2: %s", len(closes), s.log)
	}
	if first := closes[0]; first["applied"] != true || first["risk_event_id"] == nil || first["level"] != "WARN" {
		t.Errorf("the reuse: %v", first)
	}
	if second := closes[1]; second["applied"] != false || second["state"] != "REVOKED" || second["risk_event_id"] != nil {
		t.Errorf("the second time: %v", second)
	}
}

// The database closes an idle session while it looks at it, so a refusal is kept too.
func TestARefusalIsCommitted(t *testing.T) {
	s := newTable(t)
	s.wantNoSession("unknown", s.token(staffSubject, AAL2))
	if last := s.watch.said[len(s.watch.said)-1]; last != "commit" {
		t.Errorf("the transaction ended with %q", last)
	}
}

func TestTheDatabaseIsToldWhatIsNotActivity(t *testing.T) {
	s := newTable(t)
	token := s.token(staffSubject, AAL2)
	for _, passive := range []bool{true, false} {
		s.Check(t.Context(), testTrace, token, passive)
		if !slices.Contains(s.watch.args, any(passive)) {
			t.Errorf("passive %t: the database got %v", passive, s.watch.args)
		}
	}
}
