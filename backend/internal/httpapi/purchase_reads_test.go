package httpapi

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/raffles"
)

const (
	catalogURL = "/api/v2/raffles"
	publicURL  = catalogURL + "/" + raffleID
	ordersURL  = "/api/v2/me/orders/" + raffleID
	ticketsURL = "/api/v2/me/tickets"
	gateURL    = "/api/v2/legal/gate"
)

func assertRaffleCalls(t *testing.T, api *testAPI, want ...raffleCall) {
	t.Helper()
	if !reflect.DeepEqual(api.raffles.calls, want) {
		t.Errorf("calls %+v, want %+v", api.raffles.calls, want)
	}
}

func TestAPublishedRaffleIsForAnybody(t *testing.T) {
	const start = `{"raffle_id": "` + raffleID + `", "raffle_code": "LBX-202612-AB12C", "slug": "sorteo", "title": "Sorteo", "status": "ACTIVE",
		"ticket_price": {"amount": "1000", "currency": "PEN"}, "ends_at": "2099-01-05T12:00:00Z", "published_at": "2099-01-05T12:00:00Z",
		"total_tickets": 100, "tickets_sold": 3, "tickets_available": 90, "claim_sla_days": 7, "delivery_sla_days": 30,
		"unclaimed_route": "CANCEL", "shipping_paid_by": "WINNER", "trace_id": "` + traceID + `", `

	api := newTestAPI()
	published := raffles.Published{Listed: raffles.Listed{ID: raffleID, Code: "LBX-202612-AB12C", Slug: "sorteo", Title: "Sorteo", Status: "ACTIVE", Currency: "PEN", TicketPrice: 1000,
		EndsAt: instant, TotalTickets: 100, TicketsSold: 3, TicketsAvailable: pointer(90)},
		PublishedAt: instant, ClaimDays: 7, DeliveryDays: 30, UnclaimedRoute: "CANCEL", ShippingPaidBy: "WINNER", PaymentOpen: true}
	api.raffles.published = published
	assertJSON(t, api.do("GET", publicURL, "", ""), http.StatusOK, start+`"sale_open": false, "payment_open": true, "market_open": false, "prize": null, "terms": null, "organizer": null, "minimum_tickets": null, "minimum_reached": null}`)
	assertRaffleCalls(t, api, raffleCall{"Published", []any{raffleID}})

	published.Prize = &raffles.PublishedPrize{Title: "Bicicleta", Description: pointer("Nueva"), Category: "P_A", Currency: "PEN", ApprovedValue: pointer(raffles.Money(50000))}
	published.Terms = &raffles.PublishedTerms{Version: 2, Content: " Bases \n", ContentHash: evidence, FrozenAt: instant}
	published.MinimumTickets, published.MinimumReached, published.SaleOpen = pointer(63), pointer(false), true
	published.PaymentOpen, published.MarketOpen, published.Organizer = false, true, pointer("Sorteos Rosa")
	api.raffles.published = published
	assertJSON(t, api.do("GET", publicURL, "", ""), http.StatusOK, start+`"sale_open": true, "payment_open": false, "market_open": true,
		"prize": {"title": "Bicicleta", "description": "Nueva", "category": "P_A", "approved_value": {"amount": "50000", "currency": "PEN"}},
		"terms": {"version": 2, "content": " Bases \n", "content_hash": "`+evidence+`", "frozen_at": "2099-01-05T12:00:00Z"},
		"minimum_tickets": 63, "minimum_reached": false, "organizer": {"display_name": "Sorteos Rosa"}}`)
}

func TestAPublishedRaffleIsFoundByAnyOfItsNames(t *testing.T) {
	for _, ref := range []string{raffleID, "un-sorteo", "LBX-202612-AB12C"} {
		api := newTestAPI()
		if status := api.do("GET", catalogURL+"/"+ref, "", "").Code; status != http.StatusOK {
			t.Errorf("%s: status %d", ref, status)
		}
		assertRaffleCalls(t, api, raffleCall{"Published", []any{ref}})
	}
	for _, ref := range []string{"un%20sorteo", "%00", "sorteo%2Fotro", strings.Repeat("a", 161)} {
		api := newTestAPI()
		assertError(t, api.do("GET", catalogURL+"/"+ref, "", ""), http.StatusNotFound, codeNotFound)
		assertRaffleCalls(t, api)
	}
}

func TestWhatIsForSaleIsForAnybody(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", catalogURL, "", ""), http.StatusOK, `{"items": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"OnSale", []any{raffles.PositionPage{Limit: 20}}})

	listed := raffles.Listed{ID: raffleID, Code: "LBX-202612-AB12C", Slug: "sorteo", Title: "Sorteo", Status: "ACTIVE", Currency: "PEN", TicketPrice: 1000,
		EndsAt: instant, TotalTickets: 100, TicketsSold: 3, TicketsAvailable: pointer(90), MinimumTickets: pointer(63), MinimumReached: pointer(false), Organizer: pointer("Sorteos Rosa"),
		Prize: &raffles.PublishedPrize{Title: "Bicicleta", Category: "P_A", Currency: "PEN", ApprovedValue: pointer(raffles.Money(50000))}}
	api.raffles.listed = []raffles.Listed{listed}
	assertJSON(t, api.do("GET", catalogURL, "", ""), http.StatusOK, `{"items": [{"raffle_id": "`+raffleID+`", "raffle_code": "LBX-202612-AB12C", "slug": "sorteo",
		"title": "Sorteo", "status": "ACTIVE", "ticket_price": {"amount": "1000", "currency": "PEN"}, "ends_at": "2099-01-05T12:00:00Z",
		"total_tickets": 100, "tickets_sold": 3, "tickets_available": 90, "minimum_tickets": 63, "minimum_reached": false, "organizer": {"display_name": "Sorteos Rosa"},
		"prize": {"title": "Bicicleta", "category": "P_A", "approved_value": {"amount": "50000", "currency": "PEN"}}}],
		"next_cursor": null, "trace_id": "`+traceID+`"}`)
}

func TestTheOrdersOfWhoeverAsksAreListed(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", ordersURL, ownerID, ""), http.StatusOK, `{"items": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"Purchases", []any{owner, raffleID, raffles.Page{Limit: 20}}})

	api.raffles.purchases = []raffles.Purchase{
		{ID: orderID, RaffleID: raffleID, Quantity: 2, Status: "PAID", State: "PAID", Currency: "PEN", UnitPrice: 1000, Cash: 2000, ReservedUntil: &instant, CreatedAt: instant,
			PaidAt: &instant, TraceID: raffleTrace, PaymentReference: pointer("LOCAL-1"), PaymentStatus: pointer("APPROVED"), TicketNumbers: []int{4, 7}, TicketsInForce: 2},
		{ID: newID, RaffleID: raffleID, Quantity: 1, Status: "PENDING_PAYMENT", State: "RESERVED", Currency: "PEN", UnitPrice: 1000, Cash: 1000, CreatedAt: instant, TraceID: raffleTrace},
	}
	assertJSON(t, api.do("GET", ordersURL, ownerID, ""), http.StatusOK, `{"items": [
		{"order_id": "`+orderID+`", "raffle_id": "`+raffleID+`", "quantity": 2, "status": "PAID", "purchase_state": "PAID", "unit_price": {"amount": "1000", "currency": "PEN"},
		 "cash_amount": {"amount": "2000", "currency": "PEN"}, "reserved_until": "2099-01-05T12:00:00Z", "created_at": "2099-01-05T12:00:00Z", "paid_at": "2099-01-05T12:00:00Z",
		 "order_trace_id": "`+raffleTrace+`", "payment_reference": "LOCAL-1", "payment_status": "APPROVED", "ticket_numbers": [4, 7], "tickets_in_force": 2},
		{"order_id": "`+newID+`", "raffle_id": "`+raffleID+`", "quantity": 1, "status": "PENDING_PAYMENT", "purchase_state": "RESERVED", "unit_price": {"amount": "1000", "currency": "PEN"},
		 "cash_amount": {"amount": "1000", "currency": "PEN"}, "reserved_until": null, "created_at": "2099-01-05T12:00:00Z", "paid_at": null,
		 "order_trace_id": "`+raffleTrace+`", "payment_reference": null, "payment_status": null, "ticket_numbers": [], "tickets_in_force": 0}],
		"next_cursor": null, "trace_id": "`+traceID+`"}`)
}

func TestTheTicketsOfWhoeverAsksAreListed(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", ticketsURL, ownerID, ""), http.StatusOK, `{"items": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"Holdings", []any{owner, raffles.Page{Limit: 20}}})

	api.raffles.holdings = []raffles.Holding{{RaffleID: raffleID, Code: "LBX-202612-AB12C", Title: "Sorteo", Status: "ACTIVE", EndsAt: instant, TotalTickets: 100, TicketsSold: 3,
		Own: 2, OwnInForce: 1, Tickets: []raffles.Ticket{{ID: newID, Number: 4, Status: "ISSUED", OrderID: pointer(orderID)}, {ID: prizeID, Number: 7, Status: "VOIDED"}}}}
	assertJSON(t, api.do("GET", ticketsURL, ownerID, ""), http.StatusOK, `{"items": [{"raffle_id": "`+raffleID+`", "raffle_code": "LBX-202612-AB12C", "title": "Sorteo",
		"status": "ACTIVE", "ends_at": "2099-01-05T12:00:00Z", "total_tickets": 100, "tickets_sold": 3, "own_tickets": 2, "own_tickets_in_force": 1,
		"tickets": [{"ticket_id": "`+newID+`", "ticket_number": 4, "status": "ISSUED", "order_id": "`+orderID+`"},
			{"ticket_id": "`+prizeID+`", "ticket_number": 7, "status": "VOIDED", "order_id": null}]}],
		"next_cursor": null, "trace_id": "`+traceID+`"}`)
}

// The next page starts after a position, not after a raffle: the last one may have closed meanwhile.
func TestWhatIsForSaleGoesByPages(t *testing.T) {
	closes := instant.Add(123456 * time.Microsecond)
	api := newTestAPI()
	api.raffles.listed = []raffles.Listed{{ID: newID, EndsAt: instant}, {ID: raffleID, EndsAt: closes}}
	var first struct {
		Next string `json:"next_cursor"`
	}
	if err := json.Unmarshal(api.do("GET", catalogURL+"?limit=2", "", "").Body.Bytes(), &first); err != nil || first.Next == "" {
		t.Fatalf("a full page has to give a cursor: %q, %v", first.Next, err)
	}

	api = newTestAPI()
	assertJSON(t, api.do("GET", catalogURL+"?limit=2&cursor="+first.Next, "", ""), http.StatusOK, `{"items": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"OnSale", []any{raffles.PositionPage{After: &raffles.Position{At: closes, ID: raffleID}, Limit: 2}}})

	for _, query := range []string{"?limit=0", "?limit=101", "?cursor=", "?cursor=" + raffleID, "?cursor=%00", "?cursor=" + first.Next + "x"} {
		api := newTestAPI()
		assertError(t, api.do("GET", catalogURL+query, "", ""), http.StatusBadRequest, codeInvalidRequest)
		assertRaffleCalls(t, api)
	}
}

func TestTheListsGoByPages(t *testing.T) {
	for path, last := range map[string]string{ordersURL: orderID, ticketsURL: raffleID} {
		api := newTestAPI()
		api.raffles.purchases = []raffles.Purchase{{ID: newID}, {ID: orderID}}
		api.raffles.holdings = []raffles.Holding{{RaffleID: newID}, {RaffleID: raffleID}}
		if body := api.do("GET", path+"?limit=2&cursor="+newID, ownerID, "").Body.String(); !strings.Contains(body, `"next_cursor":"`+last+`"`) {
			t.Errorf("%s: a full page has to give the cursor of its last row: %s", path, body)
		}
		if args := api.raffles.calls[0].args; !reflect.DeepEqual(args[len(args)-1], raffles.Page{After: pointer(newID), Limit: 2}) {
			t.Errorf("%s: asked for %+v", path, args)
		}

		api = newTestAPI()
		assertError(t, api.do("GET", path+"?limit=101", ownerID, ""), http.StatusBadRequest, codeInvalidRequest)
		assertRaffleCalls(t, api)
	}
}

func TestTheDocumentsThatAreMissing(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", gateURL+"?action=PURCHASE&raffle_id="+raffleID, ownerID, ""), http.StatusOK, `{"missing": [], "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"PendingDocuments", []any{owner, "PURCHASE", raffleID}})

	api = newTestAPI()
	api.raffles.pending = []raffles.PendingDocument{
		{Code: "RAFFLE_RULES", Title: "Reglamento", VersionID: pointer(documentID), VersionNumber: pointer(1), BodyHash: pointer(evidence), Reason: "NO_ACEPTADA"},
		{Code: "TERMS", Title: "Términos", Reason: "SIN_VERSION_VIGENTE"},
	}
	assertJSON(t, api.do("GET", gateURL+"?action=IDENTITY_VERIFICATION", ownerID, ""), http.StatusOK, `{"missing": [
		{"document_code": "RAFFLE_RULES", "title": "Reglamento", "version_id": "`+documentID+`", "version_number": 1, "body_hash": "`+evidence+`", "reason": "NO_ACEPTADA"},
		{"document_code": "TERMS", "title": "Términos", "version_id": null, "version_number": null, "body_hash": null, "reason": "SIN_VERSION_VIGENTE"}],
		"trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"PendingDocuments", []any{owner, "IDENTITY_VERIFICATION", ""}})
}

func TestTheGateIsAskedForSomethingItKnows(t *testing.T) {
	for _, query := range []string{"", "?action=", "?action=REGISTER&raffle_id=" + raffleID, "?action=PURCHASE", "?action=PUBLISH_RAFFLE&raffle_id=x",
		"?action=IDENTITY_VERIFICATION&raffle_id=" + raffleID} {
		api := newTestAPI()
		assertError(t, api.do("GET", gateURL+query, ownerID, ""), http.StatusBadRequest, codeInvalidRequest)
		assertRaffleCalls(t, api)
	}
}

// Nobody can accept what the catalog does not have: somebody at Libox has to know.
func TestACatalogWithoutDocumentsIsAnAlarm(t *testing.T) {
	api := newTestAPI()
	api.raffles.err = &raffles.Error{Code: "ERR_LEGAL_GATE_CATALOG_INCOMPLETE"}
	assertError(t, api.do("GET", gateURL+"?action=PURCHASE&raffle_id="+raffleID, ownerID, ""), http.StatusServiceUnavailable, "ERR_LEGAL_GATE_CATALOG_INCOMPLETE")
	if log := api.log.String(); !strings.Contains(log, `"level":"ERROR"`) {
		t.Errorf("the log is %s", log)
	}
}

func TestWhatIsNotPublicNeedsAnActor(t *testing.T) {
	for _, path := range []string{ordersURL, "/api/v2/me/orders/x", ticketsURL, gateURL + "?action=IDENTITY_VERIFICATION"} {
		api := newTestAPI()
		assertError(t, api.do("GET", path, "", ""), http.StatusUnauthorized, auth.CodeExpired)
		assertRaffleCalls(t, api)
	}
	assertError(t, newTestAPI().do("GET", "/api/v2/me/orders/x", ownerID, ""), http.StatusNotFound, codeNotFound)
}

func TestThePurchaseReadsPassOnWhatTheDatabaseRejects(t *testing.T) {
	for _, path := range []string{publicURL, gateURL + "?action=PURCHASE&raffle_id=" + raffleID} {
		api := newTestAPI()
		api.raffles.err = &raffles.Error{Code: codeNotFound}
		assertError(t, api.do("GET", path, ownerID, ""), http.StatusNotFound, codeNotFound)
	}
	for _, path := range []string{ordersURL, ticketsURL} {
		api := newTestAPI()
		api.raffles.err = &raffles.Error{Code: codeArgument}
		assertError(t, api.do("GET", path, ownerID, ""), http.StatusBadRequest, codeArgument)
	}
}
