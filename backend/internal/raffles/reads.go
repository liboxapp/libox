package raffles

import (
	"context"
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
	    prize_id::text, prize_title, prize_description, prize_category, prize_declared_value, valuation_id::text, affidavit_accepted,
	    terms_id::text, terms_version, terms_template_version_id::text, terms_content, terms_content_hash, terms_frozen_at, viability_tickets, viability_amount
	  FROM read_raffle_management($1, $2, $3)`,
		[]any{actor.ID, roleOf(actor), raffleID},
		&m.ID, &m.Code, &m.Slug, &m.Title, &m.Status, &m.ClientID, &m.TraceID, &m.Currency, &m.TicketPrice, &m.TotalTickets,
		&m.GrossRequired, &m.Fee, &m.ClientNet, &m.EndsAt, &m.PublishedAt,
		&m.Prize.ID, &m.Prize.Title, &m.Prize.Description, &m.Prize.Category, &m.Prize.DeclaredValue, &m.ValuationID, &m.AffidavitAccepted,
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
	var (
		createdAt *time.Time
		id        *string
		found     []Summary
	)
	if page.After != nil {
		createdAt, id = &page.After.CreatedAt, &page.After.ID
	}
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT raffle_id::text, raffle_code, title, status, end_at, published_at, total_tickets, tickets_sold, created_at
		  FROM read_client_raffles($1, $2, $3, NULL, $4, $5, $6)`, actor.ID, roleOf(actor), clientID, createdAt, id, page.Limit)
		if err != nil {
			return err
		}
		found, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Summary])
		return err
	})
	return found, err
}
