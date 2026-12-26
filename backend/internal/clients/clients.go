// Package clients holds the use cases of an organizer: sign-up, KYB file and activation.
// Who may do each one is decided by the database, not here.
package clients

import "context"

// Actor is the person who acts. Subrole is empty for an owner.
type Actor struct {
	ID      string
	Subrole string
}

// IsStaff reports whether the actor works at Libox.
func (a Actor) IsStaff() bool { return a.Subrole != "" }

// Client is an organizer. KYBStatus is nil while no KYB file has been submitted.
type Client struct {
	ID          string
	DisplayName string
	Kind        string
	Market      string
	Status      string
	KYBStatus   *string
}

// KYB is the file that proves who is behind an organizer.
type KYB struct {
	ID     string
	Status string
}

// Error is a rejection with a stable code (ERR_...). Cause is for the log, never for the user.
type Error struct {
	Code  string
	Cause error
}

func (e *Error) Error() string {
	if e.Cause == nil {
		return e.Code
	}
	return e.Code + ": " + e.Cause.Error()
}

func (e *Error) Unwrap() error { return e.Cause }

// Service is what the HTTP layer needs. Rejections come back as *Error.
type Service interface {
	List(ctx context.Context, actor Actor) ([]Client, error)
	Get(ctx context.Context, actor Actor, clientID string) (Client, error)
	Create(ctx context.Context, actor Actor, traceID, displayName string) (Client, error)
	SubmitKYB(ctx context.Context, actor Actor, traceID, clientID string) (KYB, error)
	ApproveKYB(ctx context.Context, actor Actor, traceID, clientID, reason, expiresOn string) (KYB, error)
	// Activate returns the resulting status of the organizer.
	Activate(ctx context.Context, actor Actor, traceID, clientID, reason string) (string, error)
	// VerifyIdentity reports whether the person ends up verified.
	VerifyIdentity(ctx context.Context, actor Actor, traceID, result string) (bool, error)
	Verified(ctx context.Context, personIDs []string) (map[string]bool, error)
}
