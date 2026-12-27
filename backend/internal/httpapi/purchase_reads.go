package httpapi

import (
	"net/http"
	"time"

	"github.com/liboxapp/libox/backend/internal/raffles"
)

// needsRaffle has the actions whose missing documents can be read. All but one are about a raffle.
var needsRaffle = map[string]bool{"PURCHASE": true, "PUBLISH_RAFFLE": true, "IDENTITY_VERIFICATION": false}

func (s *server) purchaseReads(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v2/raffles/{id}", s.handle(http.StatusOK, s.getPublished))
	mux.HandleFunc("GET /api/v2/me/orders/{id}", s.handle(http.StatusOK, s.listPurchases))
	mux.HandleFunc("GET /api/v2/me/tickets", s.handle(http.StatusOK, s.listHoldings))
	mux.HandleFunc("GET /api/v2/legal/gate", s.handle(http.StatusOK, s.getLegalGate))
}

type pageBody[T any] struct {
	Items   []T     `json:"items"`
	Next    *string `json:"next_cursor"`
	TraceID string  `json:"trace_id"`
}

type publishedPrizeBody struct {
	Title         string     `json:"title"`
	Description   *string    `json:"description"`
	Category      string     `json:"category"`
	ApprovedValue *moneyBody `json:"approved_value"`
}

type publishedTermsBody struct {
	Version     int       `json:"version"`
	Content     string    `json:"content"`
	ContentHash string    `json:"content_hash"`
	FrozenAt    time.Time `json:"frozen_at"`
}

// getPublished is the only read without an actor: it has only what is public.
func (s *server) getPublished(r *http.Request) (any, error) {
	raffleID, err := idOf(r)
	if err != nil {
		return nil, err
	}
	p, err := s.raffles.Published(r.Context(), raffleID)
	if err != nil {
		return nil, err
	}
	body := struct {
		RaffleID         string              `json:"raffle_id"`
		Code             string              `json:"raffle_code"`
		Slug             string              `json:"slug"`
		Title            string              `json:"title"`
		Status           string              `json:"status"`
		TicketPrice      moneyBody           `json:"ticket_price"`
		EndsAt           time.Time           `json:"ends_at"`
		PublishedAt      time.Time           `json:"published_at"`
		TotalTickets     int                 `json:"total_tickets"`
		TicketsSold      int                 `json:"tickets_sold"`
		TicketsAvailable *int                `json:"tickets_available"`
		MinimumTickets   *int                `json:"minimum_tickets"`
		MinimumReached   *bool               `json:"minimum_reached"`
		ClaimDays        int                 `json:"claim_sla_days"`
		DeliveryDays     int                 `json:"delivery_sla_days"`
		UnclaimedRoute   string              `json:"unclaimed_route"`
		ShippingPaidBy   string              `json:"shipping_paid_by"`
		Prize            *publishedPrizeBody `json:"prize"`
		Terms            *publishedTermsBody `json:"terms"`
		TraceID          string              `json:"trace_id"`
	}{
		RaffleID: p.ID, Code: p.Code, Slug: p.Slug, Title: p.Title, Status: p.Status, TicketPrice: amountIn(p.Currency, p.TicketPrice), EndsAt: p.EndsAt,
		PublishedAt: p.PublishedAt, TotalTickets: p.TotalTickets, TicketsSold: p.TicketsSold, TicketsAvailable: p.TicketsAvailable,
		MinimumTickets: p.MinimumTickets, MinimumReached: p.MinimumReached, ClaimDays: p.ClaimDays, DeliveryDays: p.DeliveryDays,
		UnclaimedRoute: p.UnclaimedRoute, ShippingPaidBy: p.ShippingPaidBy, TraceID: traceOf(r),
	}
	if p.Prize != nil {
		body.Prize = &publishedPrizeBody{p.Prize.Title, p.Prize.Description, p.Prize.Category, optionalAmount(p.Prize.Currency, p.Prize.ApprovedValue)}
	}
	if p.Terms != nil {
		terms := publishedTermsBody(*p.Terms)
		body.Terms = &terms
	}
	return body, nil
}

type purchaseBody struct {
	ID            string     `json:"order_id"`
	RaffleID      string     `json:"raffle_id"`
	Quantity      int        `json:"quantity"`
	Status        string     `json:"status"`
	State         string     `json:"purchase_state"`
	UnitPrice     moneyBody  `json:"unit_price"`
	Cash          moneyBody  `json:"cash_amount"`
	ReservedUntil *time.Time `json:"reserved_until"`
	CreatedAt     time.Time  `json:"created_at"`
	PaidAt        *time.Time `json:"paid_at"`
	// OrderTraceID goes with the next steps of the order.
	OrderTraceID     string  `json:"order_trace_id"`
	PaymentReference *string `json:"payment_reference"`
	PaymentStatus    *string `json:"payment_status"`
	TicketNumbers    []int   `json:"ticket_numbers"`
	TicketsInForce   int     `json:"tickets_in_force"`
}

func (s *server) listPurchases(r *http.Request) (any, error) {
	actor, raffleID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	page, err := pageOf(r.URL.Query())
	if err != nil {
		return nil, err
	}
	found, err := s.raffles.Purchases(r.Context(), actor, raffleID, page)
	if err != nil {
		return nil, err
	}
	items := make([]purchaseBody, 0, len(found))
	for _, p := range found {
		items = append(items, purchaseBody{p.ID, p.RaffleID, p.Quantity, p.Status, p.State, amountIn(p.Currency, p.UnitPrice), amountIn(p.Currency, p.Cash),
			p.ReservedUntil, p.CreatedAt, p.PaidAt, p.TraceID, p.PaymentReference, p.PaymentStatus, append([]int{}, p.TicketNumbers...), p.TicketsInForce})
	}
	return pageBody[purchaseBody]{items, nextOf(found, page, func(p raffles.Purchase) string { return p.ID }), traceOf(r)}, nil
}

type ticketBody struct {
	ID      string  `json:"ticket_id"`
	Number  int     `json:"ticket_number"`
	Status  string  `json:"status"`
	OrderID *string `json:"order_id"`
}

type holdingBody struct {
	RaffleID     string       `json:"raffle_id"`
	Code         string       `json:"raffle_code"`
	Title        string       `json:"title"`
	Status       string       `json:"status"`
	EndsAt       time.Time    `json:"ends_at"`
	TotalTickets int          `json:"total_tickets"`
	TicketsSold  int          `json:"tickets_sold"`
	Own          int          `json:"own_tickets"`
	OwnInForce   int          `json:"own_tickets_in_force"`
	Tickets      []ticketBody `json:"tickets"`
}

func (s *server) listHoldings(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	page, err := pageOf(r.URL.Query())
	if err != nil {
		return nil, err
	}
	found, err := s.raffles.Holdings(r.Context(), actor, page)
	if err != nil {
		return nil, err
	}
	items := make([]holdingBody, 0, len(found))
	for _, h := range found {
		tickets := make([]ticketBody, 0, len(h.Tickets))
		for _, ticket := range h.Tickets {
			tickets = append(tickets, ticketBody(ticket))
		}
		items = append(items, holdingBody{h.RaffleID, h.Code, h.Title, h.Status, h.EndsAt, h.TotalTickets, h.TicketsSold, h.Own, h.OwnInForce, tickets})
	}
	return pageBody[holdingBody]{items, nextOf(found, page, func(h raffles.Holding) string { return h.RaffleID }), traceOf(r)}, nil
}

type pendingBody struct {
	Code          string  `json:"document_code"`
	Title         string  `json:"title"`
	VersionID     *string `json:"version_id"`
	VersionNumber *int    `json:"version_number"`
	BodyHash      *string `json:"body_hash"`
	Reason        string  `json:"reason"`
}

func (s *server) getLegalGate(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	query := r.URL.Query()
	action, raffleID := query.Get("action"), query.Get("raffle_id")
	aboutRaffle, known := needsRaffle[action]
	if !known || query.Has("raffle_id") != aboutRaffle || aboutRaffle && !uuidPattern.MatchString(raffleID) {
		return nil, invalid(unreadableMessage)
	}
	found, err := s.raffles.PendingDocuments(r.Context(), actor, action, raffleID)
	if err != nil {
		return nil, err
	}
	missing := make([]pendingBody, 0, len(found))
	for _, document := range found {
		missing = append(missing, pendingBody(document))
	}
	return struct {
		Missing []pendingBody `json:"missing"`
		TraceID string        `json:"trace_id"`
	}{missing, traceOf(r)}, nil
}
