package raffles

import (
	"reflect"
	"testing"
	"time"

	"github.com/liboxapp/libox/backend/internal/dbtest"
	"github.com/liboxapp/libox/backend/internal/store"
)

// buy leaves an order of the buyer in the raffle, without a payment.
func (f fixture) buy(buyer Actor, raffleID string, quantity int32) Order {
	f.t.Helper()
	key := f.uuid()
	return must[Order](f)(f.Order(f.t.Context(), buyer, f.uuid(), OrderRequest{RaffleID: raffleID, Quantity: quantity, IdempotencyKey: key, RequestHash: dbtest.SHA256(key)}))
}

func (f fixture) pay(buyer Actor, order Order) Settlement {
	f.t.Helper()
	payment := must[Payment](f)(f.RegisterPayment(f.t.Context(), buyer, order.ID))
	return must[Settlement](f)(f.ApprovePayment(f.t.Context(), f.uuid(), Notice{payment.Reference, order.Cash, order.Currency}))
}

func (f fixture) purchases(buyer Actor, raffleID string) []Purchase {
	f.t.Helper()
	return must[[]Purchase](f)(f.Purchases(f.t.Context(), buyer, raffleID, Page{Limit: 20}))
}

// onSale reads the whole catalog, by the smallest pages. Other tests publish meanwhile, so nothing is
// said of how many there are.
func (f fixture) onSale() map[string]Listed {
	f.t.Helper()
	found := map[string]Listed{}
	page := PositionPage{Limit: 1}
	for {
		listed := must[[]Listed](f)(f.OnSale(f.t.Context(), page))
		if len(listed) == 0 {
			return found
		}
		last := listed[len(listed)-1]
		if _, again := found[last.ID]; again || page.After != nil && last.EndsAt.Before(page.After.At) {
			f.t.Fatalf("after %+v comes %+v", page.After, last)
		}
		found[last.ID], page.After = last, &Position{last.EndsAt, last.ID}
	}
}

func TestOnlyAPublishedRaffleIsForAnybody(t *testing.T) {
	f := connect(t)
	s := f.newApproval()
	names := []string{s.created.RaffleID, s.created.Code, s.draft.Slug}
	for _, ref := range append(names, f.uuid(), "un-sorteo-que-no-existe") {
		_, err := f.Published(t.Context(), ref)
		f.wantCode(err, store.CodeNotFound)
	}
	if _, listed := f.onSale()[s.created.RaffleID]; listed {
		t.Error("a draft is for sale")
	}

	must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))
	must[Moved](f)(f.Publish(t.Context(), moderator, s.trace, s.created.RaffleID, &Terms{terms, *s.decision.Minimum}, ""))
	got := must[Published](f)(f.Published(t.Context(), s.created.RaffleID))
	if got.Terms == nil || got.PublishedAt.IsZero() || got.Terms.FrozenAt.IsZero() || !got.EndsAt.Equal(s.draft.EndsAt.Truncate(time.Microsecond)) {
		t.Fatalf("published, it reads %+v", got)
	}
	want := Published{Listed: Listed{ID: s.created.RaffleID, Code: s.created.Code, Slug: s.draft.Slug, Title: s.draft.Title, Status: "ACTIVE", Currency: "PEN", TicketPrice: 1000,
		EndsAt: got.EndsAt, TotalTickets: 100, TicketsAvailable: new(100), MinimumTickets: new(63), MinimumReached: new(false), Organizer: new("Rifas de prueba"),
		Prize: &PublishedPrize{Title: "Bicicleta", Category: "P_A", Currency: "PEN", ApprovedValue: new(Money(50000))}},
		PublishedAt: got.PublishedAt, ClaimDays: got.ClaimDays, DeliveryDays: got.DeliveryDays, UnclaimedRoute: s.draft.UnclaimedRoute, ShippingPaidBy: "WINNER", SaleOpen: true, PaymentOpen: true, MarketOpen: true,
		Terms: &PublishedTerms{Version: 1, Content: terms, ContentHash: dbtest.SHA256(terms), FrozenAt: got.Terms.FrozenAt}}
	if got.ClaimDays <= 0 || got.DeliveryDays <= 0 || !reflect.DeepEqual(got, want) {
		t.Errorf("published, it reads\n%+v, want\n%+v", got, want)
	}
	for _, ref := range names {
		if found := must[Published](f)(f.Published(t.Context(), ref)); !reflect.DeepEqual(found, got) {
			t.Errorf("by %s it reads\n%+v, want\n%+v", ref, found, got)
		}
	}
	if listed, isListed := f.onSale()[s.created.RaffleID]; !isListed || !reflect.DeepEqual(listed, got.Listed) {
		t.Errorf("in the catalog it reads\n%+v, want\n%+v", listed, got.Listed)
	}
}

// The three points where a tab can be closed, and what is left in each one.
func TestAPurchaseIsFoundWhereItWasLeft(t *testing.T) {
	f := connect(t)
	s, buyer := f.newPublished(), f.newBuyer()
	id := s.created.RaffleID
	if found := f.purchases(buyer, id); len(found) != 0 {
		t.Fatalf("before buying there is %+v", found)
	}

	order := f.buy(buyer, id, 2)
	found := f.purchases(buyer, id)
	if len(found) != 1 {
		t.Fatalf("%d purchases, want 1", len(found))
	}
	got := found[0]
	want := Purchase{ID: order.ID, RaffleID: id, Quantity: 2, Status: "PENDING_PAYMENT", State: "RESERVED", Currency: "PEN", UnitPrice: 1000, Cash: 2000,
		ReservedUntil: got.ReservedUntil, CreatedAt: got.CreatedAt, TraceID: got.TraceID, TicketNumbers: []int{}}
	if !reflect.DeepEqual(got, want) || got.ReservedUntil == nil || !got.ReservedUntil.Equal(*order.ReservedUntil) || got.TraceID == "" {
		t.Errorf("reserved, it reads\n%+v, want\n%+v", got, want)
	}

	payment := must[Payment](f)(f.RegisterPayment(t.Context(), buyer, order.ID))
	got = f.purchases(buyer, id)[0]
	if got.State != "PAYMENT_OPEN" || got.PaymentReference == nil || *got.PaymentReference != payment.Reference || got.PaymentStatus == nil || *got.PaymentStatus != "PENDING" {
		t.Errorf("with an open payment it reads %+v", got)
	}

	must[Settlement](f)(f.ApprovePayment(t.Context(), f.uuid(), Notice{*got.PaymentReference, got.Cash, got.Currency}))
	got = f.purchases(buyer, id)[0]
	if got.State != "PAID" || got.Status != "PAID" || got.PaidAt == nil || len(got.TicketNumbers) != 2 || got.TicketsInForce != 2 {
		t.Errorf("paid, it reads %+v", got)
	}
}

func TestPurchasesComeByPagesAndOnlyToTheirBuyer(t *testing.T) {
	f := connect(t)
	s, buyer, other := f.newPublished(), f.newBuyer(), f.newBuyer()
	id := s.created.RaffleID
	first, second := f.buy(buyer, id, 1), f.buy(buyer, id, 1)
	theirs := f.buy(other, id, 1)

	page := must[[]Purchase](f)(f.Purchases(t.Context(), buyer, id, Page{Limit: 1}))
	if len(page) != 1 || page[0].ID != second.ID {
		t.Fatalf("the first page is %+v, want the last order", page)
	}
	page = must[[]Purchase](f)(f.Purchases(t.Context(), buyer, id, Page{After: &second.ID, Limit: 5}))
	if len(page) != 1 || page[0].ID != first.ID {
		t.Errorf("the second page is %+v, want the first order", page)
	}

	if found := f.purchases(s.owner, id); len(found) != 0 {
		t.Errorf("the owner of the raffle reads %+v", found)
	}
	_, err := f.Purchases(t.Context(), buyer, id, Page{After: &theirs.ID, Limit: 5})
	f.wantCode(err, "ERR_OPER_ARGUMENT")
}

func TestTheTicketsOfSomebodyComeByRaffle(t *testing.T) {
	f := connect(t)
	s, buyer, other := f.newPublished(), f.newBuyer(), f.newBuyer()
	id := s.created.RaffleID
	f.pay(other, f.buy(other, id, 1))
	order := f.buy(buyer, id, 2)
	if held := must[[]Holding](f)(f.Holdings(t.Context(), buyer, Page{Limit: 20})); len(held) != 0 {
		t.Errorf("without paying they have %+v", held)
	}
	f.pay(buyer, order)

	held := must[[]Holding](f)(f.Holdings(t.Context(), buyer, Page{Limit: 20}))
	if len(held) != 1 || len(held[0].Tickets) != 2 {
		t.Fatalf("they have %+v, want two tickets of one raffle", held)
	}
	got := held[0]
	// The hour that everybody is told. Nothing pauses a raffle yet, so here it is the one it started with.
	closing := must[Published](f)(f.Published(t.Context(), id)).EndsAt
	want := Holding{RaffleID: id, Code: s.created.Code, Title: s.draft.Title, Status: "ACTIVE", EndsAt: closing, TotalTickets: 100, TicketsSold: 3, Own: 2, OwnInForce: 2, Tickets: got.Tickets}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("it reads %+v, want %+v", got, want)
	}
	numbers := f.purchases(buyer, id)[0].TicketNumbers
	for i, ticket := range got.Tickets {
		if ticket.ID == "" || ticket.Number != numbers[i] || ticket.Status != "ISSUED" || ticket.OrderID == nil || *ticket.OrderID != order.ID {
			t.Errorf("ticket = %+v, want the number %d of the order", ticket, numbers[i])
		}
	}
	if rest := must[[]Holding](f)(f.Holdings(t.Context(), buyer, Page{After: &id, Limit: 20})); len(rest) != 0 {
		t.Errorf("after the last raffle there is %+v", rest)
	}
}

func TestTheRafflesOfABuyerComeByPagesTheLastOneFirst(t *testing.T) {
	f := connect(t)
	first, last, buyer := f.newPublished().created.RaffleID, f.newPublished().created.RaffleID, f.newBuyer()
	for _, id := range []string{first, last} {
		f.pay(buyer, f.buy(buyer, id, 1))
	}
	page := Page{Limit: 1}
	for _, want := range []string{last, first} {
		held := must[[]Holding](f)(f.Holdings(t.Context(), buyer, page))
		if len(held) != 1 || held[0].RaffleID != want {
			t.Fatalf("after %v comes %+v, want the raffle %s", page.After, held, want)
		}
		page.After = &want
	}
	all := must[[]Holding](f)(f.Holdings(t.Context(), buyer, Page{Limit: 20}))
	if len(all) != 2 || all[0].RaffleID != last || all[1].RaffleID != first {
		t.Errorf("together they come as %+v", all)
	}
}

func TestTheDocumentsThatAreMissingAreTheOnesToAccept(t *testing.T) {
	f := connect(t)
	s, person := f.newPublished(), f.newVerified()
	id := s.created.RaffleID
	missing := must[[]PendingDocument](f)(f.PendingDocuments(t.Context(), person, "PURCHASE", id))
	if len(missing) != 1 {
		t.Fatalf("missing %+v, want the rules", missing)
	}
	got := missing[0]
	if got.Code != "RAFFLE_RULES" || got.Title == "" || got.Reason != "NO_ACEPTADA" || got.VersionID == nil || *got.VersionID != rules || got.VersionNumber == nil || got.BodyHash == nil {
		t.Fatalf("missing %+v", got)
	}
	// What is accepted is what was read, with nothing known beforehand.
	must[string](f)(f.Accept(t.Context(), person, f.uuid(), Acceptance{DocumentVersionID: *got.VersionID, EvidenceHash: *got.BodyHash}))
	if missing = must[[]PendingDocument](f)(f.PendingDocuments(t.Context(), person, "PURCHASE", id)); len(missing) != 0 {
		t.Errorf("after accepting there is %+v", missing)
	}
}

func TestOnlyTheOwnerKnowsWhatIsMissingToPublish(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	id := s.created.RaffleID
	missing := must[[]PendingDocument](f)(f.PendingDocuments(t.Context(), s.owner, "PUBLISH_RAFFLE", id))
	if len(missing) != 1 || missing[0].Code != "TITLE_AFFIDAVIT" || missing[0].VersionID == nil || *missing[0].VersionID != deed {
		t.Errorf("missing %+v, want the affidavit", missing)
	}
	must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))
	if missing = must[[]PendingDocument](f)(f.PendingDocuments(t.Context(), s.owner, "PUBLISH_RAFFLE", id)); len(missing) != 0 {
		t.Errorf("after signing there is %+v", missing)
	}

	_, err := f.PendingDocuments(t.Context(), f.newVerified(), "PUBLISH_RAFFLE", id)
	f.wantCode(err, store.CodeNotFound)
	_, err = f.PendingDocuments(t.Context(), s.owner, "PURCHASE", id) // it is not published
	f.wantCode(err, store.CodeNotFound)
}

func TestVerifyingAnIdentityAsksForNoRaffle(t *testing.T) {
	f := connect(t)
	if missing := must[[]PendingDocument](f)(f.PendingDocuments(t.Context(), Actor{ID: dbtest.NewPerson(t, f.Pool)}, "IDENTITY_VERIFICATION", "")); len(missing) == 0 {
		t.Error("somebody new has nothing to accept")
	}
	if missing := must[[]PendingDocument](f)(f.PendingDocuments(t.Context(), f.newVerified(), "IDENTITY_VERIFICATION", "")); len(missing) != 0 {
		t.Errorf("somebody verified still has to accept %+v", missing)
	}
}
