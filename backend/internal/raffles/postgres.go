package raffles

import (
	"context"
	"crypto/rand"
	"log/slog"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	codeSlugTaken = "ERR_RAFFLE_SLUG_TAKEN"
	organizerRole = "CLIENT_OWNER"
	entityRaffle  = "raffle"

	// The only channel of the local seed. Nobody talks to it: the charge is simulated.
	provider      = "mercadopago"
	paymentMethod = "credit_card"

	// The charge is on record and in dispute. The notice comes late: there is nothing to look at.
	codeLateNotice = "ERR_PAYMENT_STATE_REGRESSION"

	settlementTimeout = 10 * time.Second
)

// Postgres is the Service over the real database. It enters as libox_app and only calls operations.
type Postgres struct {
	*store.DB
	// askGate is askDatabase, except in the test that plays a defect of the state machine.
	askGate func(ctx context.Context, tx pgx.Tx, sql string, args ...any) (Moved, error)
	// askSettlement is settle, except in the test of what is left in the log.
	askSettlement func(ctx context.Context, notice Notice) (Settlement, error)
}

var _ Service = (*Postgres)(nil)

// NewPostgres expects a pool whose login is a member of libox_app.
func NewPostgres(pool *pgxpool.Pool, logger *slog.Logger) *Postgres {
	db := &store.DB{Pool: pool, Logger: logger, Uniques: map[string]string{"ux_raffles_slug": codeSlugTaken},
		Drawn: map[string]bool{"ux_raffles_code": true}}
	p := &Postgres{DB: db, askGate: askDatabase}
	p.askSettlement = p.settle
	return p
}

func askDatabase(ctx context.Context, tx pgx.Tx, sql string, args ...any) (Moved, error) {
	var moved Moved
	err := tx.QueryRow(ctx, sql, args...).Scan(&moved.TransitionID, &moved.Status)
	return moved, err
}

// roleOf is the role somebody acts with. Whoever does not work at Libox acts as an owner, the only
// member an organizer can have today, and the database checks that they are.
func roleOf(actor Actor) string {
	if actor.IsStaff() {
		return actor.Subrole
	}
	return organizerRole
}

// call runs one operation that returns one row, in a transaction of its own.
func (p *Postgres) call(ctx context.Context, sql string, args []any, into ...any) error {
	return p.InTx(ctx, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, sql, args...).Scan(into...)
	})
}

// Create implements Service. The raffle starts when it is published: its start goes empty.
func (p *Postgres) Create(ctx context.Context, actor Actor, traceID string, draft Draft) (Created, error) {
	var c Created
	err := p.call(ctx, `SELECT raffle_id::text, prize_id::text, raffle_code, gross_required, libox_fee_amount, client_net_amount, total_tickets
	  FROM op_raffle_create($1, $2, $3, $4, $5, $6, $7, $8, NULL, $9, $10, $11, $12, $13, $14, $15)`,
		[]any{actor.ID, roleOf(actor), draft.ClientID, draft.Title, draft.Slug, draft.TargetNet, draft.TicketPrice, draft.UnclaimedRoute, draft.EndsAt,
			draft.Prize.Category, draft.Prize.Regime, draft.Prize.Title, store.NullIfEmpty(draft.Prize.Description), draft.Prize.DeclaredValue, traceID},
		&c.RaffleID, &c.PrizeID, &c.Code, &c.GrossRequired, &c.Fee, &c.ClientNet, &c.TotalTickets)
	return c, err
}

// DraftTerms implements Service.
func (p *Postgres) DraftTerms(ctx context.Context, actor Actor, raffleID, content, templateVersionID string) (string, error) {
	var id string
	err := p.call(ctx, `SELECT op_raffle_terms_draft($1, $2, $3, $4, $5)::text`,
		[]any{actor.ID, roleOf(actor), raffleID, content, templateVersionID}, &id)
	return id, store.OrUnknownID(err, "fk_raffle_terms_template")
}

// Move implements Service.
func (p *Postgres) Move(ctx context.Context, actor Actor, traceID, raffleID string, trigger Trigger, reason string) (Moved, error) {
	return p.gate(ctx, actor, traceID, raffleID, trigger, reason, func(pgx.Tx) error { return nil })
}

// gate asks for a transition, after what has to happen in its same transaction.
func (p *Postgres) gate(ctx context.Context, actor Actor, traceID, raffleID string, trigger Trigger, reason string,
	before func(pgx.Tx) error) (Moved, error) {
	var moved Moved
	err := p.InTx(ctx, func(tx pgx.Tx) (err error) {
		if err := before(tx); err != nil {
			return err
		}
		moved, err = p.askGate(ctx, tx, `SELECT transition_id::text, to_state::text
		  FROM fsm_apply_transition('raffle', $1, $2, $3, $4, $5, NULL, NULL, $6)`,
			raffleID, trigger, actor.ID, roleOf(actor), store.NullIfEmpty(reason), traceID)
		return err
	})
	if err != nil {
		p.ReportDefect(ctx, err, store.Transition{Entity: entityRaffle, ID: raffleID, Trigger: string(trigger),
			Actor: Actor{ID: actor.ID, Subrole: roleOf(actor)}, TraceID: traceID})
		return Moved{}, err
	}
	return moved, nil
}

// OpenValuation implements Service.
func (p *Postgres) OpenValuation(ctx context.Context, actor Actor, traceID, prizeID string) (Valuation, error) {
	var v Valuation
	err := p.call(ctx, `SELECT valuation_id::text, band::text, created FROM op_prize_valuation_open($1, $2, $3, $4)`,
		[]any{actor.ID, roleOf(actor), prizeID, traceID}, &v.ID, &v.Band, &v.Created)
	return v, err
}

// AddReference implements Service.
func (p *Postgres) AddReference(ctx context.Context, actor Actor, valuationID string, r Reference) (string, error) {
	var id string
	err := p.call(ctx, `SELECT op_prize_market_reference_add($1, $2, $3, $4, $5, $6, $7, $8::text::date, NULL)::text`,
		[]any{actor.ID, roleOf(actor), valuationID, r.SourceName, r.SourceURL, r.Price, Currency, r.CapturedOn}, &id)
	return id, err
}

// ApproveValuation implements Service.
func (p *Postgres) ApproveValuation(ctx context.Context, actor Actor, valuationID string, value Money, reason string) (Decision, error) {
	var (
		d       Decision
		tickets *int
		amount  *Money
	)
	err := p.call(ctx, `SELECT outcome::text, viability_tickets, viability_amount, prize_value_total_approved, raffle_id::text
	  FROM op_prize_valuation_approve($1, $2, $3, $4, $5)`,
		[]any{actor.ID, roleOf(actor), valuationID, value, reason}, &d.Outcome, &tickets, &amount, &d.ApprovedTotal, &d.RaffleID)
	if tickets != nil && amount != nil {
		d.Minimum = &Minimum{Tickets: *tickets, Amount: *amount}
	}
	return d, err
}

// Accept implements Service. The device has the id of its person and the network address is a test
// value, as in local/seed.sql.
func (p *Postgres) Accept(ctx context.Context, actor Actor, traceID string, a Acceptance) (string, error) {
	sql := `SELECT op_legal_document_accept($1, $2, $3, $4, $1, $5, '\x00', $6)::text`
	args := []any{actor.ID, a.DocumentVersionID, store.NullIfEmpty(a.RaffleID), a.EvidenceHash, strings.Repeat("a", 64), traceID}
	if a.ClientID != "" {
		sql = `SELECT op_client_document_accept($1, $7, $2, $3, $4, $1, $5, '\x00', $6)::text`
		args = append(args, a.ClientID)
	}
	var id string
	err := p.call(ctx, sql, args, &id)
	return id, store.OrUnknownID(err, "legal_document_acceptances_document_version_id_fkey")
}

// Publish implements Service. Freezing and publishing are the only two operations that share a
// transaction: terms frozen in a raffle that is not published could never be changed.
func (p *Postgres) Publish(ctx context.Context, actor Actor, traceID, raffleID string, terms *Terms, reason string) (Moved, error) {
	return p.gate(ctx, actor, traceID, raffleID, publishNow, reason, func(tx pgx.Tx) error {
		if terms == nil {
			return nil
		}
		_, err := tx.Exec(ctx, `SELECT op_raffle_terms_freeze($1, $2, $3, $4, $5, $6)`,
			actor.ID, roleOf(actor), raffleID, terms.Content, terms.Minimum.Tickets, terms.Minimum.Amount)
		return err
	})
}

// Order implements Service.
func (p *Postgres) Order(ctx context.Context, actor Actor, traceID string, r OrderRequest) (Order, error) {
	var o Order
	err := p.call(ctx, `SELECT order_id::text, cash_amount, currency::text, reserved_until, created FROM op_order_create($1, $2, $3, $4, $5, $6)`,
		[]any{actor.ID, r.RaffleID, r.Quantity, r.IdempotencyKey, r.RequestHash, traceID},
		&o.ID, &o.Cash, &o.Currency, &o.ReservedUntil, &o.Created)
	return o, err
}

// RegisterPayment implements Service. The reference is the one a provider would have given.
func (p *Postgres) RegisterPayment(ctx context.Context, actor Actor, orderID string) (Payment, error) {
	payment := Payment{Provider: provider, Reference: "LOCAL-" + rand.Text()}
	err := p.call(ctx, `SELECT op_payment_register($1, $2, $3, $4, $5, 'pending')::text`,
		[]any{actor.ID, orderID, payment.Provider, payment.Reference, paymentMethod}, &payment.ID)
	return payment, err
}

// CheckPayment implements Service.
func (p *Postgres) CheckPayment(ctx context.Context, actor Actor, orderID string) error {
	return p.InTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT op_payment_check($1, $2)`, actor.ID, orderID)
		return err
	})
}

// ApprovePayment implements Service. The money is in already, so it goes on even if whoever sent the
// notice does not wait for the answer.
func (p *Postgres) ApprovePayment(ctx context.Context, traceID string, notice Notice) (Settlement, error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), settlementTimeout)
	defer cancel()
	s, err := p.askSettlement(ctx, notice)
	p.watch(traceID, notice, s, err)
	return s, err
}

// settle asks as the system: there is no person.
func (p *Postgres) settle(ctx context.Context, notice Notice) (Settlement, error) {
	var s Settlement
	err := p.call(ctx, `SELECT payment_id::text, order_id::text, approved_at, ticket_ids::text[], created, applied, rejection_code
	  FROM op_payment_approve(NULL, $1, $2, $3, $4, 'approved')`,
		[]any{provider, notice.Reference, notice.Amount, notice.Currency},
		&s.PaymentID, &s.OrderID, &s.ApprovedAt, &s.TicketIDs, &s.Created, &s.Applied, &s.RejectionCode)
	return s, err
}

// watch leaves in the log the notices that somebody has to look at: money that is in and has no
// ticket, or that the database may not have on record.
func (p *Postgres) watch(traceID string, notice Notice, s Settlement, err error) {
	about := []any{"trace_id", traceID, "provider", provider, "reference", notice.Reference, "amount", notice.Amount, "currency", notice.Currency}
	switch {
	case store.HasCode(err, codeLateNotice):
		p.Logger.Info("payment notice came late", about...)
	case err != nil:
		p.Logger.Error("payment notice failed", append(about, "cause", err.Error())...)
	case !s.Applied:
		code := ""
		if s.RejectionCode != nil {
			code = *s.RejectionCode
		}
		p.Logger.Error("payment without a ticket", append(about, "payment_id", s.PaymentID, "order_id", s.OrderID, "code", code)...)
	}
}
