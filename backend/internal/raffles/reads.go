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
	return collect(ctx, p, pgx.RowToStructByPos[T], sql, args...)
}

func collect[T any](ctx context.Context, p *Postgres, to pgx.RowToFunc[T], sql string, args ...any) ([]T, error) {
	var found []T
	err := p.InTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, sql, args...)
		if err != nil {
			return err
		}
		found, err = pgx.CollectRows(rows, to)
		return err
	})
	return found, err
}

// OnSale implements Service.
func (p *Postgres) OnSale(ctx context.Context, page PositionPage) ([]Listed, error) {
	closesAt, id := page.after()
	return collect(ctx, p, scanListed, `SELECT `+listedColumns+`
	  FROM read_public_catalog($1, $2, $3, $4) WITH ORDINALITY AS r`+withOrganizer+` ORDER BY r.ordinality`, store.Market, closesAt, id, page.Limit)
}

// after has both halves of the position, or none.
func (page PositionPage) after() (at *time.Time, id *string) {
	if page.After == nil {
		return nil, nil
	}
	return &page.After.At, &page.After.ID
}

// Waiting implements Service. It names no step: the database gives the ones the actor sees.
func (p *Postgres) Waiting(ctx context.Context, actor Actor, page PositionPage) ([]Waiting, error) {
	since, id := page.after()
	return list[Waiting](ctx, p, `SELECT raffle_id::text, raffle_code, title, status, market_code, client_id::text, coalesce(client_trade_name, client_legal_name), total_tickets, waiting_since
	  FROM read_staff_review_queue($1, $2, NULL, $3, $4, $5)`, actor.ID, roleOf(actor), since, id, page.Limit)
}

const listedColumns = `r.raffle_id::text, raffle_code, slug, title, status, currency, ticket_price, sale_closes_at, total_tickets, tickets_sold,
	    tickets_available, viability_tickets, viability_reached, prize_title, prize_category, prize_currency, prize_approved_value, organizer_display_name`

// withOrganizer goes after the raffles that listedColumns reads, which are r.
const withOrganizer = ` LEFT JOIN LATERAL read_public_raffle_organizer(r.raffle_id) o ON true`

// scanListed reads listedColumns, and after them whatever else was asked for.
func scanListed(row pgx.CollectableRow) (Listed, error) { return scanListedAnd(row) }

func scanListedAnd(row pgx.Row, more ...any) (Listed, error) {
	var (
		l                         Listed
		title, category, currency *string
		value                     *Money
	)
	err := row.Scan(append([]any{&l.ID, &l.Code, &l.Slug, &l.Title, &l.Status, &l.Currency, &l.TicketPrice, &l.EndsAt, &l.TotalTickets, &l.TicketsSold,
		&l.TicketsAvailable, &l.MinimumTickets, &l.MinimumReached, &title, &category, &currency, &value, &l.Organizer}, more...)...)
	if err == nil && title != nil {
		l.Prize = &PublishedPrize{Title: *title, Category: *category, Currency: *currency, ApprovedValue: value}
	}
	return l, err
}

// Published implements Service. The page of a purchase knows the raffle by its id, which only says
// its code here.
func (p *Postgres) Published(ctx context.Context, ref string) (Published, error) {
	from := `read_public_raffle_by_ref($1, $2) r`
	if store.IsUUID(ref) {
		from = `(SELECT named.* FROM read_public_raffle($2::uuid) known CROSS JOIN LATERAL read_public_raffle_by_ref($1, known.raffle_code) named) r`
	}
	var (
		r             Published
		description   *string
		version       *int
		content, hash *string
		frozenAt      *time.Time
	)
	err := p.InTx(ctx, func(tx pgx.Tx) (err error) {
		r.Listed, err = scanListedAnd(tx.QueryRow(ctx, `SELECT `+listedColumns+`, prize_description, published_at, claim_sla_days,
		    delivery_sla_days, unclaimed_route, shipping_paid_by, sale_open, payment_open, market_open, terms_version, terms_content, terms_content_hash, terms_frozen_at FROM `+from+withOrganizer,
			store.Market, ref),
			&description, &r.PublishedAt, &r.ClaimDays, &r.DeliveryDays, &r.UnclaimedRoute, &r.ShippingPaidBy, &r.SaleOpen, &r.PaymentOpen, &r.MarketOpen, &version, &content, &hash, &frozenAt)
		return err
	})
	if err != nil {
		return Published{}, store.OrNotFound(err)
	}
	if r.Prize != nil {
		r.Prize.Description = description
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

// Holdings implements Service. The hour of the raffle leaves out the time it was paused, and the one
// of its sale has it.
func (p *Postgres) Holdings(ctx context.Context, actor Actor, page Page) ([]Holding, error) {
	return list[Holding](ctx, p, `SELECT t.raffle_id::text, t.raffle_code, t.title, t.status, coalesce(s.sale_closes_at, t.end_at), t.total_tickets, t.tickets_sold,
	    t.own_tickets, t.own_tickets_in_force, t.tickets
	  FROM read_owner_tickets($1, $2, $3) WITH ORDINALITY t LEFT JOIN LATERAL read_public_raffle_sale(t.raffle_id) s ON true
	 ORDER BY t.ordinality`, actor.ID, page.After, page.Limit)
}

// PendingDocuments implements Service. No row means that there is no such raffle for them; a row
// without documents, that nothing is missing.
func (p *Postgres) PendingDocuments(ctx context.Context, actor Actor, action, raffleID string) ([]PendingDocument, error) {
	var missing []PendingDocument
	err := p.call(ctx, `SELECT documents FROM read_legal_pending($1, $2, $3)`, []any{actor.ID, action, store.NullIfEmpty(raffleID)}, &missing)
	return missing, store.OrNotFound(err)
}
