package httpapi

import (
	"encoding/base64"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/liboxapp/libox/backend/internal/raffles"
)

const (
	defaultPage = 20
	maxPage     = 100

	cursorSeparator = "|"
)

func (s *server) raffleReads(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v2/raffles/{id}/management", s.handle(http.StatusOK, s.getManagement))
	mux.HandleFunc("GET /api/v2/valuations/{id}", s.handle(http.StatusOK, s.getValuation))
	mux.HandleFunc("GET /api/v2/clients/{id}/raffles", s.handle(http.StatusOK, s.listClientRaffles))
}

func amountIn(currency string, amount raffles.Money) moneyBody {
	return moneyBody{strconv.FormatInt(amount, 10), currency}
}

func optionalAmount(currency string, amount *raffles.Money) *moneyBody {
	if amount == nil {
		return nil
	}
	body := amountIn(currency, *amount)
	return &body
}

// cursorOf writes where a page ends. It is opaque for whoever carries it back.
func cursorOf(at raffles.Position) string {
	return base64.RawURLEncoding.EncodeToString([]byte(at.CreatedAt.UTC().Format(time.RFC3339Nano) + cursorSeparator + at.ID))
}

func positionOf(cursor string) (*raffles.Position, bool) {
	text, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil {
		return nil, false
	}
	instant, id, _ := strings.Cut(string(text), cursorSeparator)
	createdAt, err := time.Parse(time.RFC3339Nano, instant)
	if err != nil || !uuidPattern.MatchString(id) {
		return nil, false
	}
	return &raffles.Position{CreatedAt: createdAt, ID: id}, true
}

func pageOf(query url.Values) (raffles.Page, error) {
	page := raffles.Page{Limit: defaultPage}
	if query.Has("limit") {
		limit, err := strconv.Atoi(query.Get("limit"))
		if err != nil || limit < 1 || limit > maxPage {
			return raffles.Page{}, invalid("Pide entre 1 y 100 sorteos por página.")
		}
		page.Limit = limit
	}
	if query.Has("cursor") {
		after, ok := positionOf(query.Get("cursor"))
		if !ok {
			return raffles.Page{}, invalid("Esa página de la lista no existe. Vuelve al principio.")
		}
		page.After = after
	}
	return page, nil
}

// --- endpoints --------------------------------------------------------------------------

type prizeBody struct {
	ID            string    `json:"prize_id"`
	Title         string    `json:"title"`
	Description   *string   `json:"description"`
	Category      string    `json:"category"`
	DeclaredValue moneyBody `json:"declared_value"`
}

type termsBody struct {
	ID                string     `json:"terms_id"`
	Version           int        `json:"version"`
	TemplateVersionID string     `json:"template_version_id"`
	Content           string     `json:"content"`
	ContentHash       string     `json:"content_hash"`
	FrozenAt          *time.Time `json:"frozen_at"`
}

func (s *server) getManagement(r *http.Request) (any, error) {
	actor, raffleID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	m, err := s.raffles.Management(r.Context(), actor, raffleID)
	if err != nil {
		return nil, err
	}
	body := struct {
		RaffleID string `json:"raffle_id"`
		Code     string `json:"raffle_code"`
		Slug     string `json:"slug"`
		Title    string `json:"title"`
		Status   string `json:"status"`
		ClientID string `json:"client_id"`
		// RaffleTraceID goes with the next steps of the raffle. TraceID is the one of this request.
		RaffleTraceID     string       `json:"raffle_trace_id"`
		TicketPrice       moneyBody    `json:"ticket_price"`
		TotalTickets      int          `json:"total_tickets"`
		GrossRequired     moneyBody    `json:"gross_required"`
		Fee               moneyBody    `json:"libox_fee"`
		ClientNet         moneyBody    `json:"client_net"`
		EndsAt            time.Time    `json:"ends_at"`
		PublishedAt       *time.Time   `json:"published_at"`
		Prize             prizeBody    `json:"prize"`
		ValuationID       *string      `json:"valuation_id"`
		AffidavitAccepted bool         `json:"affidavit_accepted"`
		Terms             *termsBody   `json:"terms"`
		Minimum           *minimumBody `json:"minimum"`
		TraceID           string       `json:"trace_id"`
	}{
		RaffleID: m.ID, Code: m.Code, Slug: m.Slug, Title: m.Title, Status: m.Status, ClientID: m.ClientID, RaffleTraceID: m.TraceID,
		TicketPrice: amountIn(m.Currency, m.TicketPrice), TotalTickets: m.TotalTickets, GrossRequired: amountIn(m.Currency, m.GrossRequired),
		Fee: amountIn(m.Currency, m.Fee), ClientNet: amountIn(m.Currency, m.ClientNet), EndsAt: m.EndsAt, PublishedAt: m.PublishedAt,
		Prize:       prizeBody{m.Prize.ID, m.Prize.Title, m.Prize.Description, m.Prize.Category, amountIn(m.Currency, m.Prize.DeclaredValue)},
		ValuationID: m.ValuationID, AffidavitAccepted: m.AffidavitAccepted, TraceID: traceOf(r),
	}
	if m.Terms != nil {
		terms := termsBody(*m.Terms)
		body.Terms = &terms
	}
	if m.Minimum != nil {
		body.Minimum = &minimumBody{int32(m.Minimum.Tickets), amountIn(m.Currency, m.Minimum.Amount)}
	}
	return body, nil
}

type referenceBody struct {
	ID          string    `json:"reference_id"`
	SourceName  string    `json:"source_name"`
	SourceURL   string    `json:"source_url"`
	Price       moneyBody `json:"price"`
	CapturedOn  string    `json:"captured_on"`
	AuthorParty string    `json:"author_party"`
}

func (s *server) getValuation(r *http.Request) (any, error) {
	actor, valuationID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	v, err := s.raffles.ReadValuation(r.Context(), actor, valuationID)
	if err != nil {
		return nil, err
	}
	references := make([]referenceBody, 0, len(v.References))
	for _, m := range v.References {
		references = append(references, referenceBody{m.ID, m.SourceName, m.SourceURL, amountIn(m.Currency, m.Price), m.CapturedOn, m.AuthorParty})
	}
	return struct {
		ValuationID     string          `json:"valuation_id"`
		PrizeID         string          `json:"prize_id"`
		RaffleID        string          `json:"raffle_id"`
		Band            string          `json:"band"`
		DeclaredValue   moneyBody       `json:"declared_value"`
		Outcome         string          `json:"outcome"`
		ApprovedValue   *moneyBody      `json:"approved_value"`
		MedianReference *moneyBody      `json:"median_reference"`
		DeviationBP     *int            `json:"deviation_bp"`
		DecidedAt       *time.Time      `json:"decided_at"`
		References      []referenceBody `json:"references"`
		TraceID         string          `json:"trace_id"`
	}{v.ID, v.PrizeID, v.RaffleID, v.Band, amountIn(v.Currency, v.DeclaredValue), v.Outcome, optionalAmount(v.Currency, v.ApprovedValue),
		optionalAmount(v.Currency, v.MedianReference), v.DeviationBP, v.DecidedAt, references, traceOf(r)}, nil
}

type summaryBody struct {
	ID           string     `json:"raffle_id"`
	Code         string     `json:"raffle_code"`
	Title        string     `json:"title"`
	Status       string     `json:"status"`
	EndsAt       time.Time  `json:"ends_at"`
	PublishedAt  *time.Time `json:"published_at"`
	TotalTickets int        `json:"total_tickets"`
	TicketsSold  int        `json:"tickets_sold"`
	CreatedAt    time.Time  `json:"created_at"`
}

func (s *server) listClientRaffles(r *http.Request) (any, error) {
	actor, clientID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	page, err := pageOf(r.URL.Query())
	if err != nil {
		return nil, err
	}
	found, err := s.raffles.ClientRaffles(r.Context(), actor, clientID, page)
	if err != nil {
		return nil, err
	}
	items := make([]summaryBody, 0, len(found))
	for _, raffle := range found {
		items = append(items, summaryBody(raffle))
	}
	// A page that is not full is the last one. After a full one there may be nothing left.
	var next *string
	if len(found) == page.Limit {
		last := found[len(found)-1]
		cursor := cursorOf(raffles.Position{CreatedAt: last.CreatedAt, ID: last.ID})
		next = &cursor
	}
	return struct {
		Raffles []summaryBody `json:"raffles"`
		Next    *string       `json:"next_cursor"`
		TraceID string        `json:"trace_id"`
	}{items, next, traceOf(r)}, nil
}
