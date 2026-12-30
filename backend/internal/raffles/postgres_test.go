package raffles

import (
	"bytes"
	"context"
	"log/slog"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/dbtest"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	reason   = "revisado en la prueba"
	terms    = "Bases de ensayo.\nCon un espacio al final: \n"
	template = "a3000000-0000-4000-8000-000000000005"
	rules    = "a3000000-0000-4000-8000-000000000003"
	deed     = "a3000000-0000-4000-8000-000000000004"
)

var (
	compliance = Actor{ID: "a1000000-0000-4000-8000-000000000003", Subrole: "ADMIN_COMPLIANCE"}
	risk       = Actor{ID: "a1000000-0000-4000-8000-000000000004", Subrole: "ADMIN_RISK"}
	valuator   = Actor{ID: "a1000000-0000-4000-8000-000000000005", Subrole: "SUPPORT_VALUATOR"}
	legal      = Actor{ID: "a1000000-0000-4000-8000-000000000006", Subrole: "ADMIN_LEGAL_COMPLIANCE"}
	moderator  = Actor{ID: "a1000000-0000-4000-8000-000000000007", Subrole: "ADMIN_MODERATION"}
	super      = Actor{ID: "a2000000-0000-4000-8000-000000000002", Subrole: "ADMIN_SUPER"}
)

type fixture struct {
	*Postgres
	clients *clients.Postgres
	log     *bytes.Buffer
	t       *testing.T
	// tradeName is the one of the organizers to come.
	tradeName *string
}

func connect(t *testing.T) fixture {
	t.Helper()
	pool, log := dbtest.Open(t), &bytes.Buffer{}
	logger := slog.New(slog.NewTextHandler(log, nil))
	return fixture{NewPostgres(pool, logger), clients.NewPostgres(pool, localenv.Fixtures{
		IdentityProvider: "IDP_LOCAL",
		LegalDocuments:   []string{"a3000000-0000-4000-8000-000000000001", "a3000000-0000-4000-8000-000000000002"},
	}, logger), log, t, new("Rifas de prueba")}
}

func (f fixture) uuid() string { f.t.Helper(); return dbtest.UUID(f.t, f.Pool) }

func must[T any](f fixture) func(T, error) T {
	return func(value T, err error) T {
		f.t.Helper()
		if err != nil {
			f.t.Fatal(err)
		}
		return value
	}
}

func (f fixture) wantCode(err error, code string) {
	f.t.Helper()
	if !store.HasCode(err, code) {
		f.t.Errorf("error = %v, want %s", err, code)
	}
}

func (f fixture) newVerified() Actor {
	f.t.Helper()
	person := Actor{ID: dbtest.NewPerson(f.t, f.Pool)}
	must[bool](f)(f.clients.VerifyIdentity(f.t.Context(), person, f.uuid(), "PASS"))
	return person
}

// signUp gives an organizer a legal name that is not its trade name, to tell which one is read. The
// service asks for one.
func (f fixture) signUp(owner Actor) string {
	f.t.Helper()
	var id string
	if err := f.InTx(f.t.Context(), func(tx pgx.Tx) error {
		if err := tx.QueryRow(f.t.Context(), `INSERT INTO clients
		    (id, market_code, legal_name, trade_name, entity_type, owner_user_id, owner_document_hash, trace_id)
		  SELECT gen_random_uuid(), 'PE', 'Persona de prueba', $3, 'NATURAL', id, document_number_hash, $2 FROM users WHERE id = $1
		  RETURNING id::text`, owner.ID, f.uuid(), f.tradeName).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(f.t.Context(), `SELECT op_client_member_add($1, $2, $1, 'CLIENT_OWNER')`, owner.ID, id)
		return err
	}); err != nil {
		f.t.Fatal(err)
	}
	return id
}

// newOrganizer returns an owner and their active organizer.
func (f fixture) newOrganizer() (Actor, string) {
	f.t.Helper()
	ctx, owner := f.t.Context(), f.newVerified()
	id := f.signUp(owner)
	must[clients.KYB](f)(f.clients.SubmitKYB(ctx, owner, f.uuid(), id))
	must[clients.KYB](f)(f.clients.ApproveKYB(ctx, compliance, f.uuid(), id, reason, time.Now().AddDate(1, 0, 0).Format(time.DateOnly)))
	must[string](f)(f.clients.Activate(ctx, risk, f.uuid(), id, reason))
	return owner, id
}

func (f fixture) newBuyer() Actor {
	f.t.Helper()
	buyer := f.newVerified()
	must[string](f)(f.Accept(f.t.Context(), buyer, f.uuid(), Acceptance{DocumentVersionID: rules, EvidenceHash: dbtest.SHA256(rules)}))
	return buyer
}

// story is a raffle on its way, with what the caller has to keep.
type story struct {
	owner     Actor
	clientID  string
	trace     string
	draft     Draft
	created   Created
	valuation Valuation
	decision  Decision
}

func (f fixture) newDraft() story {
	f.t.Helper()
	owner, clientID := f.newOrganizer()
	s := story{owner: owner, clientID: clientID, trace: f.uuid()}
	s.draft = Draft{
		ClientID: clientID, Title: "Sorteo de prueba", Slug: "sorteo-" + s.trace, TargetNet: 80000, TicketPrice: 1000,
		UnclaimedRoute: "CANCEL", EndsAt: time.Now().AddDate(0, 0, 10),
		Prize: Prize{Category: "P_A", Regime: "EXISTENTE", Title: "Bicicleta", DeclaredValue: 50000},
	}
	s.created = must[Created](f)(f.Create(f.t.Context(), owner, s.trace, s.draft))
	return s
}

// newValuation goes on until the valuation has a reference per price.
func (f fixture) newValuation(prices ...Money) story {
	f.t.Helper()
	ctx, s := f.t.Context(), f.newDraft()
	must[string](f)(f.DraftTerms(ctx, s.owner, s.created.RaffleID, terms, template))
	must[Moved](f)(f.Move(ctx, s.owner, s.trace, s.created.RaffleID, Submit, ""))
	s.valuation = must[Valuation](f)(f.OpenValuation(ctx, valuator, s.trace, s.created.PrizeID))
	for i, price := range prices {
		must[string](f)(f.AddReference(ctx, valuator, s.valuation.ID, f.reference(i, price)))
	}
	return s
}

func (f fixture) reference(shop int, price Money) Reference {
	f.t.Helper()
	var today string
	if err := f.Pool.QueryRow(f.t.Context(), `SELECT (now() AT TIME ZONE 'America/Lima')::date::text`).Scan(&today); err != nil {
		f.t.Fatal(err)
	}
	name := "comercio" + string(rune('a'+shop))
	return Reference{SourceName: name, SourceURL: "https://" + name + ".test/bicicleta", Price: price, CapturedOn: today}
}

// newApproval goes on until only the affidavit and publishing are left.
func (f fixture) newApproval() story {
	f.t.Helper()
	ctx, s := f.t.Context(), f.newValuation(50000, 50000)
	s.decision = must[Decision](f)(f.ApproveValuation(ctx, valuator, s.valuation.ID, 50000, reason))
	must[Moved](f)(f.Move(ctx, valuator, s.trace, s.created.RaffleID, PassValuation, ""))
	must[Moved](f)(f.Move(ctx, legal, s.trace, s.created.RaffleID, PassLegalGate, ""))
	return s
}

func (f fixture) affidavit(s story) Acceptance {
	return Acceptance{DocumentVersionID: deed, EvidenceHash: dbtest.SHA256(deed), RaffleID: s.created.RaffleID, ClientID: s.clientID}
}

func (f fixture) newPublished() story {
	f.t.Helper()
	ctx, s := f.t.Context(), f.newApproval()
	must[string](f)(f.Accept(ctx, s.owner, s.trace, f.affidavit(s)))
	must[Moved](f)(f.Publish(ctx, moderator, s.trace, s.created.RaffleID, &Terms{terms, *s.decision.Minimum}, ""))
	return s
}

func (f fixture) newOrder() (Actor, Order) {
	f.t.Helper()
	s, buyer := f.newPublished(), f.newBuyer()
	key := f.uuid()
	return buyer, must[Order](f)(f.Order(f.t.Context(), buyer, f.uuid(),
		OrderRequest{RaffleID: s.created.RaffleID, Quantity: 1, IdempotencyKey: key, RequestHash: dbtest.SHA256(key)}))
}

func (f fixture) wantRaffle(s story, status string, frozen int) {
	f.t.Helper()
	var gotStatus string
	var gotFrozen int
	dbtest.AsOwner(f.t, `SELECT r.status::text, (SELECT count(*) FROM raffle_terms t WHERE t.raffle_id = r.id AND t.frozen_at IS NOT NULL)
	  FROM raffles r WHERE r.id = $1`, []any{s.created.RaffleID}, &gotStatus, &gotFrozen)
	if gotStatus != status || gotFrozen != frozen {
		f.t.Errorf("the raffle is %s with %d frozen terms, want %s with %d", gotStatus, gotFrozen, status, frozen)
	}
}

func TestCreateReturnsTheAccountsOfTheDatabase(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	want := Created{RaffleID: s.created.RaffleID, PrizeID: s.created.PrizeID, Code: s.created.Code,
		GrossRequired: 100000, Fee: 20000, ClientNet: 80000, TotalTickets: 100}
	if s.created != want || !strings.HasPrefix(s.created.Code, "LBX-") {
		t.Errorf("Create() = %+v, want %+v", s.created, want)
	}
	var kept struct {
		title, slug, route, category, regime, prize, trace string
		description                                        *string
		net, price, declared                               Money
		starts                                             *time.Time
		ends                                               time.Time
	}
	dbtest.AsOwner(t, `SELECT r.title, r.slug, r.unclaimed_route::text, p.category::text, p.regime::text, p.title, r.trace_id::text, p.description,
	    r.client_net_amount, r.ticket_price, p.declared_value, r.starts_at, r.end_at
	  FROM raffles r JOIN prizes p ON p.raffle_id = r.id WHERE r.id = $1 AND p.id = $2`, []any{s.created.RaffleID, s.created.PrizeID},
		&kept.title, &kept.slug, &kept.route, &kept.category, &kept.regime, &kept.prize, &kept.trace, &kept.description,
		&kept.net, &kept.price, &kept.declared, &kept.starts, &kept.ends)
	d := s.draft
	if kept.title != d.Title || kept.slug != d.Slug || kept.route != d.UnclaimedRoute || kept.category != d.Prize.Category ||
		kept.regime != d.Prize.Regime || kept.prize != d.Prize.Title || kept.trace != s.trace || kept.description != nil ||
		kept.net != d.TargetNet || kept.price != d.TicketPrice || kept.declared != d.Prize.DeclaredValue || kept.starts != nil ||
		!kept.ends.Equal(d.EndsAt.Truncate(time.Microsecond)) {
		t.Errorf("the database keeps %+v, want %+v", kept, d)
	}

	again, err := f.Create(t.Context(), s.owner, s.trace, s.draft)
	if err != nil || again != s.created {
		t.Errorf("the same draft again = %+v, %v, want the same raffle", again, err)
	}
}

func TestCreateRejections(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	stranger, other := f.newOrganizer()
	taken := s.draft
	taken.ClientID = other
	_, err := f.Create(t.Context(), stranger, f.uuid(), taken)
	f.wantCode(err, "ERR_RAFFLE_SLUG_TAKEN")

	_, err = f.Create(t.Context(), stranger, f.uuid(), s.draft)
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")

	few := s.draft
	few.Slug, few.TicketPrice = "pocos-"+s.trace, 80000
	_, err = f.Create(t.Context(), s.owner, f.uuid(), few)
	f.wantCode(err, "ERR_OPER_ARGUMENT")
}

func TestTheTermsAreKeptByteByByte(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	id := must[string](f)(f.DraftTerms(t.Context(), s.owner, s.created.RaffleID, terms, template))
	if got := dbtest.Count(t, `SELECT count(*) FROM raffle_terms WHERE id = $1 AND raffle_id = $2 AND content = $3 AND template_version_id = $4`,
		id, s.created.RaffleID, terms, template); got != 1 {
		t.Errorf("%d terms with the text as it was written, want 1", got)
	}
	_, err := f.DraftTerms(t.Context(), s.owner, s.created.RaffleID, terms, f.uuid())
	f.wantCode(err, store.CodeNotFound)
	_, err = f.DraftTerms(t.Context(), moderator, s.created.RaffleID, terms, template)
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")
}

func TestARaffleMovesOnlyByItsStepsAndItsPeople(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	_, err := f.Move(t.Context(), s.owner, s.trace, s.created.RaffleID, Submit, "")
	f.wantCode(err, "ERR_GUARD_NOT_SATISFIED") // there are no terms yet

	must[string](f)(f.DraftTerms(t.Context(), s.owner, s.created.RaffleID, terms, template))
	_, err = f.Move(t.Context(), legal, s.trace, s.created.RaffleID, Submit, "")
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")

	moved := must[Moved](f)(f.Move(t.Context(), s.owner, s.trace, s.created.RaffleID, Submit, reason))
	if moved.Status != "PENDING_VALUATION" {
		t.Errorf("status = %s", moved.Status)
	}
	if got := dbtest.Count(t, `SELECT count(*) FROM state_transitions WHERE id = $1 AND entity_id = $2 AND trace_id = $3 AND actor_id = $4
	  AND actor_subrole = 'CLIENT_OWNER' AND reason = $5`, moved.TransitionID, s.created.RaffleID, s.trace, s.owner.ID, reason); got != 1 {
		t.Errorf("%d transitions as asked, want 1", got)
	}
	_, err = f.Move(t.Context(), s.owner, s.trace, s.created.RaffleID, Submit, "")
	f.wantCode(err, "ERR_RAFFLE_INVALID_TRANSITION")
}

func TestAReferenceIsKeptAsItWasGiven(t *testing.T) {
	f := connect(t)
	s := f.newValuation()
	if s.valuation.Band != "V1" || !s.valuation.Created {
		t.Errorf("OpenValuation() = %+v", s.valuation)
	}
	if got := dbtest.Count(t, `SELECT count(*) FROM prize_valuations WHERE id = $1 AND trace_id = $2`, s.valuation.ID, s.trace); got != 1 {
		t.Error("the valuation does not have the trace of its raffle")
	}
	again := must[Valuation](f)(f.OpenValuation(t.Context(), valuator, s.trace, s.created.PrizeID))
	if again.ID != s.valuation.ID || again.Created {
		t.Errorf("opened again = %+v, want the same one", again)
	}

	r := f.reference(0, 51000)
	id := must[string](f)(f.AddReference(t.Context(), valuator, s.valuation.ID, r))
	if got := dbtest.Count(t, `SELECT count(*) FROM prize_market_references WHERE id = $1 AND valuation_id = $2 AND source_name = $3
	  AND source_url = $4 AND price = $5 AND currency = 'PEN' AND captured_at = $6::text::date AND author_id = $7`,
		id, s.valuation.ID, r.SourceName, r.SourceURL, r.Price, r.CapturedOn, valuator.ID); got != 1 {
		t.Errorf("%d references as given, want 1", got)
	}
	_, err := f.ApproveValuation(t.Context(), valuator, s.valuation.ID, 50000, reason)
	f.wantCode(err, "ERR_VALUATION_INSUFFICIENT_REFERENCES")
}

// The operation answers without an error in the three cases: only the outcome tells them apart.
func TestApprovingAPrizeAlwaysTellsItsOutcome(t *testing.T) {
	f := connect(t)
	for _, test := range []struct {
		market  Money
		value   Money
		outcome string
	}{{50000, 50000, "APPROVED"}, {35000, 35000, "PENDING"}, {20000, 20000, "AUTO_REJECTED"}} {
		s := f.newValuation(test.market, test.market)
		got := must[Decision](f)(f.ApproveValuation(t.Context(), valuator, s.valuation.ID, test.value, reason))
		if got.Outcome != test.outcome || got.RaffleID != s.created.RaffleID {
			t.Errorf("at %d: %+v, want %s", test.market, got, test.outcome)
		}
		if read := must[ValuationDetail](f)(f.ReadValuation(t.Context(), valuator, s.valuation.ID)); read.Outcome != test.outcome || read.DeviationBP == nil {
			t.Errorf("%s reads %+v, want it with its deviation", test.outcome, read)
		}
		if test.outcome != "APPROVED" {
			if got.Minimum != nil || got.ApprovedTotal != nil {
				t.Errorf("%s brings a minimum: %+v", test.outcome, got)
			}
			_, err := f.Move(t.Context(), valuator, s.trace, s.created.RaffleID, PassValuation, "")
			f.wantCode(err, "ERR_GUARD_NOT_SATISFIED")
			continue
		}
		if got.Minimum == nil || *got.Minimum != (Minimum{63, 62500}) || got.ApprovedTotal == nil || *got.ApprovedTotal != 50000 {
			t.Errorf("approved with %+v and total %v", got.Minimum, got.ApprovedTotal)
		}
	}
}

func TestOnlyTheOwnerSignsTheAffidavit(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	_, err := f.Accept(t.Context(), risk, s.trace, f.affidavit(s))
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")

	id := must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))
	if got := dbtest.Count(t, `SELECT count(*) FROM legal_document_acceptances WHERE id = $1 AND client_id = $2 AND scope_raffle_id = $3
	  AND document_version_id = $4 AND trace_id = $5`, id, s.clientID, s.created.RaffleID, deed, s.trace); got != 1 {
		t.Errorf("%d affidavits of that organizer and raffle, want 1", got)
	}
	_, err = f.Accept(t.Context(), s.owner, s.trace, Acceptance{DocumentVersionID: f.uuid(), EvidenceHash: dbtest.SHA256(deed)})
	f.wantCode(err, store.CodeNotFound)
}

func TestPublishingFreezesAndPublishesOrDoesNeither(t *testing.T) {
	f := connect(t)
	s := f.newApproval()
	frozen := &Terms{terms, *s.decision.Minimum}

	_, err := f.Publish(t.Context(), moderator, s.trace, s.created.RaffleID, frozen, "")
	f.wantCode(err, "ERR_LEGAL_ACCEPTANCE_REQUIRED")
	f.wantRaffle(s, "PENDING_APPROVAL", 0) // freezing worked, and it was undone with the rest

	must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))
	_, err = f.Publish(t.Context(), moderator, s.trace, s.created.RaffleID, nil, "")
	f.wantCode(err, "ERR_RAFFLE_TERMS_MISSING")
	_, err = f.Publish(t.Context(), moderator, s.trace, s.created.RaffleID, &Terms{strings.TrimSpace(terms), *s.decision.Minimum}, "")
	f.wantCode(err, "ERR_OPER_TERMS_MISMATCH")
	_, err = f.Publish(t.Context(), moderator, s.trace, s.created.RaffleID, &Terms{terms, Minimum{64, 62500}}, "")
	f.wantCode(err, "ERR_RAFFLE_TERMS_MINIMUM_MISMATCH")
	_, err = f.Publish(t.Context(), legal, s.trace, s.created.RaffleID, frozen, "")
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")
	f.wantRaffle(s, "PENDING_APPROVAL", 0)

	moved := must[Moved](f)(f.Publish(t.Context(), moderator, s.trace, s.created.RaffleID, frozen, reason))
	if moved.Status != "ACTIVE" {
		t.Errorf("status = %s", moved.Status)
	}
	f.wantRaffle(s, "ACTIVE", 1)
	if got := dbtest.Count(t, `SELECT count(*) FROM state_transitions WHERE id = $1 AND actor_id = $2 AND reason = $3`,
		moved.TransitionID, moderator.ID, reason); got != 1 {
		t.Errorf("%d transitions as asked, want 1", got)
	}
}

func TestAnOrderIsRepeatedOnlyWithTheSameRequest(t *testing.T) {
	f := connect(t)
	s, buyer := f.newPublished(), f.newBuyer()
	request := OrderRequest{RaffleID: s.created.RaffleID, Quantity: 2, IdempotencyKey: f.uuid(), RequestHash: dbtest.SHA256("one")}
	trace := f.uuid()
	order := must[Order](f)(f.Order(t.Context(), buyer, trace, request))
	if got := dbtest.Count(t, `SELECT count(*) FROM orders WHERE id = $1 AND trace_id = $2 AND client_idempotency_key = $3 AND client_request_hash = $4`,
		order.ID, trace, request.IdempotencyKey, request.RequestHash); got != 1 {
		t.Error("the order does not have the trace, the key and the hash of its request")
	}
	if !order.Created || order.Cash != 2000 || order.Currency != "PEN" || order.ReservedUntil == nil || !order.ReservedUntil.After(time.Now()) {
		t.Errorf("Order() = %+v", order)
	}
	if again := must[Order](f)(f.Order(t.Context(), buyer, f.uuid(), request)); again.ID != order.ID || again.Created {
		t.Errorf("again = %+v, want the same order", again)
	}
	request.RequestHash = dbtest.SHA256("another")
	_, err := f.Order(t.Context(), buyer, f.uuid(), request)
	f.wantCode(err, "ERR_ORDER_IDEMPOTENCY_CONFLICT")

	request.IdempotencyKey = f.uuid()
	_, err = f.Order(t.Context(), s.owner, f.uuid(), request)
	f.wantCode(err, "ERR_ORDER_SELF_PURCHASE")
	_, err = f.Order(t.Context(), risk, f.uuid(), request)
	f.wantCode(err, "ERR_ORDER_INTERNAL_ACCOUNT")
	for quantity, code := range map[int32]string{29: "ERR_LIMIT_CONCENTRATION", 100: "ERR_ORDER_INSUFFICIENT_INVENTORY"} {
		request.Quantity = quantity // with the two above, 29 is one over the 30 % of 100 tickets
		_, err = f.Order(t.Context(), buyer, f.uuid(), request)
		f.wantCode(err, code)
	}
}

func TestTheCodeOfARaffleIsDrawnAgainIfItIsTaken(t *testing.T) {
	f := connect(t)
	attempts := 0
	err := f.InTx(t.Context(), func(pgx.Tx) error {
		if attempts++; attempts == 1 {
			return &pgconn.PgError{Code: "23505", ConstraintName: "ux_raffles_code"}
		}
		return nil
	})
	if err != nil || attempts != 2 {
		t.Errorf("%d attempts, err = %v", attempts, err)
	}
}

func TestCheckingAPaymentWritesNothing(t *testing.T) {
	f := connect(t)
	buyer, order := f.newOrder()
	check := func(actor Actor, id string, code string) {
		t.Helper()
		err := f.CheckPayment(t.Context(), actor, id)
		if code != "" {
			f.wantCode(err, code)
		} else if err != nil {
			t.Errorf("CheckPayment() = %v", err)
		}
	}
	payments := func() int { return dbtest.Count(t, `SELECT count(*) FROM payments WHERE order_id = $1`, order.ID) }

	check(buyer, order.ID, "")
	check(f.newBuyer(), order.ID, "ERR_RBAC_FORBIDDEN")
	check(buyer, f.uuid(), "ERR_OPER_NOT_FOUND")
	if got := payments(); got != 0 {
		t.Errorf("checking left %d payments", got)
	}

	payment := must[Payment](f)(f.RegisterPayment(t.Context(), buyer, order.ID))
	check(buyer, order.ID, "")
	if got := payments(); got != 1 {
		t.Errorf("%d payments after checking the open one, want 1", got)
	}

	settled := must[Settlement](f)(f.ApprovePayment(t.Context(), f.uuid(), Notice{payment.Reference, order.Cash, order.Currency}))
	if !settled.Applied {
		t.Errorf("what passed the check is not applied: %+v", settled)
	}
	check(buyer, order.ID, "ERR_ORDER_RESERVATION_EXPIRED")
}

func TestAnApprovedPaymentIssuesTheTicketOnce(t *testing.T) {
	f := connect(t)
	buyer, order := f.newOrder()
	payment := must[Payment](f)(f.RegisterPayment(t.Context(), buyer, order.ID))
	_, err := f.RegisterPayment(t.Context(), buyer, order.ID)
	f.wantCode(err, "ERR_ORDER_PAYMENT_PENDING")

	notice := Notice{Reference: payment.Reference, Amount: 999, Currency: "PEN"}
	_, err = f.ApprovePayment(t.Context(), f.uuid(), notice)
	f.wantCode(err, "ERR_PAYMENT_AMOUNT_MISMATCH")
	if log := f.log.String(); !strings.Contains(log, "level=ERROR") || !strings.Contains(log, payment.Reference) {
		t.Errorf("a notice that is not recorded has to be in the log with its reference: %s", log)
	}

	_, err = f.ApprovePayment(t.Context(), f.uuid(), Notice{Reference: payment.Reference, Amount: order.Cash, Currency: "USD"})
	f.wantCode(err, "ERR_PAYMENT_AMOUNT_MISMATCH")

	notice.Amount = order.Cash
	settled := must[Settlement](f)(f.ApprovePayment(t.Context(), f.uuid(), notice))
	if !settled.Applied || !settled.Created || settled.RejectionCode != nil || settled.OrderID != order.ID || settled.PaymentID != payment.ID ||
		settled.ApprovedAt == nil || len(settled.TicketIDs) != 1 {
		t.Errorf("ApprovePayment() = %+v", settled)
	}
	again := must[Settlement](f)(f.ApprovePayment(t.Context(), f.uuid(), notice))
	if again.Created || !again.Applied || len(again.TicketIDs) != 1 || again.TicketIDs[0] != settled.TicketIDs[0] {
		t.Errorf("the same notice again = %+v, want the same ticket", again)
	}
	if got := dbtest.Count(t, `SELECT count(*) FROM tickets WHERE order_id = $1 AND owner_user_id = $2 AND status = 'ISSUED'`, order.ID, buyer.ID); got != 1 {
		t.Errorf("%d tickets, want 1", got)
	}
}

func TestTheLogKeepsTheMoneyThatNeedsSomebody(t *testing.T) {
	suspended := "ERR_MARKET_SUSPENDED"
	notice := Notice{Reference: "MP-1", Amount: 1000, Currency: "PEN"}
	for name, test := range map[string]struct {
		settlement Settlement
		err        error
		want       []string
	}{
		"applied": {Settlement{Applied: true}, nil, nil},
		// The charge is on record and in dispute: the notice comes late, and there is nothing to look at.
		"late":         {Settlement{}, &Error{Code: "ERR_PAYMENT_STATE_REGRESSION"}, nil},
		"not applied":  {Settlement{PaymentID: "p1", OrderID: "o1", RejectionCode: &suspended}, nil, []string{"payment without a ticket", "MP-1", "1000", "p1", "o1", suspended, "trace1"}},
		"without code": {Settlement{PaymentID: "p1"}, nil, []string{"payment without a ticket", "MP-1"}},
		"failed":       {Settlement{}, &Error{Code: "ERR_PAYMENT_AMOUNT_MISMATCH"}, []string{"payment notice failed", "MP-1", "1000", "ERR_PAYMENT_AMOUNT_MISMATCH", "trace1"}},
	} {
		var log bytes.Buffer
		service := NewPostgres(nil, slog.New(slog.NewTextHandler(&log, nil)))
		service.askSettlement = func(ctx context.Context, got Notice) (Settlement, error) {
			if _, ends := ctx.Deadline(); ctx.Err() != nil || !ends || got != notice {
				t.Errorf("%s: asked for %+v with %v", name, got, ctx)
			}
			return test.settlement, test.err
		}
		// Whoever sent the notice is gone. The money is not: it goes on.
		gone, leave := context.WithCancel(t.Context())
		leave()
		if got, err := service.ApprovePayment(gone, "trace1", notice); !reflect.DeepEqual(got, test.settlement) || err != test.err {
			t.Errorf("%s: ApprovePayment() = %+v, %v", name, got, err)
		}
		if len(test.want) == 0 && strings.Contains(log.String(), "level=ERROR") {
			t.Errorf("%s: unexpected log %s", name, log.String())
		}
		if len(test.want) > 0 {
			test.want = append(test.want, "level=ERROR")
		}
		for _, want := range test.want {
			if !strings.Contains(log.String(), want) {
				t.Errorf("%s: %q is not in the log: %s", name, want, log.String())
			}
		}
	}
}

// No test disables an edge: the defect is played where the service asks for the transition.
func TestADefectOfTheGateIsReported(t *testing.T) {
	f := connect(t)
	s := f.newApproval()
	f.askGate = func(context.Context, pgx.Tx, string, ...any) (Moved, error) {
		return Moved{}, &pgconn.PgError{Code: "P0001", Message: "ERR_GUARD_EDGE_DISABLED: apagada"}
	}
	for _, act := range []func(trace string) error{
		func(trace string) error {
			_, err := f.Move(t.Context(), legal, trace, s.created.RaffleID, PassLegalGate, "")
			return err
		},
		func(trace string) error {
			_, err := f.Publish(t.Context(), moderator, trace, s.created.RaffleID, nil, "")
			return err
		},
	} {
		trace := f.uuid()
		f.wantCode(act(trace), "ERR_GUARD_EDGE_DISABLED")
		if got := dbtest.Count(t, `SELECT count(*) FROM audit_events WHERE trace_id = $1 AND entity_type = 'raffle' AND entity_id = $2`,
			trace, s.created.RaffleID); got != 1 {
			t.Errorf("the defect is reported %d times, want 1", got)
		}
	}
}

func TestManagementIsTheRaffleAsTheDatabaseHasIt(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	read := func(actor Actor) Managed {
		t.Helper()
		return must[Managed](f)(f.Management(t.Context(), actor, s.created.RaffleID))
	}

	got := read(s.owner)
	want := Managed{ID: s.created.RaffleID, Code: s.created.Code, Slug: s.draft.Slug, Title: "Sorteo de prueba", Status: "DRAFT", ClientID: s.clientID,
		TraceID: s.trace, Currency: "PEN", TicketPrice: 1000, TotalTickets: 100, GrossRequired: 100000, Fee: 20000, ClientNet: 80000, EndsAt: got.EndsAt,
		Prize: ManagedPrize{ID: s.created.PrizeID, Title: "Bicicleta", Category: "P_A", Currency: "PEN", DeclaredValue: 50000}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("a draft reads\n%+v, want\n%+v", got, want)
	}
	if !got.EndsAt.Equal(s.draft.EndsAt.Truncate(time.Microsecond)) {
		t.Errorf("it ends at %s, want %s", got.EndsAt, s.draft.EndsAt)
	}

	id := must[string](f)(f.DraftTerms(t.Context(), s.owner, s.created.RaffleID, terms, template))
	must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))
	got = read(moderator)
	if got.Terms == nil || got.Terms.ID != id || got.Terms.Version != 1 || got.Terms.TemplateVersionID != template || got.Terms.Content != terms ||
		got.Terms.ContentHash != dbtest.SHA256(terms) || got.Terms.FrozenAt != nil {
		t.Errorf("terms = %+v", got.Terms)
	}
	if !got.AffidavitAccepted {
		t.Error("the affidavit does not read as accepted")
	}
}

// What is read is what publishing asks for, so nothing has to be kept in between.
func TestARaffleIsPublishedWithWhatWasRead(t *testing.T) {
	f := connect(t)
	s := f.newApproval()
	must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))

	got := must[Managed](f)(f.Management(t.Context(), moderator, s.created.RaffleID))
	if got.Minimum == nil || *got.Minimum != *s.decision.Minimum || got.ValuationID == nil || *got.ValuationID != s.valuation.ID || got.PublishedAt != nil {
		t.Fatalf("before publishing it reads %+v", got)
	}
	// The approved value follows from the minimum, and Compliance cannot read a valuation.
	if hidden := must[Managed](f)(f.Management(t.Context(), compliance, s.created.RaffleID)); hidden.Minimum != nil || hidden.ValuationID != nil {
		t.Errorf("Compliance reads the minimum %+v and the valuation %v before it is published", hidden.Minimum, hidden.ValuationID)
	}

	must[Moved](f)(f.Publish(t.Context(), moderator, got.TraceID, got.ID, &Terms{got.Terms.Content, *got.Minimum}, ""))
	got = must[Managed](f)(f.Management(t.Context(), compliance, s.created.RaffleID))
	if got.Status != "ACTIVE" || got.PublishedAt == nil || got.Terms.FrozenAt == nil || got.Minimum == nil || *got.Minimum != *s.decision.Minimum {
		t.Errorf("published, it reads %+v", got)
	}
}

func TestAValuationIsReadWithItsPrices(t *testing.T) {
	f := connect(t)
	s := f.newValuation(50000, 52000)
	got := must[ValuationDetail](f)(f.ReadValuation(t.Context(), s.owner, s.valuation.ID))
	if got.ID != s.valuation.ID || got.PrizeID != s.created.PrizeID || got.RaffleID != s.created.RaffleID || got.Band != "V1" || got.Currency != "PEN" ||
		got.DeclaredValue != 50000 || got.Outcome != "PENDING" || got.ApprovedValue != nil || got.DeviationBP != nil || got.DecidedAt != nil {
		t.Errorf("an open valuation reads %+v", got)
	}
	prices := map[string]Money{}
	for _, reference := range got.References {
		prices[reference.SourceName] = reference.Price
		if reference.ID == "" || !strings.HasPrefix(reference.SourceURL, "https://") || reference.Currency != "PEN" || len(reference.CapturedOn) != 10 ||
			reference.AuthorParty != "LIBOX" {
			t.Errorf("reference = %+v", reference)
		}
	}
	if want := map[string]Money{"comercioa": 50000, "comerciob": 52000}; !reflect.DeepEqual(prices, want) {
		t.Errorf("prices = %v, want %v", prices, want)
	}

	must[Decision](f)(f.ApproveValuation(t.Context(), valuator, s.valuation.ID, 50000, reason))
	got = must[ValuationDetail](f)(f.ReadValuation(t.Context(), valuator, s.valuation.ID))
	if got.Outcome != "APPROVED" || got.ApprovedValue == nil || *got.ApprovedValue != 50000 || got.MedianReference == nil || *got.MedianReference != 51000 ||
		got.DeviationBP == nil || got.DecidedAt == nil {
		t.Errorf("an approved valuation reads %+v", got)
	}
}

func TestAValuationWithoutPricesReadsNone(t *testing.T) {
	f := connect(t)
	s := f.newValuation()
	if got := must[ValuationDetail](f)(f.ReadValuation(t.Context(), valuator, s.valuation.ID)); len(got.References) != 0 {
		t.Errorf("references = %+v", got.References)
	}
}

func TestTheRafflesOfAnOrganizerComeByPages(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	made := []string{s.created.RaffleID}
	for range 2 {
		draft := s.draft
		draft.Slug = "sorteo-" + f.uuid()
		made = append([]string{must[Created](f)(f.Create(t.Context(), s.owner, f.uuid(), draft)).RaffleID}, made...)
	}
	list := func(actor Actor, page Page) []Summary {
		t.Helper()
		return must[[]Summary](f)(f.ClientRaffles(t.Context(), actor, s.clientID, page))
	}

	var read []string
	var after *string
	for _, size := range []int{2, 1, 0} {
		found := list(s.owner, Page{After: after, Limit: 2})
		if len(found) != size {
			t.Fatalf("a page has %d raffles, want %d", len(found), size)
		}
		for _, raffle := range found {
			read = append(read, raffle.ID)
			after = &raffle.ID
		}
	}
	if !reflect.DeepEqual(read, made) {
		t.Errorf("read %v, want the last one first: %v", read, made)
	}

	first := list(moderator, Page{Limit: 20})[2]
	want := Summary{ID: s.created.RaffleID, Code: s.created.Code, Title: s.draft.Title, Status: "DRAFT", EndsAt: first.EndsAt, TotalTickets: 100, CreatedAt: first.CreatedAt}
	if first != want {
		t.Errorf("a raffle in the list reads %+v, want %+v", first, want)
	}
}

func TestAPageGoesOnOnlyFromARaffleOfTheOrganizer(t *testing.T) {
	f := connect(t)
	s, other := f.newDraft(), f.newDraft()
	for _, cursor := range []string{other.created.RaffleID, f.uuid()} {
		_, err := f.ClientRaffles(t.Context(), s.owner, s.clientID, Page{After: &cursor, Limit: 20})
		f.wantCode(err, "ERR_OPER_ARGUMENT")
	}
}

func TestTheListCountsTheTicketsSold(t *testing.T) {
	f := connect(t)
	buyer, order := f.newOrder()
	payment := must[Payment](f)(f.RegisterPayment(t.Context(), buyer, order.ID))
	must[Settlement](f)(f.ApprovePayment(t.Context(), f.uuid(), Notice{payment.Reference, order.Cash, order.Currency}))
	var clientID string
	dbtest.AsOwner(t, `SELECT r.client_id::text FROM raffles r JOIN orders o ON o.raffle_id = r.id WHERE o.id = $1`, []any{order.ID}, &clientID)
	found := must[[]Summary](f)(f.ClientRaffles(t.Context(), moderator, clientID, Page{Limit: 20}))
	if len(found) != 1 || found[0].TicketsSold != 1 || found[0].PublishedAt == nil {
		t.Errorf("the list reads %+v, want one published raffle with one ticket sold", found)
	}
}

func TestWhatIsNotYoursReadsAsIfItDidNotExist(t *testing.T) {
	f := connect(t)
	s := f.newValuation()
	stranger, _ := f.newOrganizer()
	for _, id := range []string{s.created.RaffleID, f.uuid()} {
		_, err := f.Management(t.Context(), stranger, id)
		f.wantCode(err, store.CodeNotFound)
	}
	for _, id := range []string{s.valuation.ID, f.uuid()} {
		_, err := f.ReadValuation(t.Context(), stranger, id)
		f.wantCode(err, store.CodeNotFound)
	}
	if found := must[[]Summary](f)(f.ClientRaffles(t.Context(), stranger, s.clientID, Page{Limit: 20})); len(found) != 0 {
		t.Errorf("a stranger reads %+v", found)
	}

	_, err := f.ReadValuation(t.Context(), compliance, s.valuation.ID)
	f.wantCode(err, store.CodeForbidden)
	impostor := Actor{ID: s.owner.ID, Subrole: "ADMIN_MODERATION"}
	_, err = f.Management(t.Context(), impostor, s.created.RaffleID)
	f.wantCode(err, store.CodeForbidden)
}
