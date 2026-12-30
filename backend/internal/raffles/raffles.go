// Package raffles holds the use cases of a raffle, from its draft to a paid ticket. Each one calls
// its operation in the database, which owns the money, the states and who may do what. Nothing is
// kept here. What is read comes from functions of the database, which decide who sees what.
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

// Managed is a raffle for the people who manage it. Everything is as the database gives it.
type Managed struct {
	ID            string
	Code          string
	Slug          string
	Title         string
	Status        string
	ClientID      string
	TraceID       string // of the raffle, for its next steps
	Currency      string
	TicketPrice   Money
	TotalTickets  int
	GrossRequired Money
	Fee           Money
	ClientNet     Money
	EndsAt        time.Time
	PublishedAt   *time.Time
	Prize         ManagedPrize
	// ValuationID is nil while there is none, or if the actor may not read it.
	ValuationID       *string
	AffidavitAccepted bool
	Terms             *ManagedTerms
	// Minimum is nil while the prize has no approved value, or if the actor may not know it yet.
	Minimum *Minimum
}

type ManagedPrize struct {
	ID            string
	Title         string
	Description   *string
	Category      string
	Currency      string
	DeclaredValue Money
}

// ManagedTerms are the last ones. Content is byte by byte what publishing asks for.
type ManagedTerms struct {
	ID                string
	Version           int
	TemplateVersionID string
	Content           string
	ContentHash       string
	FrozenAt          *time.Time
}

// Summary is a raffle in a list.
type Summary struct {
	ID           string
	Code         string
	Title        string
	Status       string
	EndsAt       time.Time
	PublishedAt  *time.Time
	TotalTickets int
	TicketsSold  int
	CreatedAt    time.Time
}

// Page asks for what comes after one of the list, the last that was read, or for the first page.
type Page struct {
	After *string
	Limit int
}

// PositionPage asks for what comes after a position in time, or for the first page. The raffle that
// was there may be in the list no more.
type PositionPage struct {
	After *Position
	Limit int
}

type Position struct {
	At time.Time
	ID string
}

// Waiting is a raffle in a step of its review, for the staff that sees that step.
type Waiting struct {
	ID           string
	Code         string
	Title        string
	Status       string
	Market       string
	ClientID     string
	ClientName   string
	TotalTickets int
	Since        time.Time // when it got to the step
}

// ValuationDetail is a valuation with the prices it stands on. A PENDING one that has a deviation
// was measured, and needs another signature.
type ValuationDetail struct {
	ID              string
	PrizeID         string
	RaffleID        string
	Band            string
	Currency        string
	DeclaredValue   Money
	Outcome         string
	ApprovedValue   *Money
	MedianReference *Money
	DeviationBP     *int
	DecidedAt       *time.Time
	References      []MarketReference
}

// MarketReference is a Reference as the database keeps it.
type MarketReference struct {
	ID          string `json:"id"`
	SourceName  string `json:"source_name"`
	SourceURL   string `json:"source_url"`
	Price       Money  `json:"price"`
	Currency    string `json:"currency"`
	CapturedOn  string `json:"captured_at"`
	AuthorParty string `json:"author_party"`
}

// Listed is a raffle for sale as anybody may read it. It says nothing about what it
// collects.
type Listed struct {
	ID               string
	Code             string
	Slug             string
	Title            string
	Status           string
	Currency         string
	TicketPrice      Money
	EndsAt           time.Time // when the sale closes, with the time it was paused
	TotalTickets     int
	TicketsSold      int
	TicketsAvailable *int // to reserve now: the total without the sold ones and the reserved ones
	MinimumTickets   *int
	MinimumReached   *bool
	Organizer        *string // its trade name, or nil: its legal name is never public
	Prize            *PublishedPrize
}

// Published is a raffle that anybody may read, whether it still sells or not.
type Published struct {
	Listed
	PublishedAt    time.Time
	ClaimDays      int    // to claim the prize
	DeliveryDays   int    // to deliver it
	UnclaimedRoute string // when nobody claims it
	ShippingPaidBy string // WINNER or CLIENT
	SaleOpen       bool   // by its status, its hour and its market, whether there are tickets left or not
	PaymentOpen    bool   // paying a reservation in force would give its tickets
	MarketOpen     bool   // whatever its own status is
	Terms          *PublishedTerms
}

type PublishedPrize struct {
	Title         string
	Description   *string // not in a list
	Category      string
	Currency      string
	ApprovedValue *Money
}

// PublishedTerms are the frozen ones.
type PublishedTerms struct {
	Version     int
	Content     string
	ContentHash string
	FrozenAt    time.Time
}

// Purchase is an order for whoever made it. State is where the purchase is, worked out by the
// database: Status alone does not tell a charge that is open from money that came in without a ticket.
// The payment is the one with money in it, or the open one, or the last one.
type Purchase struct {
	ID               string
	RaffleID         string
	Quantity         int
	Status           string
	State            string
	Currency         string
	UnitPrice        Money
	Cash             Money
	ReservedUntil    *time.Time
	CreatedAt        time.Time
	PaidAt           *time.Time
	TraceID          string // of the order, for its next steps
	PaymentReference *string
	PaymentStatus    *string
	TicketNumbers    []int // the ones in force, or the first of them
	TicketsInForce   int
}

// Holding is what somebody has in a raffle. There may be more tickets of their Own than Tickets.
type Holding struct {
	RaffleID     string
	Code         string
	Title        string
	Status       string
	EndsAt       time.Time
	TotalTickets int
	TicketsSold  int
	Own          int
	OwnInForce   int
	Tickets      []Ticket
}

// Ticket is one of whoever reads it, also if it was voided.
type Ticket struct {
	ID      string  `json:"id"`
	Number  int     `json:"ticket_number"`
	Status  string  `json:"status"`
	OrderID *string `json:"order_id"`
}

// PendingDocument is a legal document that stops an action. Without a version in force there is
// nothing to accept, and the Reason says so.
type PendingDocument struct {
	Code          string  `json:"document_code"`
	Title         string  `json:"title"`
	VersionID     *string `json:"version_id"`
	VersionNumber *int    `json:"version_number"`
	BodyHash      *string `json:"body_hash"`
	Reason        string  `json:"reason"`
}

// Service is what the HTTP layer needs. Rejections come back as *Error.
type Service interface {
	// Management and ReadValuation reject with ERR_RESOURCE_NOT_FOUND also what is somebody else's.
	Management(ctx context.Context, actor Actor, raffleID string) (Managed, error)
	ReadValuation(ctx context.Context, actor Actor, valuationID string) (ValuationDetail, error)
	// ClientRaffles gives the last ones first, and none of an organizer that the actor may not see.
	ClientRaffles(ctx context.Context, actor Actor, clientID string, page Page) ([]Summary, error)
	// OnSale gives what can be bought now, the first to close first.
	OnSale(ctx context.Context, page PositionPage) ([]Listed, error)
	// Waiting gives what the actor may see of what waits for a review, the first to get there first.
	// Whoever sees no step is rejected with ERR_RBAC_FORBIDDEN.
	Waiting(ctx context.Context, actor Actor, page PositionPage) ([]Waiting, error)
	// Published goes by the id, the slug or the code, and rejects a draft as if it did not exist.
	Published(ctx context.Context, ref string) (Published, error)
	// Purchases and Holdings give what is of the actor and nothing else, the last ones first.
	Purchases(ctx context.Context, actor Actor, raffleID string, page Page) ([]Purchase, error)
	Holdings(ctx context.Context, actor Actor, page Page) ([]Holding, error)
	// PendingDocuments are the ones the actor has to accept before the action. Only the one of
	// verifying an identity goes without a raffle.
	PendingDocuments(ctx context.Context, actor Actor, action, raffleID string) ([]PendingDocument, error)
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
	// RegisterPayment opens no payment that would give no tickets.
	RegisterPayment(ctx context.Context, actor Actor, orderID string) (Payment, error)
	// CheckPayment fails if paying the order now would give no tickets. It charges and writes nothing.
	CheckPayment(ctx context.Context, actor Actor, orderID string) error
	ApprovePayment(ctx context.Context, traceID string, notice Notice) (Settlement, error)
}
