package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/raffles"
)

const (
	raffleID    = "b1000000-0000-4000-8000-000000000001"
	prizeID     = "b2000000-0000-4000-8000-000000000001"
	valuationID = "b3000000-0000-4000-8000-000000000001"
	orderID     = "b4000000-0000-4000-8000-000000000001"
	documentID  = "b5000000-0000-4000-8000-000000000001"
	newID       = "b6000000-0000-4000-8000-000000000001"

	// printf '%s' '{"raffle_id": "b1000000-0000-4000-8000-000000000001", "quantity": 2}' | shasum -a 256
	orderHash = "aad24e77841cdfd34e4707de805cebcdfac61fd25b42d047a655aa6e842f2676"
)

var (
	evidence = strings.Repeat("0a", 32)
	instant  = time.Date(2099, 1, 5, 12, 0, 0, 0, time.UTC)
)

// raffleCall is one use of the raffle service, with its arguments in order.
type raffleCall struct {
	method string
	args   []any
}

type fakeRaffles struct {
	calls      []raffleCall
	err        error
	decision   raffles.Decision
	settlement raffles.Settlement
	managed    raffles.Managed
	valuation  raffles.ValuationDetail
	found      []raffles.Summary
	published  raffles.Published
	listed     []raffles.Listed
	waiting    []raffles.Waiting
	purchases  []raffles.Purchase
	holdings   []raffles.Holding
	pending    []raffles.PendingDocument
}

func (f *fakeRaffles) record(method string, args ...any) error {
	f.calls = append(f.calls, raffleCall{method, args})
	return f.err
}

func (f *fakeRaffles) Create(_ context.Context, actor raffles.Actor, trace string, draft raffles.Draft) (raffles.Created, error) {
	return raffles.Created{RaffleID: raffleID, PrizeID: prizeID, Code: "LBX-202612-AB12C", GrossRequired: 100000, Fee: 20000, ClientNet: 80000, TotalTickets: 100},
		f.record("Create", actor, trace, draft)
}

func (f *fakeRaffles) DraftTerms(_ context.Context, actor raffles.Actor, raffle, content, template string) (string, error) {
	return newID, f.record("DraftTerms", actor, raffle, content, template)
}

func (f *fakeRaffles) Move(_ context.Context, actor raffles.Actor, trace, raffle string, trigger raffles.Trigger, reason string) (raffles.Moved, error) {
	return raffles.Moved{TransitionID: newID, Status: "NEXT"}, f.record("Move", actor, trace, raffle, trigger, reason)
}

func (f *fakeRaffles) OpenValuation(_ context.Context, actor raffles.Actor, trace, prize string) (raffles.Valuation, error) {
	return raffles.Valuation{ID: valuationID, Band: "V1", Created: true}, f.record("OpenValuation", actor, trace, prize)
}

func (f *fakeRaffles) AddReference(_ context.Context, actor raffles.Actor, valuation string, reference raffles.Reference) (string, error) {
	return newID, f.record("AddReference", actor, valuation, reference)
}

func (f *fakeRaffles) ApproveValuation(_ context.Context, actor raffles.Actor, valuation string, value raffles.Money, reason string) (raffles.Decision, error) {
	return f.decision, f.record("ApproveValuation", actor, valuation, value, reason)
}

func (f *fakeRaffles) Accept(_ context.Context, actor raffles.Actor, trace string, acceptance raffles.Acceptance) (string, error) {
	return newID, f.record("Accept", actor, trace, acceptance)
}

func (f *fakeRaffles) Publish(_ context.Context, actor raffles.Actor, trace, raffle string, terms *raffles.Terms, reason string) (raffles.Moved, error) {
	return raffles.Moved{TransitionID: newID, Status: "ACTIVE"}, f.record("Publish", actor, trace, raffle, terms, reason)
}

func (f *fakeRaffles) Order(_ context.Context, actor raffles.Actor, trace string, request raffles.OrderRequest) (raffles.Order, error) {
	return raffles.Order{ID: orderID, Cash: 1000, Currency: "PEN", ReservedUntil: &instant, Created: true}, f.record("Order", actor, trace, request)
}

func (f *fakeRaffles) RegisterPayment(_ context.Context, actor raffles.Actor, order string) (raffles.Payment, error) {
	return raffles.Payment{ID: newID, Provider: "mercadopago", Reference: "LOCAL-1"}, f.record("RegisterPayment", actor, order)
}

func (f *fakeRaffles) CheckPayment(_ context.Context, actor raffles.Actor, order string) error {
	return f.record("CheckPayment", actor, order)
}

func (f *fakeRaffles) ApprovePayment(_ context.Context, trace string, notice raffles.Notice) (raffles.Settlement, error) {
	return f.settlement, f.record("ApprovePayment", trace, notice)
}

func (f *fakeRaffles) Management(_ context.Context, actor raffles.Actor, raffle string) (raffles.Managed, error) {
	return f.managed, f.record("Management", actor, raffle)
}

func (f *fakeRaffles) ReadValuation(_ context.Context, actor raffles.Actor, valuation string) (raffles.ValuationDetail, error) {
	return f.valuation, f.record("ReadValuation", actor, valuation)
}

func (f *fakeRaffles) ClientRaffles(_ context.Context, actor raffles.Actor, client string, page raffles.Page) ([]raffles.Summary, error) {
	return f.found, f.record("ClientRaffles", actor, client, page)
}

func (f *fakeRaffles) OnSale(_ context.Context, page raffles.PositionPage) ([]raffles.Listed, error) {
	return f.listed, f.record("OnSale", page)
}

func (f *fakeRaffles) Waiting(_ context.Context, actor raffles.Actor, page raffles.PositionPage) ([]raffles.Waiting, error) {
	return f.waiting, f.record("Waiting", actor, page)
}

func (f *fakeRaffles) Published(_ context.Context, raffle string) (raffles.Published, error) {
	return f.published, f.record("Published", raffle)
}

func (f *fakeRaffles) Purchases(_ context.Context, actor raffles.Actor, raffle string, page raffles.Page) ([]raffles.Purchase, error) {
	return f.purchases, f.record("Purchases", actor, raffle, page)
}

func (f *fakeRaffles) Holdings(_ context.Context, actor raffles.Actor, page raffles.Page) ([]raffles.Holding, error) {
	return f.holdings, f.record("Holdings", actor, page)
}

func (f *fakeRaffles) PendingDocuments(_ context.Context, actor raffles.Actor, action, raffle string) ([]raffles.PendingDocument, error) {
	return f.pending, f.record("PendingDocuments", actor, action, raffle)
}

const draftBody = `{"client_id": "` + clientID + `", "title": " Sorteo de prueba ", "slug": "sorteo-de-prueba",
	"target_net": {"amount": "80000", "currency": "PEN"}, "ticket_price": {"amount": "1000", "currency": "PEN"},
	"unclaimed_route": "CANCEL", "ends_at": "2099-01-05T07:00:00-05:00",
	"prize": {"category": "P_A", "regime": "EXISTENTE", "title": "Bicicleta", "description": "Nueva", "declared_value": {"amount": "50000", "currency": "PEN"}}}`

func draftArgument() raffles.Draft {
	return raffles.Draft{ClientID: clientID, Title: "Sorteo de prueba", Slug: "sorteo-de-prueba", TargetNet: 80000, TicketPrice: 1000,
		UnclaimedRoute: "CANCEL", EndsAt: instant,
		Prize: raffles.Prize{Category: "P_A", Regime: "EXISTENTE", Title: "Bicicleta", Description: "Nueva", DeclaredValue: 50000}}
}

// Every endpoint passes what arrives to its operation and answers all that the operation returned.
func TestRaffleEndpoints(t *testing.T) {
	total := raffles.Money(50000)
	approved := raffles.Decision{Outcome: "APPROVED", RaffleID: raffleID, ApprovedTotal: &total, Minimum: &raffles.Minimum{Tickets: 63, Amount: 62500}}
	suspended, selfExcluded := "ERR_MARKET_SUSPENDED", "ERR_ORDER_SELF_EXCLUDED"
	trace := `"trace_id": "` + traceID + `"`
	moved := `{"raffle_id": "` + raffleID + `", "transition_id": "` + newID + `", "status": "NEXT", ` + trace + `}`
	published := strings.Replace(moved, "NEXT", "ACTIVE", 1)

	for name, test := range map[string]struct {
		path, body string
		fake       fakeRaffles
		status     int
		want       string
		call       raffleCall
	}{
		"create": {"/raffles", draftBody, fakeRaffles{}, 201, `{"raffle_id": "` + raffleID + `", "prize_id": "` + prizeID + `", "raffle_code": "LBX-202612-AB12C",
			"gross_required": {"amount": "100000", "currency": "PEN"}, "libox_fee": {"amount": "20000", "currency": "PEN"},
			"client_net": {"amount": "80000", "currency": "PEN"}, "total_tickets": 100, ` + trace + `}`,
			raffleCall{"Create", []any{owner, traceID, draftArgument()}}},
		"terms, untouched": {"/raffles/" + raffleID + "/terms", `{"content": " Bases \n", "template_version_id": "` + documentID + `"}`, fakeRaffles{}, 201,
			`{"terms_id": "` + newID + `", ` + trace + `}`, raffleCall{"DraftTerms", []any{owner, raffleID, " Bases \n", documentID}}},
		"submit": {"/raffles/" + raffleID + "/submit", ``, fakeRaffles{}, 200, moved,
			raffleCall{"Move", []any{owner, traceID, raffleID, raffles.Submit, ""}}},
		"open valuation": {"/prizes/" + prizeID + "/valuations", ``, fakeRaffles{}, 201,
			`{"valuation_id": "` + valuationID + `", "band": "V1", "created": true, ` + trace + `}`, raffleCall{"OpenValuation", []any{owner, traceID, prizeID}}},
		"reference": {"/valuations/" + valuationID + "/references",
			`{"source_name": "Comercio", "source_url": "https://comercio.test/a?b=1", "price": {"amount": "50000", "currency": "PEN"}, "captured_on": "2026-12-26"}`,
			fakeRaffles{}, 201, `{"reference_id": "` + newID + `", ` + trace + `}`,
			raffleCall{"AddReference", []any{owner, valuationID, raffles.Reference{SourceName: "Comercio", SourceURL: "https://comercio.test/a?b=1", Price: 50000, CapturedOn: "2026-12-26"}}}},
		"approved": {"/valuations/" + valuationID + "/decisions", `{"outcome": "APPROVED", "approved_value": {"amount": "50000", "currency": "PEN"}, "reason": " Contrastado "}`,
			fakeRaffles{decision: approved}, 201, `{"valuation_id": "` + valuationID + `", "raffle_id": "` + raffleID + `", "outcome": "APPROVED",
			"approved_total": {"amount": "50000", "currency": "PEN"}, "minimum": {"tickets": 63, "amount": {"amount": "62500", "currency": "PEN"}}, ` + trace + `}`,
			raffleCall{"ApproveValuation", []any{owner, valuationID, raffles.Money(50000), "Contrastado"}}},
		"not approved": {"/valuations/" + valuationID + "/decisions", `{"outcome": "APPROVED", "approved_value": {"amount": "1", "currency": "PEN"}, "reason": "x"}`,
			fakeRaffles{decision: raffles.Decision{Outcome: "PENDING", RaffleID: raffleID}}, 201,
			`{"valuation_id": "` + valuationID + `", "raffle_id": "` + raffleID + `", "outcome": "PENDING", "approved_total": null, "minimum": null, ` + trace + `}`,
			raffleCall{"ApproveValuation", []any{owner, valuationID, raffles.Money(1), "x"}}},
		"valuation gate": {"/raffles/" + raffleID + "/valuation-gate/decisions", `{"outcome": "PASSED"}`, fakeRaffles{}, 201, moved,
			raffleCall{"Move", []any{owner, traceID, raffleID, raffles.PassValuation, ""}}},
		"legal gate": {"/raffles/" + raffleID + "/legal-gate/decisions", `{"outcome": "PASSED", "reason": " Requisitos vistos "}`, fakeRaffles{}, 201, moved,
			raffleCall{"Move", []any{owner, traceID, raffleID, raffles.PassLegalGate, "Requisitos vistos"}}},
		"acceptance of a person": {"/legal/acceptances", `{"document_version_id": "` + documentID + `", "evidence_hash": "` + evidence + `"}`, fakeRaffles{}, 201,
			`{"acceptance_id": "` + newID + `", "document_version_id": "` + documentID + `", ` + trace + `}`,
			raffleCall{"Accept", []any{owner, traceID, raffles.Acceptance{DocumentVersionID: documentID, EvidenceHash: evidence}}}},
		"acceptance of an organizer": {"/legal/acceptances", `{"document_version_id": "` + documentID + `", "evidence_hash": "` + evidence + `", "client_id": "` + clientID + `", "scope_raffle_id": "` + raffleID + `"}`,
			fakeRaffles{}, 201, `{"acceptance_id": "` + newID + `", "document_version_id": "` + documentID + `", ` + trace + `}`,
			raffleCall{"Accept", []any{owner, traceID, raffles.Acceptance{DocumentVersionID: documentID, EvidenceHash: evidence, ClientID: clientID, RaffleID: raffleID}}}},
		"publish": {"/raffles/" + raffleID + "/moderation/decisions",
			`{"outcome": "APPROVE_IMMEDIATE", "terms": " Bases \n", "minimum": {"tickets": 63, "amount": {"amount": "62500", "currency": "PEN"}}}`, fakeRaffles{}, 201, published,
			raffleCall{"Publish", []any{owner, traceID, raffleID, &raffles.Terms{Content: " Bases \n", Minimum: raffles.Minimum{Tickets: 63, Amount: 62500}}, ""}}},
		"publish without terms": {"/raffles/" + raffleID + "/moderation/decisions", `{"outcome": "APPROVE_IMMEDIATE"}`, fakeRaffles{}, 201, published,
			raffleCall{"Publish", []any{owner, traceID, raffleID, (*raffles.Terms)(nil), ""}}},
		"payment": {"/local/orders/" + orderID + "/payments", ``, fakeRaffles{}, 201,
			`{"payment_id": "` + newID + `", "order_id": "` + orderID + `", "provider": "mercadopago", "provider_reference": "LOCAL-1", ` + trace + `}`,
			raffleCall{"RegisterPayment", []any{owner, orderID}}},
		"payment check": {"/local/orders/" + orderID + "/payment-checks", ``, fakeRaffles{}, 200,
			`{"order_id": "` + orderID + `", ` + trace + `}`,
			raffleCall{"CheckPayment", []any{owner, orderID}}},
		"settled": {"/local/payment-approvals", `{"provider_reference": "LOCAL-1", "amount": {"amount": "1000", "currency": "PEN"}}`,
			fakeRaffles{settlement: raffles.Settlement{PaymentID: newID, OrderID: orderID, ApprovedAt: &instant, TicketIDs: []string{prizeID}, Created: true, Applied: true}}, 200,
			`{"payment_id": "` + newID + `", "order_id": "` + orderID + `", "approved_at": "2099-01-05T12:00:00Z", "ticket_ids": ["` + prizeID + `"], "created": true, "applied": true, "rejection_code": null, ` + trace + `}`,
			raffleCall{"ApprovePayment", []any{traceID, raffles.Notice{Reference: "LOCAL-1", Amount: 1000, Currency: "PEN"}}}},
		"money of somebody self-excluded": {"/local/payment-approvals", `{"provider_reference": "LOCAL-1", "amount": {"amount": "1000", "currency": "PEN"}}`,
			fakeRaffles{settlement: raffles.Settlement{PaymentID: newID, OrderID: orderID, Created: true, RejectionCode: &selfExcluded}}, 200,
			`{"payment_id": "` + newID + `", "order_id": "` + orderID + `", "approved_at": null, "ticket_ids": [], "created": true, "applied": false, "rejection_code": "ERR_LIMIT_SELF_EXCLUDED", ` + trace + `}`,
			raffleCall{"ApprovePayment", []any{traceID, raffles.Notice{Reference: "LOCAL-1", Amount: 1000, Currency: "PEN"}}}},
		"money without a ticket": {"/local/payment-approvals", `{"provider_reference": "LOCAL-1", "amount": {"amount": "1000", "currency": "PEN"}}`,
			fakeRaffles{settlement: raffles.Settlement{PaymentID: newID, OrderID: orderID, Created: true, RejectionCode: &suspended}}, 200,
			`{"payment_id": "` + newID + `", "order_id": "` + orderID + `", "approved_at": null, "ticket_ids": [], "created": true, "applied": false, "rejection_code": "ERR_MARKET_SUSPENDED", ` + trace + `}`,
			raffleCall{"ApprovePayment", []any{traceID, raffles.Notice{Reference: "LOCAL-1", Amount: 1000, Currency: "PEN"}}}},
	} {
		t.Run(name, func(t *testing.T) {
			api := newTestAPI()
			*api.raffles = test.fake
			assertJSON(t, api.do("POST", "/api/v2"+test.path, ownerID, test.body), test.status, test.want)
			if want := []raffleCall{test.call}; !reflect.DeepEqual(api.raffles.calls, want) {
				t.Errorf("calls %+v\nwant  %+v", api.raffles.calls, want)
			}

			// What the database refuses is never told as done.
			api.raffles.err = &raffles.Error{Code: "ERR_MARKET_SUSPENDED"}
			assertError(t, api.do("POST", "/api/v2"+test.path, ownerID, test.body), http.StatusServiceUnavailable, "ERR_MARKET_SUSPENDED")
		})
	}
}

func (api *testAPI) order(key, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest("POST", "/api/v2/orders", strings.NewReader(body))
	request.Host = "127.0.0.1:8080"
	request.Header.Set("X-Trace-Id", traceID)
	request.Header.Set("Authorization", "Bearer "+ownerID)
	if key != "" {
		request.Header.Set("Idempotency-Key", key)
	}
	response := httptest.NewRecorder()
	api.handler.ServeHTTP(response, request)
	return response
}

func TestAnOrderCarriesTheKeyAndTheHashOfWhatArrived(t *testing.T) {
	const body = `{"raffle_id": "` + raffleID + `", "quantity": 2}`
	api := newTestAPI()
	assertJSON(t, api.order("key-1", body), http.StatusCreated, `{"order_id": "`+orderID+`", "raffle_id": "`+raffleID+`", "quantity": 2,
		"cash_amount": {"amount": "1000", "currency": "PEN"}, "reserved_until": "2099-01-05T12:00:00Z", "created": true, "trace_id": "`+traceID+`"}`)
	want := []raffleCall{{"Order", []any{owner, traceID, raffles.OrderRequest{RaffleID: raffleID, Quantity: 2, IdempotencyKey: "key-1", RequestHash: orderHash}}}}
	if !reflect.DeepEqual(api.raffles.calls, want) {
		t.Errorf("calls %+v\nwant  %+v", api.raffles.calls, want)
	}

	longest := strings.Repeat("k", 120) // what the column holds
	if response := api.order(longest, body); response.Code != http.StatusCreated {
		t.Errorf("a key of 120 characters answers %d", response.Code)
	}

	for name, key := range map[string]string{"no key": "", "blank": "  ", "too long": longest + "k", "not text": "k\xff"} {
		api := newTestAPI()
		assertError(t, api.order(key, body), http.StatusBadRequest, codeInvalidRequest)
		if len(api.raffles.calls) != 0 {
			t.Errorf("%s: the service was called", name)
		}
	}
}

func TestRaffleRequestsWithABadFormNeverReachTheService(t *testing.T) {
	draft := func(old, new string) string {
		if !strings.Contains(draftBody, old) {
			t.Fatalf("%q is not in the draft", old)
		}
		return strings.Replace(draftBody, old, new, 1)
	}
	const (
		decision   = "/valuations/" + valuationID + "/decisions"
		reference  = "/valuations/" + valuationID + "/references"
		moderation = "/raffles/" + raffleID + "/moderation/decisions"
		value      = `"approved_value": {"amount": "1", "currency": "PEN"}`
		good       = `"source_name": "a", "source_url": "https://a.test", "price": {"amount": "1", "currency": "PEN"}, "captured_on": "2026-12-26"`
	)
	for _, test := range []struct{ path, body string }{
		{"/raffles", `{}`},
		{"/raffles", draft(clientID, "nadie")},
		{"/raffles", draft(" Sorteo de prueba ", "  ")},
		{"/raffles", draft("Sorteo de prueba", strings.Repeat("a", 141))},
		{"/raffles", draft("Sorteo de prueba", "Sor\u200bteo")},
		{"/raffles", draft("sorteo-de-prueba", "Sorteo de prueba")},
		{"/raffles", draft("sorteo-de-prueba", "-sorteo")},
		{"/raffles", draft("sorteo-de-prueba", raffleID)}, // its page would be asked for by an id
		{"/raffles", draft("sorteo-de-prueba", strings.Repeat("a", 161))},
		{"/raffles", draft(`"80000"`, `80000`)},
		{"/raffles", draft(`"80000"`, `"800.00"`)},
		{"/raffles", draft(`"80000"`, `"-1"`)},
		{"/raffles", draft(`"80000"`, `"080"`)},
		{"/raffles", draft(`"80000"`, `""`)},
		{"/raffles", draft(`"80000"`, `"9223372036854775808"`)}, // one more than an int64 holds
		{"/raffles", draft(`"PEN"`, `"USD"`)},
		{"/raffles", draft(`"unclaimed_route"`, `"no_existe": 1, "unclaimed_route"`)},
		{"/raffles", draft("CANCEL", "KEEP")},
		{"/raffles", draft("P_A", "P_Z")},
		{"/raffles", draft("EXISTENTE", "NUEVO")},
		{"/raffles", draft("2099-01-05T07:00:00-05:00", "2099-01-05")},
		{"/raffles", draft("2099-01-05T07:00:00-05:00", "2026-01-05T07:00:00-05:00")}, // in the past
		{"/raffles", draft(`"80000"`, `"0"`)},
		{"/raffles", draft(`"1000"`, `"0"`)},
		{"/raffles", draft(`"50000"`, `"0"`)},
		{"/raffles", draft("Bicicleta", " ")},
		{"/raffles", draft("Bicicleta", strings.Repeat("a", 161))},
		{"/raffles", draft("Nueva", strings.Repeat("a", 2001))},
		{"/raffles", draft("Nueva", `a\u0000b`)},
		{"/raffles/" + raffleID + "/terms", `{"content": " \n", "template_version_id": "` + documentID + `"}`},
		{"/raffles/" + raffleID + "/terms", `{"content": "a\u0000b", "template_version_id": "` + documentID + `"}`},
		{"/raffles/" + raffleID + "/terms", `{"content": "Bases", "template_version_id": "1"}`},
		{"/raffles/" + raffleID + "/terms", `{"content": "` + strings.Repeat("a", 32<<10+1) + `", "template_version_id": "` + documentID + `"}`},
		{reference, strings.Replace(`{`+good+`}`, "https", "ftp", 1)},
		{reference, strings.Replace(`{`+good+`}`, "https://a.test", "https://", 1)},
		{reference, strings.Replace(`{`+good+`}`, "https://a.test", "https://a.test/"+strings.Repeat("a", 2000), 1)},
		{reference, strings.Replace(`{`+good+`}`, `"source_name": "a"`, `"source_name": " "`, 1)},
		{reference, strings.Replace(`{`+good+`}`, `"source_name": "a"`, `"source_name": "`+strings.Repeat("a", 121)+`"`, 1)},
		{reference, strings.Replace(`{`+good+`}`, "2026-12-26", "2026-02-30", 1)},
		{decision, `{"outcome": "REJECTED", "reason": "x"}`},
		{decision, `{"outcome": "APPROVED", "reason": "x"}`},
		{decision, `{"outcome": "APPROVED", ` + value + `, "reason": " "}`},
		{"/raffles/" + raffleID + "/valuation-gate/decisions", `{"outcome": "REJECTED"}`},
		{"/raffles/" + raffleID + "/legal-gate/decisions", `{}`},
		{"/raffles/" + raffleID + "/legal-gate/decisions", `{"outcome": "PASSED", "reason": "` + strings.Repeat("a", 2001) + `"}`},
		{moderation, `{"outcome": "APPROVE_SCHEDULED"}`},
		{moderation, `{"outcome": "APPROVE_IMMEDIATE", "terms": "Bases"}`},
		{moderation, `{"outcome": "APPROVE_IMMEDIATE", "minimum": {"tickets": 1, "amount": {"amount": "1", "currency": "PEN"}}}`},
		{moderation, `{"outcome": "APPROVE_IMMEDIATE", "terms": "Bases", "minimum": {"tickets": 1.5, "amount": {"amount": "1", "currency": "PEN"}}}`},
		{moderation, `{"outcome": "APPROVE_IMMEDIATE", "terms": "Bases", "minimum": {"tickets": 2147483648, "amount": {"amount": "1", "currency": "PEN"}}}`},
		{"/legal/acceptances", `{"document_version_id": "x", "evidence_hash": "` + evidence + `"}`},
		{"/legal/acceptances", `{"document_version_id": "` + documentID + `", "evidence_hash": "` + strings.ToUpper(evidence) + `"}`},
		{"/legal/acceptances", `{"document_version_id": "` + documentID + `", "evidence_hash": "` + evidence + `", "client_id": "x"}`},
		{"/legal/acceptances", `{"document_version_id": "` + documentID + `", "evidence_hash": "` + evidence + `", "scope_raffle_id": "x"}`},
		{"/orders", `{"raffle_id": "x", "quantity": 1}`},
		{"/orders", `{"raffle_id": "` + raffleID + `", "quantity": 0}`},
		{"/orders", `{"raffle_id": "` + raffleID + `", "quantity": 2147483648}`},
		{"/local/payment-approvals", `{"provider_reference": " ", "amount": {"amount": "1", "currency": "PEN"}}`},
		{"/local/payment-approvals", `{"provider_reference": "` + strings.Repeat("a", 121) + `", "amount": {"amount": "1", "currency": "PEN"}}`},
		{"/local/payment-approvals", `{"provider_reference": "LOCAL-1"}`},
	} {
		api := newTestAPI()
		response := api.do("POST", "/api/v2"+test.path, ownerID, test.body)
		if test.path == "/orders" {
			response = api.order("key-1", test.body)
		}
		var body map[string]map[string]string
		if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil || response.Code != http.StatusBadRequest || body["error"]["code"] != codeInvalidRequest {
			t.Errorf("POST %s %s\nanswers %d %s, want 400 %s", test.path, test.body, response.Code, response.Body, codeInvalidRequest)
		}
		if len(api.raffles.calls) != 0 {
			t.Errorf("POST %s %s\nreached the service: %+v", test.path, test.body, api.raffles.calls)
		}
	}
}

// The provider charged: whatever it says is for the database to compare, and a notice that cannot even
// be read leaves its reference in the log.
func TestANoticeIsNeverLostForItsForm(t *testing.T) {
	api := newTestAPI()
	api.do("POST", "/api/v2/local/payment-approvals", ownerID, `{"provider_reference": "LOCAL-1", "amount": {"amount": "1000", "currency": "USD"}}`)
	want := []raffleCall{{"ApprovePayment", []any{traceID, raffles.Notice{Reference: "LOCAL-1", Amount: 1000, Currency: "USD"}}}}
	if !reflect.DeepEqual(api.raffles.calls, want) {
		t.Errorf("calls %+v\nwant  %+v", api.raffles.calls, want)
	}

	for _, body := range []string{
		`{"provider_reference": "LOCAL-1", "amount": {"amount": "10.00", "currency": "PEN"}}`,
		`{"provider_reference": "LOCAL-1", "amount": {"amount": "1000", "currency": "soles"}}`,
		`{"provider_reference": "LOCAL-1", "amount": 1000}`,
		`{"status": "approved", "provider_reference": "LOCAL-1", "amount": {"amount": "1000", "currency": "PEN"}}`,
		`{"provider_reference": "LOCAL-1", "amount": {"amount": "10`,
		`{"provider_reference": "LOCAL-1", "note": "` + strings.Repeat("x", maxBodyBytes) + `"}`,
	} {
		api := newTestAPI()
		assertError(t, api.do("POST", "/api/v2/local/payment-approvals", ownerID, body), http.StatusBadRequest, codeInvalidRequest)
		log := api.log.String()
		if !strings.Contains(log, `"level":"ERROR"`) || !strings.Contains(log, "LOCAL-1") {
			t.Errorf("%.120s leaves %.400s", body, log)
		}
		if len(log) > 4*maxLoggedNotice {
			t.Errorf("a notice of %d bytes leaves %d in the log", len(body), len(log))
		}
	}
}

func TestRafflePathsNeedAnActorAndAnID(t *testing.T) {
	for _, path := range []string{"/raffles", "/raffles/x/terms", "/raffles/x/submit", "/prizes/x/valuations", "/valuations/x/references", "/valuations/x/decisions",
		"/raffles/x/valuation-gate/decisions", "/raffles/x/legal-gate/decisions", "/raffles/x/moderation/decisions", "/legal/acceptances", "/orders",
		"/local/orders/x/payments", "/local/orders/x/payment-checks", "/local/payment-approvals"} {
		api := newTestAPI()
		assertError(t, api.do("POST", "/api/v2"+path, "", `{}`), http.StatusUnauthorized, auth.CodeExpired)
		if strings.Contains(path, "/x/") {
			assertError(t, api.do("POST", "/api/v2"+path, ownerID, `{}`), http.StatusNotFound, codeNotFound)
		}
		if len(api.raffles.calls) != 0 {
			t.Errorf("%s reached the service: %+v", path, api.raffles.calls)
		}
	}
}

func TestRaffleRejections(t *testing.T) {
	for _, test := range []struct {
		code   string
		status int
		says   string
	}{
		{"ERR_MARKET_SUSPENDED", 503, "no está disponible"},
		{"ERR_OPER_BAND_UNSUPPORTED", 422, "S/ 1,000"},
		{"ERR_RAFFLE_TERMS_MISSING", 422, "bases"},
		{"ERR_LEGAL_ACCEPTANCE_REQUIRED", 422, "declaración jurada"},
		{"ERR_LEGAL_NO_EFFECTIVE_VERSION", 409, "no lo arregla"},
		{"ERR_LEGAL_NOT_EFFECTIVE", 409, "documento no está en vigor"},
		{"ERR_RAFFLE_SLUG_TAKEN", 409, "dirección"},
		{"ERR_RAFFLE_INVALID_TRANSITION", 409, "estado"},
		{"ERR_ORDER_INSUFFICIENT_INVENTORY", 409, "boletos"},
		{"ERR_ORDER_IDEMPOTENCY_CONFLICT", 409, "otra compra"},
		{"ERR_ORDER_SELF_PURCHASE", 403, "tu propio"},
		{"ERR_IDENTITY_VERIFICATION_REQUIRED", 403, "identidad"},
		{"ERR_COMPLIANCE_INCOME_SOURCE_REQUIRED", 422, "información"},
		{"ERR_COMPLIANCE_SOURCE_DECLARATION_REQUIRED", 428, "que declares el origen de los fondos"},
		{"ERR_COMPLIANCE_SOURCE_DOCUMENTATION_REQUIRED", 428, "documentación que respalde el origen de los fondos"},
		{"ERR_COMPLIANCE_PRIOR_APPROVAL_REQUIRED", 428, "una revisión previa"},
		{"ERR_RBAC_FORBIDDEN", 403, "permiso"},
		{"ERR_RAFFLE_REASON_REQUIRED", 400, "motivo"},
		{"ERR_ORDER_RESERVATION_EXPIRED", 409, "ya está pagada"}, // the database says the same of both
	} {
		api := newTestAPI()
		api.raffles.err = &raffles.Error{Code: test.code}
		message := assertError(t, api.do("POST", "/api/v2/raffles/"+raffleID+"/submit", ownerID, ""), test.status, test.code)
		if !strings.Contains(message, test.says) {
			t.Errorf("%s says %q, want something about %q", test.code, message, test.says)
		}
	}
	for _, code := range []string{"ERR_MARKET_UNCONFIGURED", "ERR_FEE_SCHEDULE_MISSING", "ERR_PAYMENT_CHANNEL_DISABLED"} {
		api := newTestAPI()
		api.raffles.err = &raffles.Error{Code: code}
		assertError(t, api.do("POST", "/api/v2/raffles/"+raffleID+"/submit", ownerID, ""), http.StatusInternalServerError, codeInternal)
		if !strings.Contains(api.log.String(), code) {
			t.Errorf("%s is not in the log", code)
		}
	}
}

func TestCreateExplainsWhatTheMarketDoesNotAdmit(t *testing.T) {
	api := newTestAPI()
	api.raffles.err = &raffles.Error{Code: "ERR_OPER_ARGUMENT"}
	message := assertError(t, api.do("POST", "/api/v2/raffles", ownerID, draftBody), http.StatusBadRequest, "ERR_OPER_ARGUMENT")
	if !strings.Contains(message, "precio del boleto") {
		t.Errorf("message %q does not say what to look at", message)
	}
}

func TestASuspendedMarketIsNotAnErrorOfTheService(t *testing.T) {
	api := newTestAPI()
	api.raffles.err = &raffles.Error{Code: "ERR_MARKET_SUSPENDED"}
	api.do("POST", "/api/v2/raffles/"+raffleID+"/submit", ownerID, "")
	if log := api.log.String(); !strings.Contains(log, `"level":"INFO"`) || strings.Contains(log, `"level":"ERROR"`) {
		t.Errorf("log %s", log)
	}
}
