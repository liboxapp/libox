package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/liboxapp/libox/backend/internal/raffles"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	idempotencyHeader = "Idempotency-Key"

	maxTitleRunes       = 140
	maxSlugBytes        = 160
	maxPrizeTitleRunes  = 160
	maxDescriptionRunes = 2000
	maxShopRunes        = 120
	maxURLBytes         = 2000
	maxReferenceRunes   = 120
	// Publishing sends the terms again with more around them, and it has to fit in a body too.
	maxTermsBytes = 32 << 10
)

var (
	amountPattern = regexp.MustCompile(`^(0|[1-9][0-9]*)$`)
	slugPattern   = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	hashPattern   = regexp.MustCompile(`^[0-9a-f]{64}$`)
	keyPattern    = regexp.MustCompile(`^[!-~]{1,120}$`)
	// A currency that is not the one of the market is for the database to refuse.
	currencyPattern = regexp.MustCompile(`^[A-Z]{3}$`)

	unclaimedRoutes = []string{"CANCEL", "REDRAW"}
	prizeCategories = []string{"P_A", "P_B", "P_C1", "P_C2", "P_D", "P_E", "P_F"}
	prizeRegimes    = []string{"EXISTENTE", "PRODUCIBLE"}
)

func (s *server) raffleRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v2/raffles", s.handle(http.StatusCreated, s.createRaffle))
	mux.HandleFunc("POST /api/v2/raffles/{id}/terms", s.handle(http.StatusCreated, s.draftTerms))
	mux.HandleFunc("POST /api/v2/raffles/{id}/submit", s.handle(http.StatusOK, s.submitRaffle))
	mux.HandleFunc("POST /api/v2/prizes/{id}/valuations", s.handle(http.StatusCreated, s.openValuation))
	mux.HandleFunc("POST /api/v2/valuations/{id}/references", s.handle(http.StatusCreated, s.addReference))
	mux.HandleFunc("POST /api/v2/valuations/{id}/decisions", s.handle(http.StatusCreated, s.decideValuation))
	mux.HandleFunc("POST /api/v2/raffles/{id}/valuation-gate/decisions", s.handle(http.StatusCreated, s.passGate(raffles.PassValuation)))
	mux.HandleFunc("POST /api/v2/raffles/{id}/legal-gate/decisions", s.handle(http.StatusCreated, s.passGate(raffles.PassLegalGate)))
	mux.HandleFunc("POST /api/v2/raffles/{id}/moderation/decisions", s.handle(http.StatusCreated, s.decideModeration))
	mux.HandleFunc("POST /api/v2/legal/acceptances", s.handle(http.StatusCreated, s.acceptDocument))
	mux.HandleFunc("POST /api/v2/orders", s.handle(http.StatusCreated, s.createOrder))
	mux.HandleFunc("POST /api/v2/local/orders/{id}/payments", s.handle(http.StatusCreated, s.registerPayment))
	mux.HandleFunc("POST /api/v2/local/orders/{id}/payment-checks", s.handle(http.StatusOK, s.checkPayment))
	mux.HandleFunc("POST /api/v2/local/payment-approvals", s.handle(http.StatusOK, s.approvePayment))
}

// --- input ------------------------------------------------------------------------------

// moneyBody is how the contract writes an amount: cents in a string, so that no client rounds it.
type moneyBody struct {
	Amount   string `json:"amount"`
	Currency string `json:"currency"`
}

func moneyOf(amount raffles.Money) moneyBody {
	return moneyBody{strconv.FormatInt(amount, 10), raffles.Currency}
}

type minimumBody struct {
	Tickets int32     `json:"tickets"`
	Amount  moneyBody `json:"amount"`
}

// form checks the fields of a request one by one and keeps the first thing that is wrong.
type form struct{ err error }

func (f *form) require(ok bool, message string) {
	if f.err == nil && !ok {
		f.err = invalid(message)
	}
}

func (f *form) money(value moneyBody, name string) raffles.Money {
	f.require(value.Currency == raffles.Currency, "Revisa "+name+": tiene que estar en soles.")
	return f.cents(value.Amount, name)
}

func (f *form) cents(text, name string) raffles.Money {
	amount, err := strconv.ParseInt(text, 10, 64)
	f.require(amountPattern.MatchString(text) && err == nil, "Revisa "+name+": tiene que ser un importe en céntimos, sin decimales.")
	return amount
}

// price is an amount that cannot be zero.
func (f *form) price(value moneyBody, name string) raffles.Money {
	amount := f.money(value, name)
	f.require(amount > 0, "Revisa "+name+": tiene que ser mayor que cero.")
	return amount
}

// line is a text of one line. It comes back without the spaces around it.
func (f *form) line(value string, max int, name string) string {
	value = strings.TrimSpace(value)
	f.require(strings.ContainsFunc(value, isVisible), "Escribe "+name+".")
	f.require(utf8.RuneCountInString(value) <= max, fmt.Sprintf("Acorta %s: admite hasta %d caracteres.", name, max))
	f.require(!hasHidden(value), "Escribe de nuevo "+name+": tiene caracteres que no se admiten.")
	return value
}

func (f *form) id(value, name string) {
	f.require(store.IsUUID(value), "Falta "+name+", o no es válido.")
}

func (f *form) optionalID(value, name string) {
	if value != "" {
		f.id(value, name)
	}
}

func (f *form) oneOf(value string, list []string, name string) {
	f.require(slices.Contains(list, value), "Elige "+name+" de la lista.")
}

// reason is optional here: the database keeps it when there is one.
func (f *form) optionalReason(value string) string {
	if strings.TrimSpace(value) == "" {
		return ""
	}
	return f.reason(value)
}

func (f *form) reason(value string) string {
	value, err := cleanReason(value)
	if f.err == nil {
		f.err = err
	}
	return value
}

// --- endpoints --------------------------------------------------------------------------

type movedBody struct {
	RaffleID     string `json:"raffle_id"`
	TransitionID string `json:"transition_id"`
	Status       string `json:"status"`
	TraceID      string `json:"trace_id"`
}

func (s *server) createRaffle(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		ClientID       string    `json:"client_id"`
		Title          string    `json:"title"`
		Slug           string    `json:"slug"`
		TargetNet      moneyBody `json:"target_net"`
		TicketPrice    moneyBody `json:"ticket_price"`
		UnclaimedRoute string    `json:"unclaimed_route"`
		EndsAt         string    `json:"ends_at"`
		Prize          struct {
			Category      string    `json:"category"`
			Regime        string    `json:"regime"`
			Title         string    `json:"title"`
			Description   string    `json:"description"`
			DeclaredValue moneyBody `json:"declared_value"`
		} `json:"prize"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	var f form
	f.id(input.ClientID, "el organizador")
	draft := raffles.Draft{
		ClientID:       input.ClientID,
		Title:          f.line(input.Title, maxTitleRunes, "el título del sorteo"),
		Slug:           input.Slug,
		TargetNet:      f.price(input.TargetNet, "lo que quieres recibir"),
		TicketPrice:    f.price(input.TicketPrice, "el precio del boleto"),
		UnclaimedRoute: input.UnclaimedRoute,
		Prize: raffles.Prize{
			Category:      input.Prize.Category,
			Regime:        input.Prize.Regime,
			Title:         f.line(input.Prize.Title, maxPrizeTitleRunes, "el nombre del premio"),
			Description:   strings.TrimSpace(input.Prize.Description),
			DeclaredValue: f.price(input.Prize.DeclaredValue, "el valor del premio"),
		},
	}
	f.require(len(draft.Slug) <= maxSlugBytes && slugPattern.MatchString(draft.Slug) && !store.IsUUID(draft.Slug),
		"Escribe la dirección del sorteo con minúsculas, números y guiones, hasta 160 caracteres.")
	f.oneOf(draft.UnclaimedRoute, unclaimedRoutes, "qué pasa si nadie reclama el premio")
	f.oneOf(draft.Prize.Category, prizeCategories, "la categoría del premio")
	f.oneOf(draft.Prize.Regime, prizeRegimes, "si el premio ya existe")
	f.require(utf8.RuneCountInString(draft.Prize.Description) <= maxDescriptionRunes && !strings.ContainsRune(draft.Prize.Description, 0),
		"Escribe de nuevo la descripción del premio: admite hasta 2000 caracteres.")
	draft.EndsAt, err = time.Parse(time.RFC3339, input.EndsAt)
	f.require(err == nil, "Escribe una fecha de fin válida.")
	// Nobody would find out until publishing, when it cannot be changed.
	f.require(draft.EndsAt.After(time.Now()), "Escribe una fecha de fin que no haya pasado.")
	if f.err != nil {
		return nil, f.err
	}
	draft.EndsAt = draft.EndsAt.UTC()

	created, err := s.raffles.Create(r.Context(), actor, traceOf(r), draft)
	if store.HasCode(err, codeArgument) {
		return nil, &explained{err, "El mercado no admite estos importes. Revisa lo que quieres recibir, el valor del premio y " +
			"el precio del boleto: si el boleto es muy caro, salen tan pocos que una sola persona los compraría casi todos."}
	}
	if err != nil {
		return nil, err
	}
	return struct {
		RaffleID      string    `json:"raffle_id"`
		PrizeID       string    `json:"prize_id"`
		Code          string    `json:"raffle_code"`
		GrossRequired moneyBody `json:"gross_required"`
		Fee           moneyBody `json:"libox_fee"`
		ClientNet     moneyBody `json:"client_net"`
		TotalTickets  int       `json:"total_tickets"`
		TraceID       string    `json:"trace_id"`
	}{created.RaffleID, created.PrizeID, created.Code, moneyOf(created.GrossRequired), moneyOf(created.Fee), moneyOf(created.ClientNet),
		created.TotalTickets, traceOf(r)}, nil
}

func (s *server) draftTerms(r *http.Request) (any, error) {
	actor, raffleID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Content           string `json:"content"`
		TemplateVersionID string `json:"template_version_id"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	// The text goes on as it came: publishing compares it byte by byte.
	var f form
	f.require(strings.ContainsFunc(input.Content, isVisible) && !strings.ContainsRune(input.Content, 0), "Escribe las bases del sorteo.")
	f.require(len(input.Content) <= maxTermsBytes, "Acorta las bases: son demasiado largas.")
	f.id(input.TemplateVersionID, "la plantilla de las bases")
	if f.err != nil {
		return nil, f.err
	}
	id, err := s.raffles.DraftTerms(r.Context(), actor, raffleID, input.Content, input.TemplateVersionID)
	if err != nil {
		return nil, err
	}
	return struct {
		ID      string `json:"terms_id"`
		TraceID string `json:"trace_id"`
	}{id, traceOf(r)}, nil
}

func (s *server) submitRaffle(r *http.Request) (any, error) {
	actor, raffleID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	return s.move(r, actor, raffleID, raffles.Submit, "")
}

func (s *server) move(r *http.Request, actor store.Actor, raffleID string, trigger raffles.Trigger, reason string) (any, error) {
	moved, err := s.raffles.Move(r.Context(), actor, traceOf(r), raffleID, trigger, reason)
	if err != nil {
		return nil, err
	}
	return movedBody{raffleID, moved.TransitionID, moved.Status, traceOf(r)}, nil
}

func (s *server) passGate(trigger raffles.Trigger) func(*http.Request) (any, error) {
	return func(r *http.Request) (any, error) {
		actor, raffleID, err := s.actorAndID(r)
		if err != nil {
			return nil, err
		}
		var input struct {
			Outcome string `json:"outcome"`
			Reason  string `json:"reason"`
		}
		if err := decode(r, &input); err != nil {
			return nil, err
		}
		var f form
		f.require(input.Outcome == "PASSED", "Por ahora esta revisión solo se puede dar por pasada.")
		reason := f.optionalReason(input.Reason)
		if f.err != nil {
			return nil, f.err
		}
		return s.move(r, actor, raffleID, trigger, reason)
	}
}

func (s *server) openValuation(r *http.Request) (any, error) {
	actor, prizeID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	valuation, err := s.raffles.OpenValuation(r.Context(), actor, traceOf(r), prizeID)
	if err != nil {
		return nil, err
	}
	return struct {
		ID      string `json:"valuation_id"`
		Band    string `json:"band"`
		Created bool   `json:"created"`
		TraceID string `json:"trace_id"`
	}{valuation.ID, valuation.Band, valuation.Created, traceOf(r)}, nil
}

func (s *server) addReference(r *http.Request) (any, error) {
	actor, valuationID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		SourceName string    `json:"source_name"`
		SourceURL  string    `json:"source_url"`
		Price      moneyBody `json:"price"`
		CapturedOn string    `json:"captured_on"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	var f form
	reference := raffles.Reference{
		SourceName: f.line(input.SourceName, maxShopRunes, "el nombre del comercio"),
		SourceURL:  input.SourceURL,
		Price:      f.money(input.Price, "el precio"),
		CapturedOn: input.CapturedOn,
	}
	address, err := url.Parse(reference.SourceURL)
	f.require(err == nil && len(reference.SourceURL) <= maxURLBytes && (address.Scheme == "https" || address.Scheme == "http") && address.Hostname() != "",
		"Escribe la dirección web del comercio, completa.")
	f.require(checkDate(reference.CapturedOn) == nil, "Escribe una fecha válida para el precio.")
	if f.err != nil {
		return nil, f.err
	}
	id, err := s.raffles.AddReference(r.Context(), actor, valuationID, reference)
	if err != nil {
		return nil, err
	}
	return struct {
		ID      string `json:"reference_id"`
		TraceID string `json:"trace_id"`
	}{id, traceOf(r)}, nil
}

func (s *server) decideValuation(r *http.Request) (any, error) {
	actor, valuationID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Outcome       string    `json:"outcome"`
		ApprovedValue moneyBody `json:"approved_value"`
		Reason        string    `json:"reason"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	var f form
	f.require(input.Outcome == "APPROVED", "Por ahora un premio solo se puede aprobar.")
	value, reason := f.money(input.ApprovedValue, "el valor aprobado"), f.reason(input.Reason)
	if f.err != nil {
		return nil, f.err
	}
	decision, err := s.raffles.ApproveValuation(r.Context(), actor, valuationID, value, reason)
	if err != nil {
		return nil, err
	}
	// The outcome is the one of the database: it can be PENDING or AUTO_REJECTED, without an error.
	body := struct {
		ValuationID   string       `json:"valuation_id"`
		RaffleID      string       `json:"raffle_id"`
		Outcome       string       `json:"outcome"`
		ApprovedTotal *moneyBody   `json:"approved_total"`
		Minimum       *minimumBody `json:"minimum"`
		TraceID       string       `json:"trace_id"`
	}{ValuationID: valuationID, RaffleID: decision.RaffleID, Outcome: decision.Outcome, TraceID: traceOf(r)}
	if decision.ApprovedTotal != nil {
		total := moneyOf(*decision.ApprovedTotal)
		body.ApprovedTotal = &total
	}
	if decision.Minimum != nil {
		body.Minimum = &minimumBody{int32(decision.Minimum.Tickets), moneyOf(decision.Minimum.Amount)}
	}
	return body, nil
}

// decideModeration publishes. Whether terms had to come is for the database to say.
func (s *server) decideModeration(r *http.Request) (any, error) {
	actor, raffleID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		Outcome string       `json:"outcome"`
		Reason  string       `json:"reason"`
		Terms   *string      `json:"terms"`
		Minimum *minimumBody `json:"minimum"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	var f form
	f.require(input.Outcome == "APPROVE_IMMEDIATE", "Por ahora un sorteo solo se puede publicar de inmediato.")
	f.require((input.Terms == nil) == (input.Minimum == nil), "Las bases van con el mínimo de boletos que enuncian.")
	reason := f.optionalReason(input.Reason)
	var terms *raffles.Terms
	if input.Terms != nil && input.Minimum != nil {
		f.require(!strings.ContainsRune(*input.Terms, 0), "Las bases tienen caracteres que no se admiten.")
		terms = &raffles.Terms{Content: *input.Terms,
			Minimum: raffles.Minimum{Tickets: int(input.Minimum.Tickets), Amount: f.money(input.Minimum.Amount, "el mínimo del sorteo")}}
	}
	if f.err != nil {
		return nil, f.err
	}
	moved, err := s.raffles.Publish(r.Context(), actor, traceOf(r), raffleID, terms, reason)
	if err != nil {
		return nil, err
	}
	return movedBody{raffleID, moved.TransitionID, moved.Status, traceOf(r)}, nil
}

func (s *server) acceptDocument(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	var input struct {
		DocumentVersionID string `json:"document_version_id"`
		EvidenceHash      string `json:"evidence_hash"`
		ScopeRaffleID     string `json:"scope_raffle_id"`
		ClientID          string `json:"client_id"`
	}
	if err := decode(r, &input); err != nil {
		return nil, err
	}
	var f form
	f.id(input.DocumentVersionID, "el documento")
	f.require(hashPattern.MatchString(input.EvidenceHash), "Falta la huella del documento, o no es válida.")
	f.optionalID(input.ScopeRaffleID, "el sorteo")
	f.optionalID(input.ClientID, "el organizador")
	if f.err != nil {
		return nil, f.err
	}
	id, err := s.raffles.Accept(r.Context(), actor, traceOf(r), raffles.Acceptance{DocumentVersionID: input.DocumentVersionID,
		EvidenceHash: input.EvidenceHash, RaffleID: input.ScopeRaffleID, ClientID: input.ClientID})
	if err != nil {
		return nil, err
	}
	return struct {
		ID                string `json:"acceptance_id"`
		DocumentVersionID string `json:"document_version_id"`
		TraceID           string `json:"trace_id"`
	}{id, input.DocumentVersionID, traceOf(r)}, nil
}

// createOrder passes on the key of the caller and the hash of the body as it arrived. The database
// keeps them, compares them and decides.
func (s *server) createOrder(r *http.Request) (any, error) {
	actor, err := s.actorOf(r)
	if err != nil {
		return nil, err
	}
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, &invalidRequest{unreadableMessage, err}
	}
	var input struct {
		RaffleID string `json:"raffle_id"`
		Quantity int32  `json:"quantity"`
	}
	if err := decodeFrom(bytes.NewReader(raw), &input); err != nil {
		return nil, err
	}
	key := r.Header.Get(idempotencyHeader)
	var f form
	f.require(keyPattern.MatchString(key), "Falta la clave de la compra, o no es válida.")
	f.id(input.RaffleID, "el sorteo")
	f.require(input.Quantity > 0, "Elige cuántos boletos quieres.")
	if f.err != nil {
		return nil, f.err
	}
	hash := sha256.Sum256(raw)
	order, err := s.raffles.Order(r.Context(), actor, traceOf(r), raffles.OrderRequest{RaffleID: input.RaffleID, Quantity: input.Quantity,
		IdempotencyKey: key, RequestHash: hex.EncodeToString(hash[:])})
	if err != nil {
		return nil, err
	}
	return struct {
		ID            string     `json:"order_id"`
		RaffleID      string     `json:"raffle_id"`
		Quantity      int32      `json:"quantity"`
		Cash          moneyBody  `json:"cash_amount"`
		ReservedUntil *time.Time `json:"reserved_until"`
		Created       bool       `json:"created"`
		TraceID       string     `json:"trace_id"`
	}{order.ID, input.RaffleID, input.Quantity, moneyBody{strconv.FormatInt(order.Cash, 10), order.Currency}, order.ReservedUntil, order.Created, traceOf(r)}, nil
}

func (s *server) registerPayment(r *http.Request) (any, error) {
	actor, orderID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	payment, err := s.raffles.RegisterPayment(r.Context(), actor, orderID)
	if err != nil {
		return nil, err
	}
	return struct {
		ID        string `json:"payment_id"`
		OrderID   string `json:"order_id"`
		Provider  string `json:"provider"`
		Reference string `json:"provider_reference"`
		TraceID   string `json:"trace_id"`
	}{payment.ID, orderID, payment.Provider, payment.Reference, traceOf(r)}, nil
}

// checkPayment is for a payment that is open since a while ago: before the person is sent to pay it.
func (s *server) checkPayment(r *http.Request) (any, error) {
	actor, orderID, err := s.actorAndID(r)
	if err != nil {
		return nil, err
	}
	if err := s.raffles.CheckPayment(r.Context(), actor, orderID); err != nil {
		return nil, err
	}
	return struct {
		OrderID string `json:"order_id"`
		TraceID string `json:"trace_id"`
	}{orderID, traceOf(r)}, nil
}

// maxLoggedNotice is how much of a notice that is not understood goes to the log, in bytes.
const maxLoggedNotice = 1000

// approvePayment plays the notice of the provider, which does not exist in local.
func (s *server) approvePayment(r *http.Request) (any, error) {
	if _, err := s.actorOf(r); err != nil {
		return nil, err
	}
	var input struct {
		Reference string    `json:"provider_reference"`
		Amount    moneyBody `json:"amount"`
	}
	raw, err := io.ReadAll(r.Body)
	if err == nil {
		err = decodeFrom(bytes.NewReader(raw), &input)
	} else {
		err = &invalidRequest{unreadableMessage, err}
	}
	f := form{err: err}
	notice := raffles.Notice{Reference: f.line(input.Reference, maxReferenceRunes, "la referencia del cobro"),
		Amount: f.cents(input.Amount.Amount, "el importe cobrado"), Currency: input.Amount.Currency}
	f.require(currencyPattern.MatchString(notice.Currency), "Revisa la moneda del cobro.")
	if f.err != nil {
		// The provider charged, whatever it wrote: somebody has to look at it.
		s.logger.Error("payment notice not understood", "trace_id", traceOf(r), "reference", input.Reference,
			"notice", string(raw[:min(len(raw), maxLoggedNotice)]))
		return nil, f.err
	}
	settled, err := s.raffles.ApprovePayment(r.Context(), traceOf(r), notice)
	if err != nil {
		return nil, err
	}
	if settled.RejectionCode != nil {
		code := public(*settled.RejectionCode)
		settled.RejectionCode = &code
	}
	return struct {
		PaymentID     string     `json:"payment_id"`
		OrderID       string     `json:"order_id"`
		ApprovedAt    *time.Time `json:"approved_at"`
		TicketIDs     []string   `json:"ticket_ids"`
		Created       bool       `json:"created"`
		Applied       bool       `json:"applied"`
		RejectionCode *string    `json:"rejection_code"`
		TraceID       string     `json:"trace_id"`
	}{settled.PaymentID, settled.OrderID, settled.ApprovedAt, append([]string{}, settled.TicketIDs...), settled.Created, settled.Applied,
		settled.RejectionCode, traceOf(r)}, nil
}

// explained is a rejection of the database that this endpoint can explain better than its code.
type explained struct {
	error
	message string
}

func (e *explained) Unwrap() error { return e.error }

func explanationOf(err error) (string, bool) {
	var better *explained
	if errors.As(err, &better) {
		return better.message, true
	}
	return "", false
}
