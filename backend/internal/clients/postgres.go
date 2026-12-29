package clients

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log/slog"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	codeAlreadyExists    = "ERR_CLIENT_ALREADY_EXISTS"
	codeKYBRequired      = "ERR_CLIENT_KYB_REQUIRED"
	codeKYBSubmitted     = "ERR_CLIENT_KYB_ALREADY_SUBMITTED"
	codeAlreadyAccepted  = "ERR_LEGAL_ALREADY_ACCEPTED"
	identityCheckPassed  = "PASS"
	verifiedLevel        = "L2"
	triggerApproveKYB    = "APPROVE_KYB"
	triggerActivate      = "ACTIVATE_CLIENT"
	entityClient         = "client"
	entityKYB            = "client_kyb"
	clientColumns        = `c.id::text, coalesce(c.trade_name, c.legal_name), c.entity_type::text, c.market_code::text, c.status::text, k.status::text`
	clientsWithLatestKYB = `FROM clients c
	  LEFT JOIN LATERAL (SELECT status FROM client_kyb WHERE client_id = c.id ORDER BY created_at DESC, id LIMIT 1) k ON true`
	// Staff see every organizer; anybody else, only those where they are an active member.
	inScope = `($1 OR EXISTS (SELECT 1 FROM client_members m
	  WHERE m.client_id = c.id AND m.user_id = $2 AND m.status = 'ACTIVE'))`
)

// Postgres is the Service over the real database. It enters as libox_app and never decides a
// transition: the database functions do.
type Postgres struct {
	*store.DB
	fixtures localenv.Fixtures
	// askTransition is askDatabase, except in the test that plays a defect of the state machine.
	askTransition func(ctx context.Context, tx pgx.Tx, sql string, args ...any) error
}

var _ Service = (*Postgres)(nil)

// NewPostgres expects a pool whose login is a member of libox_app.
func NewPostgres(pool *pgxpool.Pool, fixtures localenv.Fixtures, logger *slog.Logger) *Postgres {
	db := &store.DB{Pool: pool, Logger: logger, Uniques: map[string]string{
		"ux_clients_owner_doc":     codeAlreadyExists,
		"ux_clients_natural_owner": codeAlreadyExists,
	}}
	return &Postgres{DB: db, fixtures: fixtures, askTransition: askDatabase}
}

func askDatabase(ctx context.Context, tx pgx.Tx, sql string, args ...any) error {
	_, err := tx.Exec(ctx, sql, args...)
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
	err := p.InTx(ctx, func(tx pgx.Tx) error {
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
	err := p.InTx(ctx, func(tx pgx.Tx) (err error) {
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
	return found, store.OrNotFound(err)
}

// Create implements Service. The person who signs up becomes the owner. The name they give is the
// trade name: legal_name takes it too because it cannot be empty, and nothing asks for the legal one.
func (p *Postgres) Create(ctx context.Context, actor Actor, traceID, displayName string) (Client, error) {
	var created Client
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx, `INSERT INTO clients
		    (id, market_code, legal_name, trade_name, entity_type, owner_user_id, owner_document_hash, trace_id)
		  SELECT gen_random_uuid(), $2, $3, $3, 'NATURAL', u.id, u.document_number_hash, $4 FROM users u WHERE u.id = $1
		  RETURNING id::text`, actor.ID, store.Market, displayName, traceID).Scan(&id)
		if err != nil {
			return store.OrNotFound(err)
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
	err := p.InTx(ctx, func(tx pgx.Tx) error {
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
			return &Error{Code: store.CodeForbidden}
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
	err := p.InTx(ctx, func(tx pgx.Tx) (err error) {
		id, err = work(tx)
		return err
	})
	if err != nil {
		p.ReportDefect(ctx, err, store.Transition{Entity: entity, ID: id, Trigger: trigger, Actor: actor, TraceID: traceID})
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
			id, triggerApproveKYB, actor.ID, store.NullIfEmpty(actor.Subrole), reason, expiresOn, traceID); err != nil {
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
			clientID, triggerActivate, actor.ID, store.NullIfEmpty(actor.Subrole), reason, traceID); err != nil {
			return clientID, err
		}
		return clientID, tx.QueryRow(ctx, `SELECT status::text FROM clients WHERE id = $1`, clientID).Scan(&status)
	})
	return status, err
}

// VerifyIdentity implements Service. It plays the part of the identity provider, which does not
// exist in local: the result is chosen on the screen.
func (p *Postgres) VerifyIdentity(ctx context.Context, actor Actor, traceID, result string) (bool, error) {
	for _, document := range p.fixtures.LegalDocuments {
		err := p.InTx(ctx, func(tx pgx.Tx) error {
			// The evidence is the hash of the document id, and the device has the id of its person
			// (local/seed.sql). The network address is a test value.
			_, err := tx.Exec(ctx, `SELECT op_legal_document_accept($1, $2, NULL, $3, $1, $4, '\x00', $5)`,
				actor.ID, document, sha256Hex(document), strings.Repeat("a", sha256.Size*2), traceID)
			return err
		})
		if err != nil && !store.HasCode(err, codeAlreadyAccepted) {
			return false, err
		}
	}

	passed := result == identityCheckPassed
	score, adult := 10.0, (*bool)(nil)
	if passed {
		score, adult = 98.5, &passed
	}
	reference := "LOCAL-" + rand.Text()
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT op_identity_verification_record(NULL, u.id, $2, $3, 'DOCUMENT_LIVENESS', $4, $5,
		    CURRENT_DATE + 900, u.document_number_hash, $6, $7) FROM users u WHERE u.id = $1`,
			actor.ID, p.fixtures.IdentityProvider, reference, result, score, adult, traceID)
		return err
	})
	if err != nil {
		return false, err
	}

	var verified bool
	err = p.InTx(ctx, func(tx pgx.Tx) error {
		if passed {
			if _, err := tx.Exec(ctx, `UPDATE users SET verification_level = $2 WHERE id = $1`, actor.ID, verifiedLevel); err != nil {
				return err
			}
		}
		// Failing a new check does not undo an earlier one: the answer is what the database holds.
		return store.OrNotFound(tx.QueryRow(ctx, `SELECT verification_level = $2 FROM users WHERE id = $1`,
			actor.ID, verifiedLevel).Scan(&verified))
	})
	return verified, err
}

// Verified implements Service.
func (p *Postgres) Verified(ctx context.Context, personIDs []string) (map[string]bool, error) {
	verified := make(map[string]bool, len(personIDs))
	err := p.InTx(ctx, func(tx pgx.Tx) error {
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
