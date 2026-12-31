package auth

import (
	"context"
	"log/slog"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/store"
)

// What the database says of a session that may go on. Any other state is a session that is over.
const (
	stateActive      = "ACTIVE"
	stateMFARequired = "MFA_REQUIRED"
)

// Postgres is the Sessions over the real database. It enters as libox_app and only calls operations.
type Postgres struct {
	*store.DB
	issuer string // of the tokens: with the subject, it names an account
}

var _ Sessions = (*Postgres)(nil)

// NewPostgres expects a pool whose login is a member of libox_app.
func NewPostgres(pool *pgxpool.Pool, issuer string, logger *slog.Logger) *Postgres {
	return &Postgres{DB: &store.DB{Pool: pool, Logger: logger}, issuer: issuer}
}

// Open opens the session of an account that the provider has just let in.
func (p *Postgres) Open(ctx context.Context, trace string, token Token) error {
	return p.InTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "SELECT op_session_open($1, $2, $3, $4, $5)", p.issuer, token.Subject, token.SessionID, token.AAL, trace)
		return err
	})
}

// Check tells who is behind a session, and counts the request as activity unless it is passive. The
// database closes an idle session while it looks at it: the transaction ends well, and only then is
// the request refused.
func (p *Postgres) Check(ctx context.Context, trace string, token Token, passive bool) (Session, error) {
	var state string
	var reason, userID *string // null when there is none
	var subroles []string
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT session_state, revoked_reason, user_id::text, subroles
		    FROM op_session_check($1, $2, $3, $4, $5)`, p.issuer, token.Subject, token.SessionID, token.AAL, passive).
			Scan(&state, &reason, &userID, &subroles)
	})
	if err != nil {
		return Session{}, err
	}
	switch state {
	case stateMFARequired:
		return Session{NeedsCode: true}, nil
	case stateActive:
		actor := store.Actor{ID: *userID}
		if len(subroles) > 0 {
			actor.Subrole = subroles[0] // whoever has more than one acts with the first
		}
		return Session{Actor: actor}, nil
	}
	p.Logger.Info("the session is over", "trace_id", trace, "state", state, "reason", reason)
	return Session{}, &store.Error{Code: CodeExpired}
}

// Close closes a session for a reason of the closed list. One that is not open stays as it is, and only
// the log tells it: also whether a reuse left its risk event and, for the staff, somebody to look at it.
func (p *Postgres) Close(ctx context.Context, trace string, token Token, reason string) error {
	var state string
	var applied bool
	var closedFor, riskEvent, alarm *string // null when there is none
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT session_state, revoked_reason, applied, risk_event_id::text, alarm_id::text
		    FROM op_session_close($1, $2, $3, $4, $5)`, p.issuer, token.Subject, token.SessionID, reason, trace).
			Scan(&state, &closedFor, &applied, &riskEvent, &alarm)
	})
	if err != nil {
		return err
	}
	level := slog.LevelInfo
	if reason == reasonReuse {
		level = slog.LevelWarn
	}
	p.Logger.Log(ctx, level, "asked to close a session", "trace_id", trace, "session_id", token.SessionID, "asked_for", reason,
		"applied", applied, "state", state, "reason", closedFor, "risk_event_id", riskEvent, "alarm_id", alarm)
	return nil
}
