// Package signup creates the account of a visitor and confirms its email (L3 V27 §7.3 and §8.2). Nothing
// that it answers tells whether an email or a phone has an account already.
package signup

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/netip"
	"runtime/debug"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	CodeUnderage           = "ERR_IDENTITY_UNDERAGE"
	CodeNoEffectiveVersion = "ERR_LEGAL_NO_EFFECTIVE_VERSION"
)

// What a visitor can write wrong. An email or a phone without its form is pii.ErrBadEmail or pii.ErrBadPhone.
var (
	ErrBadPassword    = errors.New("the password has fewer than 12 characters or more than 72 bytes")
	ErrBadBirthDate   = errors.New("nobody can have that date of birth")
	ErrTestEmailsOnly = errors.New("there is no real provider, so it only takes test emails")
)

const (
	minPasswordRunes = 12
	maxPasswordBytes = 72 // bcrypt, and so Supabase Auth, reads no more. The contract lets 128 characters in
	firstBirthYear   = 1900
	maxAgentRunes    = 512
	platform         = "WEB"
	testDomain       = "@libox.test"

	// finishLimit is for what comes after the answer, and undoLimit for taking it back. Together they are
	// under the minute that the database leaves between two sign-ups with the same email or phone.
	finishLimit = 40 * time.Second
	undoLimit   = 15 * time.Second

	// checkLimit is for what the provider says of a code. The web waits 10 seconds for the whole answer.
	checkLimit = 5 * time.Second
)

// Input is what a visitor sends to sign up.
type Input struct {
	Email, Password, Phone, BirthDate string
	Accepted                          []Acceptance
	Address                           netip.Addr
	UserAgent                         string
}

// Options are what the service works with.
type Options struct {
	Store      Store
	Identities Identities
	Vault      *pii.Vault
	Logger     *slog.Logger
	Now        func() time.Time
}

// Service signs people up.
type Service struct {
	store      Store
	identities Identities
	vault      *pii.Vault
	logger     *slog.Logger
	now        func() time.Time
	limit      time.Duration
	pending    sync.WaitGroup
}

// New builds the service.
func New(o Options) *Service {
	return &Service{store: o.Store, identities: o.Identities, vault: o.Vault, logger: o.Logger, now: o.Now, limit: finishLimit}
}

// Wait ends when nothing is left of the sign-ups that were answered.
func (s *Service) Wait() { s.pending.Wait() }

// Requirements are what the market asks for. Nobody can sign up while a document has no version in force.
func (s *Service) Requirements(ctx context.Context) (Requirements, error) {
	needed, err := s.store.Requirements(ctx)
	if err != nil {
		return Requirements{}, err
	}
	if len(needed.Documents) == 0 {
		return Requirements{}, &store.Error{Code: CodeNoEffectiveVersion, Cause: errors.New("the market has no documents to sign up")}
	}
	for _, document := range needed.Documents {
		if document.VersionID == "" {
			return Requirements{}, &store.Error{Code: CodeNoEffectiveVersion, Cause: errors.New(document.Code)}
		}
	}
	return needed, nil
}

// person is a visitor whose data has its form, with what the database knows it by.
type person struct {
	Input
	birth                             time.Time
	emailHash, phoneHash, addressHash string
}

// Register opens a sign-up and gives the id that its code goes with. A new account and a repeated one
// take the same work up to the answer; the rest of a new one comes after it.
func (s *Service) Register(ctx context.Context, trace string, in Input) (string, error) {
	p, err := s.check(ctx, in)
	if err != nil {
		return "", err
	}
	if err := s.checkAge(ctx, trace, p); err != nil {
		return "", err
	}
	subject := store.NewID()
	started, err := s.store.Start(ctx, trace, Start{EmailHash: p.emailHash, PhoneHash: p.phoneHash, AddressHash: p.addressHash,
		Subject: subject, Accepted: p.Accepted})
	if store.IsLost(err) {
		s.logger.Error("the database did not say whether a sign-up started", "trace_id", trace, "cause", err.Error())
		return store.NewID(), nil // what anybody gets, and it confirms nothing
	}
	if err != nil {
		return "", err
	}
	switch started.State {
	case Create, Replace:
		s.after(ctx, trace, func(ctx context.Context) { s.finish(ctx, trace, subject, started, p) })
	case None:
	case RateLimited:
		return "", &TooSoon{started.RetryAfter}
	default:
		return "", unexpected(started.State)
	}
	return started.ChallengeID, nil
}

func (s *Service) check(ctx context.Context, in Input) (person, error) {
	p := person{Input: in}
	var err error
	if p.Email, err = pii.NormalizeEmail(in.Email); err != nil {
		return person{}, err
	}
	if !strings.HasSuffix(p.Email, testDomain) { // the provider sends nothing, so nobody leaves a real one there
		return person{}, ErrTestEmailsOnly
	}
	if utf8.RuneCountInString(in.Password) < minPasswordRunes || len(in.Password) > maxPasswordBytes {
		return person{}, ErrBadPassword
	}
	if p.birth, err = time.Parse(time.DateOnly, in.BirthDate); err != nil || p.birth.Year() < firstBirthYear {
		return person{}, ErrBadBirthDate
	}
	p.UserAgent = agentOf(in.UserAgent)
	if p.emailHash, err = s.vault.EmailHash(ctx, p.Email); err != nil {
		return person{}, err
	}
	if p.phoneHash, err = s.vault.PhoneHash(ctx, p.Phone); err != nil {
		return person{}, err
	}
	p.addressHash, err = s.vault.IPHash(ctx, p.Address)
	return p, err
}

// agentOf leaves what fits in its column and PostgreSQL can store.
func agentOf(text string) string {
	runes := []rune(strings.ReplaceAll(strings.ToValidUTF8(text, ""), "\x00", ""))
	return string(runes[:min(len(runes), maxAgentRunes)])
}

// checkAge compares with today in the market, and leaves a record of a minor.
func (s *Service) checkAge(ctx context.Context, trace string, p person) error {
	needed, err := s.Requirements(ctx)
	if err != nil {
		return err
	}
	zone, err := time.LoadLocation(needed.TimeZone)
	if err != nil {
		return fmt.Errorf("the time zone of the market: %w", err)
	}
	age := ageOn(p.birth, s.now().In(zone))
	if age < 0 {
		return ErrBadBirthDate
	}
	if age >= needed.MinAge {
		return nil
	}
	if err := s.store.RecordUnderage(ctx, trace, Underage{p.emailHash, p.phoneHash, p.addressHash, age}); err != nil {
		s.logger.Error("a minor was refused and it is not recorded", "trace_id", trace, "cause", err.Error())
	}
	return &store.Error{Code: CodeUnderage}
}

// ageOn counts birthdays. Who was born on a leap day has it on the first of March of the other years.
func ageOn(birth, today time.Time) int {
	age := today.Year() - birth.Year()
	if today.Month() < birth.Month() || today.Month() == birth.Month() && today.Day() < birth.Day() {
		age--
	}
	return age
}

// after runs the rest of a request that is answered already. It goes on if the visitor leaves.
func (s *Service) after(ctx context.Context, trace string, work func(context.Context)) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), s.limit)
	s.pending.Go(func() {
		defer cancel()
		defer func() {
			if reason := recover(); reason != nil {
				s.logger.Error("panic after the answer", "trace_id", trace, "cause", fmt.Sprintf("%v\n%s", reason, debug.Stack()))
			}
		}()
		work(ctx)
	})
}

// finish creates the identity and then the account, and sends the code when both are there. An attempt
// that stops halfway keeps the id of its identity, and the next sign-up with that email deletes it.
func (s *Service) finish(ctx context.Context, trace, subject string, started Started, p person) {
	attempt := started.ChallengeID
	failed := func(step string, err error) {
		s.logger.Error("sign-up not finished", "trace_id", trace, "attempt_id", attempt, "step", step, "cause", err.Error())
	}
	completion, err := s.seal(ctx, attempt, p)
	if err != nil {
		failed("seal", err)
		s.undo(ctx, trace, attempt, "")
		return
	}
	for _, old := range started.Stale {
		if err := s.identities.Delete(ctx, old); err != nil {
			failed("delete a replaced identity", err)
			s.undo(ctx, trace, attempt, "")
			return
		}
	}
	if err := s.identities.Create(ctx, subject, p.Email, p.Password); err != nil {
		failed("create the identity", err)
		s.undo(ctx, trace, attempt, subject)
		return
	}
	state, err := insist(func() (State, error) { return s.store.ProviderCreated(ctx, attempt) })
	if err != nil || state != OK {
		failed("note the identity", cmp.Or(err, unexpected(state)))
		if !store.CouldNot(err) && state != Completed { // or else it may be the identity of an account
			s.undo(ctx, trace, attempt, subject)
		}
		return
	}
	state, err = insist(func() (State, error) { return s.store.Complete(ctx, trace, completion) })
	// The account may be there, or is, and without its identity nobody could confirm it.
	if store.CouldNot(err) || store.HasCode(err, codeOtherAccount) {
		failed("complete", err)
		return
	}
	if err != nil || state != Completed {
		failed("complete", cmp.Or(err, unexpected(state)))
		s.undo(ctx, trace, attempt, subject)
		return
	}
	if err := s.identities.SendCode(ctx, p.Email); err != nil {
		failed("send the code", err)
	}
}

// insist asks the same again, once, when the database could not answer. Only for a step that can be repeated:
// if the first one was done after all, the second one gets its state, and never a rejection.
func insist(ask func() (State, error)) (State, error) {
	state, err := ask()
	if store.CouldNot(err) {
		return ask()
	}
	return state, err
}

func unexpected(state State) error { return fmt.Errorf("the database answered %q", state) }

// undo deletes the identity, if there can be one, and then compensates the attempt. If the identity stays,
// the next sign-up with that email gets it in its list, which has the last 20. Nobody else compensates an
// attempt, not even the one that replaces it.
func (s *Service) undo(ctx context.Context, trace, attempt, subject string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), undoLimit)
	defer cancel()
	var kept error
	if subject != "" {
		kept = s.identities.Delete(ctx, subject)
	}
	_, err := insist(func() (State, error) { return s.store.Compensate(ctx, attempt) })
	if err = errors.Join(kept, err); err != nil {
		s.logger.Error("sign-up not undone", "trace_id", trace, "attempt_id", attempt, "cause", err.Error())
	}
}

// seal prepares the account. Its device has the id of its user, as the ones of local/seed.sql, until the
// browser sends one of its own.
func (s *Service) seal(ctx context.Context, attempt string, p person) (Completion, error) {
	c := Completion{AttemptID: attempt, UserID: store.NewID(), AddressHash: p.addressHash, UserAgent: p.UserAgent}
	var failures []error
	seal := func(at pii.Place, value string) []byte {
		sealed, err := s.vault.Seal(ctx, at, value)
		failures = append(failures, err)
		return sealed
	}
	c.EmailSealed = seal(emailPlace(c.UserID), p.Email)
	c.PhoneSealed = seal(pii.Place{Table: "users", Column: "phone_enc", Row: c.UserID}, p.Phone)
	c.BirthDateSealed = seal(pii.Place{Table: "users", Column: "birth_date_enc", Row: c.UserID}, p.BirthDate)
	for _, accepted := range p.Accepted {
		id := store.NewID()
		at := pii.Place{Table: "legal_document_acceptances", Column: "ip_address_enc", Row: id}
		c.Accepted = append(c.Accepted, SealedAcceptance{accepted, id, seal(at, pii.IPText(p.Address))})
	}
	var err error
	c.DeviceFingerprint, err = s.vault.DeviceHash(ctx, platform, c.UserID)
	return c, errors.Join(append(failures, err)...)
}

func emailPlace(userID string) pii.Place {
	return pii.Place{Table: "users", Column: "email_enc", Row: userID}
}

// Confirm spends a code. Every no is the same one: that of a wrong password.
// So is a failure while the code is checked: that only happens with an email that had no owner.
func (s *Service) Confirm(ctx context.Context, trace, challengeID, code string) error {
	use, err := s.store.UseCode(ctx, challengeID)
	if err != nil {
		return err
	}
	switch use.State {
	case OK:
	case Verified:
		return nil
	default:
		return refused(use.State)
	}
	if err := s.checkCode(ctx, trace, use, code); err != nil {
		if !store.HasCode(err, auth.CodeInvalidCredentials) {
			s.logger.Error("a code could not be checked", "trace_id", trace, "attempt_id", challengeID, "cause", err.Error())
		}
		return &store.Error{Code: auth.CodeInvalidCredentials, Cause: err}
	}
	state, err := insist(func() (State, error) { return s.store.Confirm(ctx, trace, challengeID) })
	if err != nil {
		return err
	}
	if state != Verified {
		return refused(state)
	}
	return nil
}

func (s *Service) checkCode(ctx context.Context, trace string, use CodeUse, code string) error {
	ctx, cancel := context.WithTimeout(ctx, checkLimit)
	defer cancel()
	email, err := s.vault.Open(ctx, emailPlace(use.UserID), use.EmailSealed)
	if err != nil {
		return err
	}
	err = s.identities.Confirm(ctx, trace, email, code)
	if !store.HasCode(err, auth.CodeInvalidCredentials) {
		return err
	}
	// The code may be spent already, by who wrote it while the database failed.
	confirmed, unanswered := s.identities.IsConfirmed(ctx, use.Subject)
	if unanswered != nil || confirmed {
		return unanswered
	}
	return err
}

func refused(state State) error {
	return &store.Error{Code: auth.CodeInvalidCredentials, Cause: unexpected(state)}
}

// Resend sends another code. It does not tell whether there was somebody to send it to.
func (s *Service) Resend(ctx context.Context, trace, challengeID string) error {
	use, err := s.store.Resend(ctx, challengeID)
	if store.IsLost(err) {
		s.logger.Error("the database did not say whether a code can be sent", "trace_id", trace, "attempt_id", challengeID, "cause", err.Error())
		return nil
	}
	if err != nil {
		return err
	}
	switch use.State {
	case OK:
		s.after(ctx, trace, func(ctx context.Context) {
			email, err := s.vault.Open(ctx, emailPlace(use.UserID), use.EmailSealed)
			if err == nil {
				err = s.identities.SendCode(ctx, email)
			}
			if err != nil {
				s.logger.Error("code not sent", "trace_id", trace, "attempt_id", challengeID, "cause", err.Error())
			}
		})
	case None, NotFound:
	case RateLimited:
		return &TooSoon{use.RetryAfter}
	default:
		return unexpected(use.State)
	}
	return nil
}
