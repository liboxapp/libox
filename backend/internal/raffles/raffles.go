// Package raffles holds the use cases of a raffle, from its draft to a paid ticket. Each one calls
// its operation in the database, which owns the money, the states and who may do what. Nothing is
// kept here: the application cannot read raffles, prizes, valuations, orders, payments or tickets,
// so every answer carries all that the operation returned.
package raffles

import (
	"context"
	"time"

	"github.com/liboxapp/libox/backend/internal/store"
)

type (
	Actor = store.Actor
	Error = store.Error
)

// Money is an amount in cents. All of it is in the currency of the only market.
type Money = int64

// Currency is the one of the market.
const Currency = "PEN"

// Draft is what an organizer wants to raffle.
type Draft struct {
	ClientID       string
	Title          string
	Slug           string
	TargetNet      Money
	TicketPrice    Money
	UnclaimedRoute string
	EndsAt         time.Time
	Prize          Prize
}

type Prize struct {
	Category      string
	Regime        string
	Title         string
	Description   string // optional
	DeclaredValue Money
}

// Created is a raffle with its accounts, as the database worked them out.
type Created struct {
	RaffleID      string
	PrizeID       string
	Code          string
	GrossRequired Money
	Fee           Money
	ClientNet     Money
	TotalTickets  int
}

// Trigger is one of the moves of a raffle that need nothing else in their transaction.
type Trigger string

const (
	Submit          Trigger = "SUBMIT_FOR_REVIEW"
	PassValuation   Trigger = "VALUATION_APPROVED"
	PassLegalGate   Trigger = "LEGAL_GATE_PASSED"
	publishNow      Trigger = "APPROVE_IMMEDIATE"
	outcomeApproved         = "APPROVED"
)

// Moved is where a raffle is after a transition.
type Moved struct {
	TransitionID string
	Status       string
}

// Valuation is the file where the prize is valued. Created is false if there was one already.
type Valuation struct {
	ID      string
	Band    string
	Created bool
}

// Reference is the price of the prize in a shop.
type Reference struct {
	SourceName string
	SourceURL  string
	Price      Money
	CapturedOn string // YYYY-MM-DD, in the day of the market
}

// Minimum is what a raffle has to sell. Publishing asks for it back.
type Minimum struct {
	Tickets int
	Amount  Money
}

// Decision is what came out of approving a prize. Only the outcome APPROVED goes on, and only then
// there is a Minimum.
type Decision struct {
	Outcome       string
	RaffleID      string
	ApprovedTotal *Money
	Minimum       *Minimum
}

// Terms is the text to freeze, byte by byte as it was drafted, with the minimum it announces.
type Terms struct {
	Content string
	Minimum Minimum
}

// Acceptance is a legal document accepted by a person, or by an organizer if ClientID is given.
type Acceptance struct {
	DocumentVersionID string
	EvidenceHash      string
	RaffleID          string // optional
	ClientID          string // optional
}

// OrderRequest carries the key of the caller and the hash of what they sent. Telling a repeated
// request from a new one is up to the database.
type OrderRequest struct {
	RaffleID       string
	Quantity       int32
	IdempotencyKey string
	RequestHash    string
}

type Order struct {
	ID            string
	Cash          Money
	Currency      string
	ReservedUntil *time.Time
	Created       bool
}

// Payment is a charge just opened with the simulated provider.
type Payment struct {
	ID        string
	Provider  string
	Reference string
}

// Notice is what the provider says about a charge that it approved.
type Notice struct {
	Reference string
	Amount    Money
	Currency  string
}

// Settlement is what came out of a notice. If Applied is false, the money is in and there is no ticket.
type Settlement struct {
	PaymentID     string
	OrderID       string
	ApprovedAt    *time.Time
	TicketIDs     []string
	Created       bool
	Applied       bool
	RejectionCode *string
}

// Service is what the HTTP layer needs. Rejections come back as *Error.
type Service interface {
	Create(ctx context.Context, actor Actor, traceID string, draft Draft) (Created, error)
	// DraftTerms returns the id of the terms.
	DraftTerms(ctx context.Context, actor Actor, raffleID, content, templateVersionID string) (string, error)
	Move(ctx context.Context, actor Actor, traceID, raffleID string, trigger Trigger, reason string) (Moved, error)
	OpenValuation(ctx context.Context, actor Actor, traceID, prizeID string) (Valuation, error)
	// AddReference returns the id of the reference.
	AddReference(ctx context.Context, actor Actor, valuationID string, reference Reference) (string, error)
	ApproveValuation(ctx context.Context, actor Actor, valuationID string, value Money, reason string) (Decision, error)
	// Accept returns the id of the acceptance.
	Accept(ctx context.Context, actor Actor, traceID string, acceptance Acceptance) (string, error)
	// Publish freezes the terms and publishes, or does neither. Without terms it only asks to publish.
	Publish(ctx context.Context, actor Actor, traceID, raffleID string, terms *Terms, reason string) (Moved, error)
	Order(ctx context.Context, actor Actor, traceID string, request OrderRequest) (Order, error)
	RegisterPayment(ctx context.Context, actor Actor, orderID string) (Payment, error)
	ApprovePayment(ctx context.Context, traceID string, notice Notice) (Settlement, error)
}
