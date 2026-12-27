package clients

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/localenv"
)

const (
	market        = "PE"
	maxAttempts   = 3
	reportTimeout = 5 * time.Second

	codeNotFound         = "ERR_RESOURCE_NOT_FOUND"
	codeForbidden        = "ERR_RBAC_FORBIDDEN"
	codeAlreadyExists    = "ERR_CLIENT_ALREADY_EXISTS"
	codeKYBRequired      = "ERR_CLIENT_KYB_REQUIRED"
	codeKYBSubmitted     = "ERR_CLIENT_KYB_ALREADY_SUBMITTED"
	codeAlreadyAccepted  = "ERR_LEGAL_ALREADY_ACCEPTED"
	sqlStateDeadlock     = "40P01"
	sqlStateRaised       = "P0001"
	sqlStateGuard        = "LBG01"
	sqlStateUnique       = "23505"
	identityCheckPassed  = "PASS"
	verifiedLevel        = "L2"
	triggerApproveKYB    = "APPROVE_KYB"
	triggerActivate      = "ACTIVATE_CLIENT"
	entityClient         = "client"
	entityKYB            = "client_kyb"
	clientColumns        = `c.id::text, c.legal_name, c.entity_type::text, c.market_code::text, c.status::text, k.status::text`
	clientsWithLatestKYB = `FROM clients c
	  LEFT JOIN LATERAL (SELECT status FROM client_kyb WHERE client_id = c.id ORDER BY created_at DESC, id LIMIT 1) k ON true`
	// Staff see every organizer; anybody else, only those where they are an active member.
	inScope = `($1 OR EXISTS (SELECT 1 FROM client_members m
	  WHERE m.client_id = c.id AND m.user_id = $2 AND m.status = 'ACTIVE'))`
)

var codePattern = regexp.MustCompile(`^ERR_[A-Z0-9_]+`)

// systemDefects are the rejections that mean the state machine is wrong, not the request.
var systemDefects = map[string]bool{
	"ERR_GUARD_EDGE_DISABLED":     true,
	"ERR_GUARD_UNKNOWN_PREDICATE": true,
	"ERR_GUARD_INVALID_INPUT":     true,
	"ERR_GUARD_EVALUATION_FAILED": true,
}

// Postgres is the Service over the real database. It enters as libox_app and never decides a
// transition: the database functions do.
type Postgres struct {
	pool     *pgxpool.Pool
	fixtures localenv.Fixtures
	logger   *slog.Logger
	// askTransition is askDatabase, except in the test that plays a defect of the state machine.
	askTransition func(ctx context.Context, tx pgx.Tx, sql string, args ...any) error
}

var _ Service = (*Postgres)(nil)

// NewPostgres expects a pool whose login is a member of libox_app.
func NewPostgres(pool *pgxpool.Pool, fixtures localenv.Fixtures, logger *slog.Logger) *Postgres {
	return &Postgres{pool: pool, fixtures: fixtures, logger: logger, askTransition: askDatabase}
}

func askDatabase(ctx context.Context, tx pgx.Tx, sql string, args ...any) error {
	_, err := tx.Exec(ctx, sql, args...)
	return err
}

// inTx runs work in one transaction as libox_app. A deadlock undoes all of it, so all of it is
// repeated: work must leave nothing behind outside the database that a second run would spoil.
func (p *Postgres) inTx(ctx context.Context, work func(pgx.Tx) error) error {
	var err error
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		err = pgx.BeginTxFunc(ctx, p.pool, pgx.TxOptions{IsoLevel: pgx.ReadCommitted}, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SET LOCAL ROLE libox_app"); err != nil {
				return err
			}
			return work(tx)
		})
		var raised *pgconn.PgError
		if !errors.As(err, &raised) || raised.Code != sqlStateDeadlock {
			break
		}
		p.logger.Warn("transaction chosen as deadlock victim", "attempt", attempt)
	}
	return coded(err)
}

// coded turns what the database rejected on purpose into an *Error. The rest stays as it is.
func coded(err error) error {
	var raised *pgconn.PgError
	if !errors.As(err, &raised) {
		return err
	}
	switch {
	case raised.Code == sqlStateRaised || raised.Code == sqlStateGuard:
		if code := codePattern.FindString(raised.Message); code != "" {
			return &Error{Code: code, Cause: err}
		}
	case raised.Code == sqlStateUnique &&
		(raised.ConstraintName == "ux_clients_owner_doc" || raised.ConstraintName == "ux_clients_natural_owner"):
		return &Error{Code: codeAlreadyExists, Cause: err}
	}
	return err
}

func hasCode(err error, code string) bool {
	var rejection *Error
	return errors.As(err, &rejection) && rejection.Code == code
}

// orNotFound translates a query that found no row.
func orNotFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return &Error{Code: codeNotFound}
	}
	return err
}

func scanClient(row pgx.CollectableRow) (Client, error) {
	var c Client
	err := row.Scan(&c.ID, &c.DisplayName, &c.Kind, &c.Market, &c.Status, &c.KYBStatus)
	return c, err
}

// List implements Service.
func (p *Postgres) List(ctx context.Context, actor Actor) ([]Client, error) {
	var found []Client
	err := p.inTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT `+clientColumns+` `+clientsWithLatestKYB+`
		  WHERE `+inScope+` ORDER BY c.created_at DESC, c.id`, actor.IsStaff(), actor.ID)
		if err != nil {
			return err
		}
		found, err = pgx.CollectRows(rows, scanClient)
		return err
	})
	return found, err
}

// Get implements Service.
func (p *Postgres) Get(ctx context.Context, actor Actor, clientID string) (Client, error) {
	var found Client
	err := p.inTx(ctx, func(tx pgx.Tx) (err error) {
		found, err = visibleClient(ctx, tx, actor, clientID)
		return err
	})
	return found, err
}

// visibleClient answers the same for an organizer that does not exist and for somebody else's.
func visibleClient(ctx context.Context, tx pgx.Tx, actor Actor, clientID string) (Client, error) {
	rows, err := tx.Query(ctx, `SELECT `+clientColumns+` `+clientsWithLatestKYB+`
	  WHERE c.id = $3 AND `+inScope, actor.IsStaff(), actor.ID, clientID)
	if err != nil {
		return Client{}, err
	}
	found, err := pgx.CollectExactlyOneRow(rows, scanClient)
	return found, orNotFound(err)
}

// Create implements Service. The person who signs up becomes the owner.
func (p *Postgres) Create(ctx context.Context, actor Actor, traceID, displayName string) (Client, error) {
	var created Client
	err := p.inTx(ctx, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx, `INSERT INTO clients
		    (id, market_code, legal_name, entity_type, owner_user_id, owner_document_hash, trace_id)
		  SELECT gen_random_uuid(), $2, $3, 'NATURAL', u.id, u.document_number_hash, $4 FROM users u WHERE u.id = $1
		  RETURNING id::text`, actor.ID, market, displayName, traceID).Scan(&id)
		if err != nil {
			return orNotFound(err)
		}
		if _, err := tx.Exec(ctx, `SELECT op_client_member_add($1, $2, $1, 'CLIENT_OWNER')`, actor.ID, id); err != nil {
			return err
		}
		created, err = visibleClient(ctx, tx, actor, id)
		return err
	})
	return created, err
}

// SubmitKYB implements Service. Only an active owner submits, and one open file at a time.
// Two submissions at the same instant can both enter: see the accepted limits of the design.
func (p *Postgres) SubmitKYB(ctx context.Context, actor Actor, traceID, clientID string) (KYB, error) {
	var submitted KYB
	err := p.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := visibleClient(ctx, tx, actor, clientID); err != nil {
			return err
		}
		var open bool
		err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM client_kyb k
		    WHERE k.client_id = m.client_id AND k.status IN ('PENDING', 'APPROVED'))
		  FROM client_members m
		  WHERE m.client_id = $1 AND m.user_id = $2 AND m.subrole = 'CLIENT_OWNER' AND m.status = 'ACTIVE'`,
			clientID, actor.ID).Scan(&open)
		if errors.Is(err, pgx.ErrNoRows) {
			return &Error{Code: codeForbidden}
		}
		if err != nil {
			return err
		}
		if open {
			return &Error{Code: codeKYBSubmitted}
		}
		// The beneficial owner is one test byte: there is no KMS in local.
		return tx.QueryRow(ctx, `INSERT INTO client_kyb
		    (id, client_id, legal_rep_user_id, submitted_by, beneficial_owner_enc, trace_id)
		  VALUES (gen_random_uuid(), $1, $2, $2, '\x00', $3) RETURNING id::text, status::text`,
			clientID, actor.ID, traceID).Scan(&submitted.ID, &submitted.Status)
	})
	return submitted, err
}

// transition runs work, which moves one entity and returns its id. If the state machine itself is
// at fault, it leaves a trace of it: that needs another transaction, because work's is undone.
func (p *Postgres) transition(ctx context.Context, entity, trigger string, actor Actor, traceID string,
	work func(pgx.Tx) (id string, err error)) error {
	var id string
	err := p.inTx(ctx, func(tx pgx.Tx) (err error) {
		id, err = work(tx)
		return err
	})
	if err != nil {
		p.reportDefect(ctx, err, entity, id, trigger, actor, traceID)
	}
	return err
}

// ApproveKYB implements Service. It approves the latest file of the organizer.
func (p *Postgres) ApproveKYB(ctx context.Context, actor Actor, traceID, clientID, reason, expiresOn string) (KYB, error) {
	var approved KYB
	err := p.transition(ctx, entityKYB, triggerApproveKYB, actor, traceID, func(tx pgx.Tx) (string, error) {
		if _, err := visibleClient(ctx, tx, actor, clientID); err != nil {
			return "", err
		}
		var id string
		err := tx.QueryRow(ctx, `SELECT id::text FROM client_kyb WHERE client_id = $1
		  ORDER BY created_at DESC, id LIMIT 1`, clientID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", &Error{Code: codeKYBRequired}
		}
		if err != nil {
			return "", err
		}
		if err := p.askTransition(ctx, tx, `SELECT client_kyb_apply_transition($1, $2, $3, $4, $5, $6::text::date, $7)`,
			id, triggerApproveKYB, actor.ID, subroleOf(actor), reason, expiresOn, traceID); err != nil {
			return id, err
		}
		return id, tx.QueryRow(ctx, `SELECT id::text, status::text FROM client_kyb WHERE id = $1`, id).
			Scan(&approved.ID, &approved.Status)
	})
	return approved, err
}

// Activate implements Service.
func (p *Postgres) Activate(ctx context.Context, actor Actor, traceID, clientID, reason string) (string, error) {
	var status string
	err := p.transition(ctx, entityClient, triggerActivate, actor, traceID, func(tx pgx.Tx) (string, error) {
		if _, err := visibleClient(ctx, tx, actor, clientID); err != nil {
			return clientID, err
		}
		if err := p.askTransition(ctx, tx, `SELECT client_apply_transition($1, $2, $3, $4, $5, $6)`,
			clientID, triggerActivate, actor.ID, subroleOf(actor), reason, traceID); err != nil {
			return clientID, err
		}
		return clientID, tx.QueryRow(ctx, `SELECT status::text FROM clients WHERE id = $1`, clientID).Scan(&status)
	})
	return status, err
}

func subroleOf(actor Actor) *string {
	if actor.Subrole == "" {
		return nil
	}
	return &actor.Subrole
}

// reportDefect does nothing with an ordinary rejection. The request may be gone by now, and the
// defect is written anyway.
func (p *Postgres) reportDefect(ctx context.Context, rejection error, entity, id, trigger string, actor Actor, traceID string) {
	var defect *Error
	if !errors.As(rejection, &defect) || !systemDefects[defect.Code] {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), reportTimeout)
	defer cancel()
	err := p.inTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT fsm_report_defect($1, $2, $3, $4, $5, $1, $6, $7, $8)`,
			defect.Code, entity, id, trigger, market, actor.ID, subroleOf(actor), traceID)
		return err
	})
	if err != nil {
		p.logger.Error("defect not reported", "trace_id", traceID, "code", defect.Code, "cause", err.Error())
	}
}

// VerifyIdentity implements Service. It plays the part of the identity provider, which does not
// exist in local: the result is chosen on the screen.
func (p *Postgres) VerifyIdentity(ctx context.Context, actor Actor, traceID, result string) (bool, error) {
	for _, document := range p.fixtures.LegalDocuments {
		err := p.inTx(ctx, func(tx pgx.Tx) error {
			// The evidence is the hash of the document id, and the device has the id of its person
			// (local/seed.sql). The network address is a test value.
			_, err := tx.Exec(ctx, `SELECT op_legal_document_accept($1, $2, NULL, $3, $1, $4, '\x00', $5)`,
				actor.ID, document, sha256Hex(document), strings.Repeat("a", sha256.Size*2), traceID)
			return err
		})
		if err != nil && !hasCode(err, codeAlreadyAccepted) {
			return false, err
		}
	}

	passed := result == identityCheckPassed
	score, adult := 10.0, (*bool)(nil)
	if passed {
		score, adult = 98.5, &passed
	}
	reference := "LOCAL-" + rand.Text()
	err := p.inTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT op_identity_verification_record(NULL, u.id, $2, $3, 'DOCUMENT_LIVENESS', $4, $5,
		    CURRENT_DATE + 900, u.document_number_hash, $6, $7) FROM users u WHERE u.id = $1`,
			actor.ID, p.fixtures.IdentityProvider, reference, result, score, adult, traceID)
		return err
	})
	if err != nil {
		return false, err
	}

	var verified bool
	err = p.inTx(ctx, func(tx pgx.Tx) error {
		if passed {
			if _, err := tx.Exec(ctx, `UPDATE users SET verification_level = $2 WHERE id = $1`, actor.ID, verifiedLevel); err != nil {
				return err
			}
		}
		// Failing a new check does not undo an earlier one: the answer is what the database holds.
		return orNotFound(tx.QueryRow(ctx, `SELECT verification_level = $2 FROM users WHERE id = $1`,
			actor.ID, verifiedLevel).Scan(&verified))
	})
	return verified, err
}

// Verified implements Service.
func (p *Postgres) Verified(ctx context.Context, personIDs []string) (map[string]bool, error) {
	verified := make(map[string]bool, len(personIDs))
	err := p.inTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text FROM users WHERE id = ANY($1::uuid[]) AND verification_level = $2`,
			personIDs, verifiedLevel)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		for _, id := range ids {
			verified[id] = true
		}
		return err
	})
	return verified, err
}

func sha256Hex(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}
