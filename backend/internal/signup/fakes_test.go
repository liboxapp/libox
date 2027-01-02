package signup

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"maps"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	testTrace     = "e1000000-0000-4000-8000-000000000001"
	testChallenge = "c1000000-0000-4000-8000-000000000001"
	testUser      = "d1000000-0000-4000-8000-000000000001"
	testSubject   = "d2000000-0000-4000-8000-000000000001"
	termsVersion  = "b1000000-0000-4000-8000-000000000001"
	policyVersion = "b1000000-0000-4000-8000-000000000002"
)

var (
	errLost    = errors.New("the connection was lost")
	errRefused = &store.Error{Code: "ERR_SOMETHING_ELSE"}
)

// world is the database and the provider, with no rules of their own: each test says what they answer.
type world struct {
	calls []string

	requirements Requirements
	started      Started
	start        Start
	created      State
	completed    []State // one for each time that it is asked
	completion   Completion
	underage     Underage
	compensated  State
	code         CodeUse
	confirmed    State
	resent       CodeUse

	identity    Identity
	isConfirmed bool
	email, sent string
	// fails is the error of a call, by its name.
	fails map[string]error
	// before is what happens when a call begins, by its name.
	before map[string]func(context.Context)
}

func (w *world) call(ctx context.Context, name string, details ...string) error {
	w.calls = append(w.calls, strings.Join(append([]string{name}, details...), " "))
	if before := w.before[name]; before != nil {
		before(ctx)
	}
	return w.fails[name]
}

func (w *world) Requirements(ctx context.Context) (Requirements, error) {
	return w.requirements, w.call(ctx, "requirements")
}

func (w *world) Start(ctx context.Context, trace string, start Start) (Started, error) {
	w.start = start
	return w.started, w.call(ctx, "start")
}

func (w *world) ProviderCreated(ctx context.Context, attempt string) (State, error) {
	return w.created, w.call(ctx, "created", attempt)
}

func (w *world) Complete(ctx context.Context, trace string, completion Completion) (State, error) {
	w.completion = completion
	state := w.completed[0]
	w.completed = append(w.completed[1:], state)
	err := w.call(ctx, "complete", completion.AttemptID)
	if state == "" {
		return "", errLost
	}
	return state, err
}

func (w *world) Compensate(ctx context.Context, attempt string) (State, error) {
	return w.compensated, w.call(ctx, "compensate", attempt)
}

func (w *world) UseCode(ctx context.Context, challenge string) (CodeUse, error) {
	return w.code, w.call(ctx, "use code", challenge)
}

func (w *world) Confirm(ctx context.Context, trace, challenge string) (State, error) {
	return w.confirmed, w.call(ctx, "confirm", challenge)
}

func (w *world) Resend(ctx context.Context, challenge string) (CodeUse, error) {
	return w.resent, w.call(ctx, "resend", challenge)
}

func (w *world) RecordUnderage(ctx context.Context, trace string, underage Underage) error {
	w.underage = underage
	return w.call(ctx, "underage")
}

// provider is the side of the world that keeps the identities.
type provider struct{ *world }

func (p provider) Create(ctx context.Context, subject, email, password string) error {
	p.identity = Identity{subject, email, password}
	return p.call(ctx, "create identity")
}

func (p provider) Delete(ctx context.Context, subject string) error {
	if subject == p.start.Subject {
		subject = "its own"
	}
	return p.call(ctx, "delete identity", subject)
}

func (p provider) SendCode(ctx context.Context, email string) error {
	p.sent = email
	return p.call(ctx, "send code")
}

func (p provider) Confirm(ctx context.Context, trace, email, code string) error {
	p.email = email
	return p.call(ctx, "check code", code)
}

func (p provider) IsConfirmed(ctx context.Context, subject string) (bool, error) {
	return p.isConfirmed, p.call(ctx, "is confirmed", subject)
}

// Identity is what the provider was asked to create.
type Identity struct{ Subject, Email, Password string }

func key(n byte) []byte { return bytes.Repeat([]byte{n}, 32) }

// keyService is one with the failures of the world: "seal", or "hash" and a purpose.
type keyService struct {
	*pii.TestKeys
	*world
}

func (k keyService) Current(ctx context.Context) (string, []byte, error) {
	if err := k.fails["seal"]; err != nil {
		return "", nil, err
	}
	return k.TestKeys.Current(ctx)
}

func (k keyService) MAC(ctx context.Context, purpose, message string) ([]byte, error) {
	if err := k.fails["hash "+purpose]; err != nil {
		return nil, err
	}
	return k.TestKeys.MAC(ctx, purpose, message)
}

func newVault(t *testing.T) *pii.Vault { return vaultOf(t, &world{}) }

func vaultOf(t *testing.T, w *world) *pii.Vault {
	t.Helper()
	keys, err := pii.NewTestKeys("test-1", key(1), map[string][]byte{pii.Email: key(2), pii.Phone: key(3), pii.IP: key(4), pii.Device: key(5)})
	if err != nil {
		t.Fatal(err)
	}
	return pii.New(keyService{keys, w})
}

// at is noon of the first of January of 2027 in Lima.
var at = time.Date(2027, time.January, 1, 17, 0, 0, 0, time.UTC)

// newService gives a service over a world where everything goes well. Whatever a test does, its log
// must not say who the visitor is.
func newService(t *testing.T) (*Service, *world) {
	t.Helper()
	w := &world{
		requirements: Requirements{MinAge: 18, TimeZone: "America/Lima", Documents: []Document{
			{Code: "TERMS_OF_USE", Title: "Términos de uso", Version: 1, VersionID: termsVersion},
			{Code: "PRIVACY_POLICY", Title: "Política de privacidad", Version: 3, VersionID: policyVersion},
		}},
		started:     Started{State: Create, ChallengeID: testChallenge},
		created:     OK,
		completed:   []State{Completed},
		compensated: Compensated,
		confirmed:   Verified,
		fails:       map[string]error{},
		before:      map[string]func(context.Context){},
	}
	vault := vaultOf(t, w)
	sealed, err := vault.Seal(t.Context(), pii.Place{Table: "users", Column: "email_enc", Row: testUser}, "ana@libox.test")
	if err != nil {
		t.Fatal(err)
	}
	w.code = CodeUse{State: OK, UserID: testUser, EmailSealed: sealed, Subject: testSubject}
	w.resent = w.code

	var log bytes.Buffer
	s := New(Options{Store: w, Identities: provider{w}, Vault: vault, TestEmailsOnly: true,
		Now: func() time.Time { return at }, Logger: slog.New(slog.NewTextHandler(&log, nil))})
	t.Cleanup(func() {
		s.Wait()
		for _, personal := range []string{"ana@", "987654321", "1990", "a good password", "123456", "192.0.2.7"} {
			if strings.Contains(strings.ToLower(log.String()), personal) {
				t.Errorf("the log says %q:\n%s", personal, log.String())
			}
		}
		t.Log(log.String())
	})
	return s, w
}

func anInput() Input {
	return Input{
		Email: " Ana@Libox.test ", Password: "a good password", Phone: "+51987654321", BirthDate: "1990-02-28",
		Accepted:  []Acceptance{{termsVersion, strings.Repeat("1", 64)}, {policyVersion, strings.Repeat("2", 64)}},
		Address:   netip.MustParseAddr("192.0.2.7"),
		UserAgent: "a browser",
	}
}

func wantCalls(t *testing.T, w *world, want ...string) {
	t.Helper()
	if !slices.Equal(w.calls, want) {
		t.Errorf("calls:\n  %s\nwant:\n  %s", strings.Join(w.calls, "\n  "), strings.Join(want, "\n  "))
	}
}

// losing loses the answer to the first calls with that name.
func losing(call string, times int) func(*world) {
	return func(w *world) {
		w.fails[call] = errLost
		w.before[call] = func(context.Context) {
			if times--; times < 0 {
				delete(w.fails, call)
			}
		}
	}
}

// failing gives a copy of the failures with another one.
func failing(call string, err error) func(*world) {
	return func(w *world) {
		w.fails = maps.Clone(w.fails)
		w.fails[call] = err
	}
}
