package raffles

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/liboxapp/libox/backend/internal/store"
)

// Management implements Service.
func (p *Postgres) Management(ctx context.Context, actor Actor, raffleID string) (Managed, error) {
	var (
		m                                Managed
		termsID, template, content, hash *string
		version, tickets                 *int
		frozenAt                         *time.Time
		amount                           *Money
	)
	err := p.call(ctx, `SELECT raffle_id::text, raffle_code, slug, title, status, client_id::text, trace_id::text, currency, ticket_price, total_tickets,
	    gross_required, libox_fee_amount, client_net_amount, end_at, published_at,
	    prize_id::text, prize_title, prize_description, prize_category, prize_currency, prize_declared_value, valuation_id::text, affidavit_accepted,
	    terms_id::text, terms_version, terms_template_version_id::text, terms_content, terms_content_hash, terms_frozen_at, viability_tickets, viability_amount
	  FROM read_raffle_management($1, $2, $3)`,
		[]any{actor.ID, roleOf(actor), raffleID},
		&m.ID, &m.Code, &m.Slug, &m.Title, &m.Status, &m.ClientID, &m.TraceID, &m.Currency, &m.TicketPrice, &m.TotalTickets,
		&m.GrossRequired, &m.Fee, &m.ClientNet, &m.EndsAt, &m.PublishedAt,
		&m.Prize.ID, &m.Prize.Title, &m.Prize.Description, &m.Prize.Category, &m.Prize.Currency, &m.Prize.DeclaredValue, &m.ValuationID, &m.AffidavitAccepted,
		&termsID, &version, &template, &content, &hash, &frozenAt, &tickets, &amount)
	if err != nil {
		return Managed{}, store.OrNotFound(err)
	}
	if termsID != nil {
		m.Terms = &ManagedTerms{*termsID, *version, *template, *content, *hash, frozenAt}
	}
	if tickets != nil && amount != nil {
		m.Minimum = &Minimum{Tickets: *tickets, Amount: *amount}
	}
	return m, nil
}

// ReadValuation implements Service.
func (p *Postgres) ReadValuation(ctx context.Context, actor Actor, valuationID string) (ValuationDetail, error) {
	var v ValuationDetail
	err := p.call(ctx, `SELECT valuation_id::text, prize_id::text, raffle_id::text, band, currency, declared_value, outcome, approved_value,
	    median_reference, deviation_bp, decided_at, market_references
	  FROM read_prize_valuation($1, $2, $3)`,
		[]any{actor.ID, roleOf(actor), valuationID},
		&v.ID, &v.PrizeID, &v.RaffleID, &v.Band, &v.Currency, &v.DeclaredValue, &v.Outcome, &v.ApprovedValue,
		&v.MedianReference, &v.DeviationBP, &v.DecidedAt, &v.References)
	return v, store.OrNotFound(err)
}

// ClientRaffles implements Service.
func (p *Postgres) ClientRaffles(ctx context.Context, actor Actor, clientID string, page Page) ([]Summary, error) {
	return list[Summary](ctx, p, `SELECT raffle_id::text, raffle_code, title, status, end_at, published_at, total_tickets, tickets_sold, created_at
	  FROM read_client_raffles($1, $2, $3, NULL, $4, $5)`, actor.ID, roleOf(actor), clientID, page.After, page.Limit)
}

// list reads rows whose columns are the fields of T, in order.
func list[T any](ctx context.Context, p *Postgres, sql string, args ...any) ([]T, error) {
	var found []T
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, sql, args...)
		if err != nil {
			return err
		}
		found, err = pgx.CollectRows(rows, pgx.RowToStructByPos[T])
		return err
	})
	return found, err
}

// OnSale implements Service.
// PROVISIONAL: the function does not exist yet in the database.
func (p *Postgres) OnSale(ctx context.Context, page Page) ([]Listed, error) {
	return nil, errors.New("read_public_raffles is not there yet")
}

// Published implements Service.
func (p *Postgres) Published(ctx context.Context, raffleID string) (Published, error) {
	var (
		r                         Published
		title, category, currency *string
		prize                     PublishedPrize
		version                   *int
		content, hash             *string
		frozenAt                  *time.Time
	)
	err := p.call(ctx, `SELECT raffle_id::text, raffle_code, slug, title, status, currency, ticket_price, end_at, published_at, total_tickets, tickets_sold,
	    tickets_available, viability_tickets, viability_reached, prize_title, prize_description, prize_category, prize_currency, prize_approved_value,
	    terms_version, terms_content, terms_content_hash, terms_frozen_at, claim_sla_days, delivery_sla_days, unclaimed_route, shipping_paid_by
	  FROM read_public_raffle($1)`,
		[]any{raffleID},
		&r.ID, &r.Code, &r.Slug, &r.Title, &r.Status, &r.Currency, &r.TicketPrice, &r.EndsAt, &r.PublishedAt, &r.TotalTickets, &r.TicketsSold,
		&r.TicketsAvailable, &r.MinimumTickets, &r.MinimumReached, &title, &prize.Description, &category, &currency, &prize.ApprovedValue,
		&version, &content, &hash, &frozenAt, &r.ClaimDays, &r.DeliveryDays, &r.UnclaimedRoute, &r.ShippingPaidBy)
	if err != nil {
		return Published{}, store.OrNotFound(err)
	}
	if title != nil {
		prize.Title, prize.Category, prize.Currency = *title, *category, *currency
		r.Prize = &prize
	}
	if version != nil {
		r.Terms = &PublishedTerms{*version, *content, *hash, *frozenAt}
	}
	return r, nil
}

// Purchases implements Service.
func (p *Postgres) Purchases(ctx context.Context, actor Actor, raffleID string, page Page) ([]Purchase, error) {
	return list[Purchase](ctx, p, `SELECT order_id::text, raffle_id::text, quantity, status, purchase_state, currency, unit_price, cash_amount, reserved_until,
	    created_at, paid_at, trace_id::text, payment_provider_reference, payment_status, ticket_numbers, tickets_in_force
	  FROM read_buyer_orders($1, $2, $3, $4)`, actor.ID, raffleID, page.After, page.Limit)
}

// Holdings implements Service.
func (p *Postgres) Holdings(ctx context.Context, actor Actor, page Page) ([]Holding, error) {
	return list[Holding](ctx, p, `SELECT raffle_id::text, raffle_code, title, status, end_at, total_tickets, tickets_sold, own_tickets, own_tickets_in_force, tickets
	  FROM read_owner_tickets($1, $2, $3)`, actor.ID, page.After, page.Limit)
}

// PendingDocuments implements Service. No row means that there is no such raffle for them; a row
// without documents, that nothing is missing.
func (p *Postgres) PendingDocuments(ctx context.Context, actor Actor, action, raffleID string) ([]PendingDocument, error) {
	var missing []PendingDocument
	err := p.call(ctx, `SELECT documents FROM read_legal_pending($1, $2, $3)`, []any{actor.ID, action, store.NullIfEmpty(raffleID)}, &missing)
	return missing, store.OrNotFound(err)
}
