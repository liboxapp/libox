package signup

import (
	"context"
	"time"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/store"
)

// codeOtherAccount is the rejection of Complete when the attempt is completed with another account.
const codeOtherAccount = "ERR_OPER_STATE"

// State is what the database answers to a step of a sign-up. What can happen on an ordinary day comes
// as a state, and not as an error, so that what was written with it stays.
type State string

const (
	// Of Start. None is an email or a phone that has an owner: nothing else is to be done.
	Create  State = "CREATE"
	Replace State = "REPLACE"
	None    State = "NONE"

	// Of more than one step. Stale is a sign-up that is not where it was: another one replaced it.
	OK          State = "OK"
	RateLimited State = "RATE_LIMITED"
	Stale       State = "STALE"
	NotFound    State = "NOT_FOUND"

	Completed   State = "COMPLETED"
	Taken       State = "TAKEN"
	Compensated State = "COMPENSATED"
	Verified    State = "VERIFIED"
)

// Document is one that whoever signs up has to accept. VersionID is empty if it has none in force, and
// BodyHash is the hash of its text, that goes back with the acceptance.
type Document struct {
	Code      string
	Title     string
	Version   int
	VersionID string
	BodyHash  string
}

// Requirements are what the market asks for to sign up.
type Requirements struct {
	MinAge    int
	TimeZone  string
	Documents []Document
}

// Acceptance is a version that the visitor accepts, with the hash of the text that was on the screen.
type Acceptance struct{ VersionID, EvidenceHash string }

// Start opens an attempt. Subject is the id that its identity will have in the provider.
type Start struct {
	EmailHash, PhoneHash, AddressHash string
	Subject                           string
	Accepted                          []Acceptance
}

// Started is an open attempt. Stale are the identities of the sign-ups that it replaces. RetryAfter comes
// with RateLimited alone.
type Started struct {
	State       State
	ChallengeID string
	Stale       []string
	RetryAfter  time.Duration
}

// SealedAcceptance is an acceptance as it is stored. The address is sealed for the row with that id.
type SealedAcceptance struct {
	Acceptance
	ID            string
	AddressSealed []byte
}

// Completion is the account with all that is created with it. The hashes are the ones of the attempt.
type Completion struct {
	AttemptID, UserID                         string
	EmailSealed, PhoneSealed, BirthDateSealed []byte
	Accepted                                  []SealedAcceptance
	AddressHash                               string
	DeviceFingerprint, UserAgent              string
}

// CodeUse is the account that a code is for. It is all there with OK alone, and RetryAfter with
// RateLimited.
type CodeUse struct {
	State       State
	UserID      string
	EmailSealed []byte
	Subject     string
	RetryAfter  time.Duration
}

// TooSoon refuses a code to whoever has to wait for it.
type TooSoon struct{ After time.Duration }

func (e *TooSoon) Error() string { return auth.CodeRateLimited + ": " + e.After.String() + " left" }

func (e *TooSoon) Unwrap() error { return &store.Error{Code: auth.CodeRateLimited} }

// Underage is what stays of a minor who tried to sign up. Never the date of birth.
type Underage struct {
	EmailHash, PhoneHash, AddressHash string
	Age                               int
}

// Store is the sign-up in the database. Its rules are the database's: who replaces whom, how many codes
// are sent and tried, and that each step runs once. ProviderCreated, Complete and Confirm can be asked
// again: they answer the same, and write nothing else.
type Store interface {
	Requirements(ctx context.Context) (Requirements, error)
	Start(ctx context.Context, trace string, start Start) (Started, error)
	ProviderCreated(ctx context.Context, attemptID string) (State, error)
	Complete(ctx context.Context, trace string, completion Completion) (State, error)
	// Compensate notes that the identity of the attempt is deleted.
	Compensate(ctx context.Context, attemptID string) (State, error)
	UseCode(ctx context.Context, challengeID string) (CodeUse, error)
	Confirm(ctx context.Context, trace, challengeID string) (State, error)
	Resend(ctx context.Context, challengeID string) (CodeUse, error)
	RecordUnderage(ctx context.Context, trace string, underage Underage) error
}

// Identities are the accounts of the provider: auth.Identities.
type Identities interface {
	Create(ctx context.Context, subject, email, password string) error
	Delete(ctx context.Context, subject string) error
	SendCode(ctx context.Context, email string) error
	Confirm(ctx context.Context, trace, email, code string) error
	IsConfirmed(ctx context.Context, subject string) (bool, error)
}
