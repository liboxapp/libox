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
	managementURL = "/api/v2/raffles/" + raffleID + "/management"
	valuationURL  = "/api/v2/valuations/" + valuationID
	listURL       = clientURL + "/raffles"
	queueURL      = "/api/v2/staff/raffles/pending"
	raffleTrace   = "b7000000-0000-4000-8000-000000000001"
)

func pointer[T any](value T) *T { return &value }

func draftRead() raffles.Managed {
	return raffles.Managed{ID: raffleID, Code: "LBX-202612-AB12C", Slug: "sorteo", Title: "Sorteo", Status: "DRAFT", ClientID: clientID, TraceID: raffleTrace,
		Currency: "PEN", TicketPrice: 1000, TotalTickets: 100, GrossRequired: 100000, Fee: 20000, ClientNet: 80000, EndsAt: instant,
		Prize: raffles.ManagedPrize{ID: prizeID, Title: "Bicicleta", Category: "P_A", Currency: "PEN", DeclaredValue: 50000}}
}

func TestManagementAnswersAllThatTheDatabaseGives(t *testing.T) {
	const start = `{"raffle_id": "` + raffleID + `", "raffle_code": "LBX-202612-AB12C", "slug": "sorteo", "title": "Sorteo", "client_id": "` + clientID + `",
		"raffle_trace_id": "` + raffleTrace + `", "trace_id": "` + traceID + `", "ticket_price": {"amount": "1000", "currency": "PEN"}, "total_tickets": 100,
		"gross_required": {"amount": "100000", "currency": "PEN"}, "libox_fee": {"amount": "20000", "currency": "PEN"},
		"client_net": {"amount": "80000", "currency": "PEN"}, "ends_at": "2099-01-05T12:00:00Z", `

	api := newTestAPI()
	api.raffles.managed = draftRead()
	assertJSON(t, api.do("GET", managementURL, ownerID, ""), http.StatusOK, start+`"status": "DRAFT", "published_at": null,
		"prize": {"prize_id": "`+prizeID+`", "title": "Bicicleta", "description": null, "category": "P_A", "declared_value": {"amount": "50000", "currency": "PEN"}},
		"valuation_id": null, "affidavit_accepted": false, "terms": null, "minimum": null}`)
	if want := []raffleCall{{"Management", []any{owner, raffleID}}}; !reflect.DeepEqual(api.raffles.calls, want) {
		t.Errorf("calls %+v, want %+v", api.raffles.calls, want)
	}

	full := draftRead()
	full.Status, full.PublishedAt, full.ValuationID, full.AffidavitAccepted = "ACTIVE", &instant, pointer(valuationID), true
	full.Prize.Description = pointer("Nueva")
	full.Terms = &raffles.ManagedTerms{ID: newID, Version: 2, TemplateVersionID: documentID, Content: " Bases \n", ContentHash: evidence, FrozenAt: &instant}
	full.Minimum = &raffles.Minimum{Tickets: 63, Amount: 62500}
	api.raffles.managed = full
	assertJSON(t, api.do("GET", managementURL, ownerID, ""), http.StatusOK, start+`"status": "ACTIVE", "published_at": "2099-01-05T12:00:00Z",
		"prize": {"prize_id": "`+prizeID+`", "title": "Bicicleta", "description": "Nueva", "category": "P_A", "declared_value": {"amount": "50000", "currency": "PEN"}},
		"valuation_id": "`+valuationID+`", "affidavit_accepted": true,
		"terms": {"terms_id": "`+newID+`", "version": 2, "template_version_id": "`+documentID+`", "content": " Bases \n", "content_hash": "`+evidence+`", "frozen_at": "2099-01-05T12:00:00Z"},
		"minimum": {"tickets": 63, "amount": {"amount": "62500", "currency": "PEN"}}}`)
}

func TestAValuationIsAnsweredWithItsPrices(t *testing.T) {
	const start = `{"valuation_id": "` + valuationID + `", "prize_id": "` + prizeID + `", "raffle_id": "` + raffleID + `", "band": "V1", "trace_id": "` + traceID + `",
		"declared_value": {"amount": "50000", "currency": "PEN"}, `

	api := newTestAPI()
	open := raffles.ValuationDetail{ID: valuationID, PrizeID: prizeID, RaffleID: raffleID, Band: "V1", Currency: "PEN", DeclaredValue: 50000, Outcome: "PENDING"}
	api.raffles.valuation = open
	assertJSON(t, api.do("GET", valuationURL, ownerID, ""), http.StatusOK, start+`"outcome": "PENDING", "approved_value": null, "median_reference": null,
		"deviation_bp": null, "decided_at": null, "references": []}`)
	if want := []raffleCall{{"ReadValuation", []any{owner, valuationID}}}; !reflect.DeepEqual(api.raffles.calls, want) {
		t.Errorf("calls %+v, want %+v", api.raffles.calls, want)
	}

	open.Outcome, open.ApprovedValue, open.MedianReference, open.DeviationBP, open.DecidedAt = "APPROVED", pointer(raffles.Money(50000)), pointer(raffles.Money(51000)), pointer(196), &instant
	open.References = []raffles.MarketReference{{ID: newID, SourceName: "Comercio", SourceURL: "https://comercio.test/a", Price: 52000, Currency: "PEN", CapturedOn: "2026-12-26", AuthorParty: "LIBOX"}}
	api.raffles.valuation = open
	assertJSON(t, api.do("GET", valuationURL, ownerID, ""), http.StatusOK, start+`"outcome": "APPROVED", "approved_value": {"amount": "50000", "currency": "PEN"},
		"median_reference": {"amount": "51000", "currency": "PEN"}, "deviation_bp": 196, "decided_at": "2099-01-05T12:00:00Z",
		"references": [{"reference_id": "`+newID+`", "source_name": "Comercio", "source_url": "https://comercio.test/a", "price": {"amount": "52000", "currency": "PEN"},
			"captured_on": "2026-12-26", "author_party": "LIBOX"}]}`)
}

func TestTheRafflesOfAnOrganizerAreListed(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", listURL, ownerID, ""), http.StatusOK, `{"raffles": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	if want := []raffleCall{{"ClientRaffles", []any{owner, clientID, raffles.Page{Limit: 20}}}}; !reflect.DeepEqual(api.raffles.calls, want) {
		t.Errorf("calls %+v, want %+v", api.raffles.calls, want)
	}

	api.raffles.found = []raffles.Summary{{ID: raffleID, Code: "LBX-202612-AB12C", Title: "Sorteo", Status: "ACTIVE", EndsAt: instant, PublishedAt: &instant, TotalTickets: 100, TicketsSold: 3, CreatedAt: instant}}
	assertJSON(t, api.do("GET", listURL, ownerID, ""), http.StatusOK, `{"raffles": [{"raffle_id": "`+raffleID+`", "raffle_code": "LBX-202612-AB12C", "title": "Sorteo",
		"status": "ACTIVE", "ends_at": "2099-01-05T12:00:00Z", "published_at": "2099-01-05T12:00:00Z", "total_tickets": 100, "tickets_sold": 3, "created_at": "2099-01-05T12:00:00Z"}],
		"next_cursor": null, "trace_id": "`+traceID+`"}`)
}

func TestAFullPageGivesTheCursorOfTheNext(t *testing.T) {
	api := newTestAPI()
	api.raffles.found = []raffles.Summary{{ID: prizeID, CreatedAt: instant}, {ID: raffleID, CreatedAt: instant}}
	response := api.do("GET", listURL+"?limit=2", ownerID, "")
	var body struct {
		Next string `json:"next_cursor"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil || body.Next == "" {
		t.Fatalf("%v: %s", err, response.Body)
	}

	api.do("GET", listURL+"?limit=2&cursor="+body.Next, ownerID, "")
	want := raffleCall{"ClientRaffles", []any{owner, clientID, raffles.Page{After: pointer(raffleID), Limit: 2}}}
	if got := api.raffles.calls[1]; !reflect.DeepEqual(got, want) {
		t.Errorf("call %+v, want %+v", got, want)
	}
}

func TestAPageThatMakesNoSenseIsRefused(t *testing.T) {
	for _, query := range []string{"limit=0", "limit=101", "limit=-1", "limit=dos", "limit=", "cursor=x", "cursor=", "cursor=%00", "cursor=" + strings.Repeat("A", 40)} {
		api := newTestAPI()
		assertError(t, api.do("GET", listURL+"?"+query, ownerID, ""), http.StatusBadRequest, codeInvalidRequest)
		if len(api.raffles.calls) != 0 {
			t.Errorf("%s reached the service", query)
		}
	}
}

func TestTheRafflesThatWaitForAReviewAreListed(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", queueURL, staffID, ""), http.StatusOK, `{"items": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"Waiting", []any{staff, raffles.PositionPage{Limit: 20}}})

	api.raffles.waiting = []raffles.Waiting{{ID: raffleID, Code: "LBX-202612-AB12C", Title: "Sorteo", Status: "PENDING_LEGAL", Market: "PE", ClientID: clientID,
		ClientName: "Rifas Rosa", TotalTickets: 100, Since: instant}}
	assertJSON(t, api.do("GET", queueURL, staffID, ""), http.StatusOK, `{"items": [{"raffle_id": "`+raffleID+`", "raffle_code": "LBX-202612-AB12C", "title": "Sorteo",
		"status": "PENDING_LEGAL", "market": "PE", "client_id": "`+clientID+`", "client_name": "Rifas Rosa", "total_tickets": 100, "waiting_since": "2099-01-05T12:00:00Z"}],
		"next_cursor": null, "trace_id": "`+traceID+`"}`)
}

func TestTheQueueGoesByPositions(t *testing.T) {
	since := instant.Add(123456 * time.Microsecond)
	api := newTestAPI()
	api.raffles.waiting = []raffles.Waiting{{ID: newID, Since: instant}, {ID: raffleID, Since: since}}
	var first struct {
		Next string `json:"next_cursor"`
	}
	if err := json.Unmarshal(api.do("GET", queueURL+"?limit=2", staffID, "").Body.Bytes(), &first); err != nil || first.Next == "" {
		t.Fatalf("a full page has to give a cursor: %q, %v", first.Next, err)
	}

	api = newTestAPI()
	assertJSON(t, api.do("GET", queueURL+"?limit=2&cursor="+first.Next, staffID, ""), http.StatusOK, `{"items": [], "next_cursor": null, "trace_id": "`+traceID+`"}`)
	assertRaffleCalls(t, api, raffleCall{"Waiting", []any{staff, raffles.PositionPage{After: &raffles.Position{At: since, ID: raffleID}, Limit: 2}}})

	for _, query := range []string{"?limit=0", "?limit=101", "?cursor=", "?cursor=" + raffleID} {
		api := newTestAPI()
		assertError(t, api.do("GET", queueURL+query, staffID, ""), http.StatusBadRequest, codeInvalidRequest)
		assertRaffleCalls(t, api)
	}
}

func TestTheQueueNeedsAnActor(t *testing.T) {
	api := newTestAPI()
	assertError(t, api.do("GET", queueURL, "", ""), http.StatusUnauthorized, auth.CodeExpired)
	assertRaffleCalls(t, api)
}

func TestReadsNeedAnActorAndAnID(t *testing.T) {
	for _, path := range []string{"/raffles/x/management", "/valuations/x", "/clients/x/raffles"} {
		api := newTestAPI()
		assertError(t, api.do("GET", "/api/v2"+path, "", ""), http.StatusUnauthorized, auth.CodeExpired)
		assertError(t, api.do("GET", "/api/v2"+path, ownerID, ""), http.StatusNotFound, codeNotFound)
		if len(api.raffles.calls) != 0 {
			t.Errorf("%s reached the service: %+v", path, api.raffles.calls)
		}
	}
}

func TestReadsPassOnWhatTheDatabaseRejects(t *testing.T) {
	for _, path := range []string{managementURL, valuationURL, listURL, queueURL} {
		for code, status := range map[string]int{codeNotFound: http.StatusNotFound, "ERR_RBAC_FORBIDDEN": http.StatusForbidden} {
			api := newTestAPI()
			api.raffles.err = &raffles.Error{Code: code}
			assertError(t, api.do("GET", path, ownerID, ""), status, code)
		}
	}
}
