package signup

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/store"
)

// fingerprintBasis says that the device is known by the id of an installation, and not by its browser.
const fingerprintBasis = "INSTALL_ID"

// Postgres is the Store over the real database. It enters as libox_app and only calls operations, each
// one in its own transaction.
type Postgres struct {
	*store.DB
	issuer string // of the identities: with the subject, it names one
}

var _ Store = (*Postgres)(nil)

// NewPostgres expects a pool whose login is a member of libox_app.
func NewPostgres(pool *pgxpool.Pool, issuer string, logger *slog.Logger) *Postgres {
	return &Postgres{DB: &store.DB{Pool: pool, Logger: logger}, issuer: issuer}
}

// Requirements implements Store. A market without them gives none.
func (p *Postgres) Requirements(ctx context.Context) (Requirements, error) {
	var needed Requirements
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		needed = Requirements{}
		rows, err := tx.Query(ctx, `SELECT min_age_years, market_timezone, document_code, document_title, coalesce(document_version, 0),
		    coalesce(document_version_id::text, ''), coalesce(document_body_hash, '') FROM read_signup_requirements($1)`, store.Market)
		if err != nil {
			return err
		}
		var d Document
		_, err = pgx.ForEachRow(rows, []any{&needed.MinAge, &needed.TimeZone, &d.Code, &d.Title, &d.Version, &d.VersionID, &d.BodyHash}, func() error {
			needed.Documents = append(needed.Documents, d)
			return nil
		})
		return err
	})
	if err != nil {
		return Requirements{}, err
	}
	return needed, nil
}

// Start implements Store. There is no device yet: it is created with the account.
func (p *Postgres) Start(ctx context.Context, trace string, start Start) (Started, error) {
	versions, hashes := apart(start.Accepted)
	var started Started
	err := p.one(ctx, `SELECT state, coalesce(attempt_id::text, ''), stale_provider_user_ids, coalesce(retry_after_seconds, 0)
	    FROM op_signup_start($1, $2, $3, $4, $5, $6, $7::uuid[], $8, NULL, $9, $10)`,
		[]any{store.Market, p.issuer, start.EmailHash, start.PhoneHash, pii.HMACVersion, start.Subject, versions, hashes, start.AddressHash, trace},
		&started.State, &started.ChallengeID, &started.Stale, (*seconds)(&started.RetryAfter))
	return started, err
}

// ProviderCreated implements Store.
func (p *Postgres) ProviderCreated(ctx context.Context, attemptID string) (State, error) {
	return p.state(ctx, "SELECT op_signup_provider_created($1)", attemptID)
}

// Complete implements Store.
func (p *Postgres) Complete(ctx context.Context, trace string, c Completion) (State, error) {
	accepted := make([]Acceptance, len(c.Accepted))
	ids, addresses := make([]string, len(c.Accepted)), make([][]byte, len(c.Accepted))
	for i, one := range c.Accepted {
		accepted[i], ids[i], addresses[i] = one.Acceptance, one.ID, one.AddressSealed
	}
	versions, hashes := apart(accepted)
	return p.state(ctx, `SELECT state FROM op_signup_complete($1, $2, $3, $4, $5, $6::uuid[], $7, $8::uuid[], $9, $2, $10, $11, $12, $13, $14, $15)`,
		c.AttemptID, c.UserID, c.EmailSealed, c.PhoneSealed, c.BirthDateSealed, versions, hashes, ids, addresses,
		c.DeviceFingerprint, fingerprintBasis, store.NullIfEmpty(c.UserAgent), platform, c.AddressHash, trace)
}

// Compensate implements Store.
func (p *Postgres) Compensate(ctx context.Context, attemptID string) (State, error) {
	return p.state(ctx, "SELECT op_signup_compensate($1)", attemptID)
}

// UseCode implements Store.
func (p *Postgres) UseCode(ctx context.Context, challengeID string) (CodeUse, error) {
	var use CodeUse
	err := p.one(ctx, `SELECT state, coalesce(user_id::text, ''), email_enc, coalesce(provider_user_id, '')
	    FROM op_signup_code_attempt($1)`, []any{challengeID}, &use.State, &use.UserID, &use.EmailSealed, &use.Subject)
	return use, err
}

// Confirm implements Store.
func (p *Postgres) Confirm(ctx context.Context, trace, challengeID string) (State, error) {
	return p.state(ctx, "SELECT op_signup_confirm($1, $2)", challengeID, trace)
}

// Resend implements Store.
func (p *Postgres) Resend(ctx context.Context, challengeID string) (CodeUse, error) {
	var use CodeUse
	err := p.one(ctx, `SELECT state, coalesce(user_id::text, ''), email_enc, coalesce(provider_user_id, ''), coalesce(retry_after_seconds, 0)
	    FROM op_signup_code_resend($1)`, []any{challengeID},
		&use.State, &use.UserID, &use.EmailSealed, &use.Subject, (*seconds)(&use.RetryAfter))
	return use, err
}

// RecordUnderage implements Store.
func (p *Postgres) RecordUnderage(ctx context.Context, trace string, u Underage) error {
	var event *string // null when the event is kept elsewhere
	return p.one(ctx, "SELECT op_signup_underage_record($1, $2, $3, $4, NULL, $5, $6)::text",
		[]any{u.EmailHash, u.PhoneHash, pii.HMACVersion, u.Age, u.AddressHash, trace}, &event)
}

func (p *Postgres) state(ctx context.Context, query string, args ...any) (State, error) {
	var state State
	err := p.one(ctx, query, args, &state)
	return state, err
}

// one scans the row that an operation gives.
func (p *Postgres) one(ctx context.Context, query string, args []any, into ...any) error {
	return p.InTx(ctx, func(tx pgx.Tx) error { return tx.QueryRow(ctx, query, args...).Scan(into...) })
}

// apart gives the versions and the hashes in two lists, in the same order.
func apart(accepted []Acceptance) (versions, hashes []string) {
	versions, hashes = make([]string, len(accepted)), make([]string, len(accepted))
	for i, one := range accepted {
		versions[i], hashes[i] = one.VersionID, one.EvidenceHash
	}
	return versions, hashes
}

// seconds reads a duration that the database counts in seconds.
type seconds time.Duration

// ScanInt64 implements pgtype.Int64Scanner.
func (s *seconds) ScanInt64(read pgtype.Int8) error {
	*s = seconds(time.Duration(read.Int64) * time.Second)
	return nil
}
