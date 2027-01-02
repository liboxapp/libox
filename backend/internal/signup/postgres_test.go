package signup

import (
	"bytes"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/dbtest"
	"github.com/liboxapp/libox/backend/internal/localauth"
	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	testIssuer     = "https://auth.libox.test"
	testCode       = "123456"
	testServiceKey = "the-key-of-the-service"
)

// office is the whole sign-up: the real database, the stand-in for the provider and who signs people in.
type office struct {
	*Service
	t          *testing.T
	pool       *pgxpool.Pool
	table      *Postgres
	vault      *pii.Vault
	identities *auth.Identities
	access     *auth.Service
}

func openOffice(t *testing.T) *office {
	t.Helper()
	pool := dbtest.Open(t)
	handler, err := localauth.New(localauth.Options{
		Password: "libox-de-ensayo", Code: testCode, Issuer: testIssuer, Now: time.Now, ServiceKey: testServiceKey,
	})
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)

	var log bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&log, nil))
	url := server.URL + "/auth/v1"
	o := &office{t: t, pool: pool, table: NewPostgres(pool, testIssuer, logger), vault: newVault(t),
		identities: auth.NewIdentities(url, testServiceKey, http.DefaultClient, logger),
		access:     auth.New(url, testIssuer, http.DefaultClient, auth.NewPostgres(pool, testIssuer, logger), logger)}
	o.Service = New(Options{Store: o.table, Identities: o.identities, Vault: o.vault, Logger: logger, Now: time.Now})
	t.Cleanup(func() {
		o.Wait()
		if t.Failed() {
			t.Logf("the log:\n%s", log.String())
		}
	})
	return o
}

// visitor has an email and a phone that nobody else has, and accepts what there is to accept.
func (o *office) visitor() Input {
	o.t.Helper()
	needed, err := o.Requirements(o.t.Context())
	if err != nil {
		o.t.Fatal(err)
	}
	number, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
	if err != nil {
		o.t.Fatal(err)
	}
	in := anInput()
	in.Email, in.Phone, in.Accepted = store.NewID()+"@libox.test", fmt.Sprintf("+519%08d", number), nil
	for _, document := range needed.Documents {
		in.Accepted = append(in.Accepted, Acceptance{document.VersionID, document.BodyHash})
	}
	return in
}

// register signs up and waits for what comes after the answer.
func (o *office) register(in Input) string {
	o.t.Helper()
	challenge, err := o.Register(o.t.Context(), testTrace, in)
	if err != nil {
		o.t.Fatalf("Register: %v", err)
	}
	o.Wait()
	return challenge
}

func (o *office) confirm(challenge, code string) error {
	return o.Confirm(o.t.Context(), testTrace, challenge, code)
}

// signIn tells only if they enter.
func (o *office) signIn(in Input) error {
	_, err := o.access.SignIn(o.t.Context(), testTrace, in.Email, in.Password)
	return err
}

func (o *office) hashes(in Input) (email, phone string) {
	o.t.Helper()
	email, emailErr := o.vault.EmailHash(o.t.Context(), in.Email)
	phone, phoneErr := o.vault.PhoneHash(o.t.Context(), in.Phone)
	if err := errors.Join(emailErr, phoneErr); err != nil {
		o.t.Fatal(err)
	}
	return email, phone
}

func (o *office) aMinuteLater(in Input) {
	o.t.Helper()
	email, phone := o.hashes(in)
	dbtest.AMinuteLater(o.t, email, phone)
}

// accounts counts the ones of an email, closed or not.
func (o *office) accounts(in Input) int {
	o.t.Helper()
	email, _ := o.hashes(in)
	return dbtest.Count(o.t, "SELECT count(*) FROM users WHERE email_hash = $1", email)
}

func (o *office) wantRefused(what string, err error) {
	o.t.Helper()
	if !store.HasCode(err, auth.CodeInvalidCredentials) {
		o.t.Errorf("%s: %v, want %s", what, err, auth.CodeInvalidCredentials)
	}
}

func TestTheMarketTellsWhatItAsksFor(t *testing.T) {
	needed, err := openOffice(t).Requirements(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if needed.MinAge != 18 || needed.TimeZone != "America/Lima" || len(needed.Documents) != 2 {
		t.Fatalf("it asks for %+v", needed)
	}
	for i, code := range []string{"PRIVACY_POLICY", "TERMS_OF_USE"} {
		d := needed.Documents[i]
		if d.Code != code || d.Title == "" || d.Version != 1 || d.BodyHash != dbtest.SHA256(d.VersionID) {
			t.Errorf("unexpected document: %+v", d)
		}
	}
}

func TestANewAccountEntersWhenItsEmailIsConfirmed(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	challenge := o.register(in)
	if err := o.signIn(in); err == nil {
		t.Error("it enters before it confirms its email")
	}
	o.wantRefused("a wrong code", o.confirm(challenge, "654321"))
	if err := o.confirm(challenge, testCode); err != nil {
		t.Fatalf("the right code: %v", err)
	}
	if err := o.confirm(challenge, testCode); err != nil {
		t.Errorf("the right code again: %v", err)
	}
	if err := o.signIn(in); err != nil {
		t.Errorf("it does not enter: %v", err)
	}
}

func TestANewAccountIsStoredWithItsDeviceAndWhatItAccepted(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	o.register(in)

	email, phone := o.hashes(in)
	var id, phoneHash, status, level string
	var emailSealed, phoneSealed, birthSealed []byte
	dbtest.AsOwner(t, `SELECT id::text, phone_hash, status::text, verification_level, email_enc, phone_enc, birth_date_enc
	    FROM users WHERE email_hash = $1 AND email_verified_at IS NULL AND pii_hmac_version = 1`, []any{email},
		&id, &phoneHash, &status, &level, &emailSealed, &phoneSealed, &birthSealed)
	if phoneHash != phone || status != "ACTIVE" || level != "L0" {
		t.Errorf("unexpected account: %s, %s, %s", phoneHash, status, level)
	}
	for column, value := range map[string]struct {
		sealed []byte
		want   string
	}{"email_enc": {emailSealed, in.Email}, "phone_enc": {phoneSealed, in.Phone}, "birth_date_enc": {birthSealed, in.BirthDate}} {
		if got, err := o.vault.Open(t.Context(), pii.Place{Table: "users", Column: column, Row: id}, value.sealed); err != nil || got != value.want {
			t.Errorf("%s: %q, %v", column, got, err)
		}
	}

	// The organizer and the raffle use cases rely on a device with the id of its person.
	if got := dbtest.Count(t, `SELECT count(*) FROM devices d JOIN user_devices u ON u.device_id = d.id
	    WHERE d.id = $1 AND u.user_id = $1 AND d.fingerprint_basis = 'INSTALL_ID' AND d.platform = 'WEB' AND d.user_agent = $2`, id, in.UserAgent); got != 1 {
		t.Errorf("%d devices of its own, want 1", got)
	}

	address, err := o.vault.IPHash(t.Context(), in.Address)
	if err != nil {
		t.Fatal(err)
	}
	for _, accepted := range in.Accepted {
		var acceptance string
		var sealed []byte
		dbtest.AsOwner(t, `SELECT id::text, ip_address_enc FROM legal_document_acceptances
		    WHERE user_id = $1 AND document_version_id = $2 AND evidence_hash = $3 AND ip_address_hash = $4`,
			[]any{id, accepted.VersionID, accepted.EvidenceHash, address}, &acceptance, &sealed)
		at := pii.Place{Table: "legal_document_acceptances", Column: "ip_address_enc", Row: acceptance}
		if got, err := o.vault.Open(t.Context(), at, sealed); err != nil || got != in.Address.String() {
			t.Errorf("the address of an acceptance: %q, %v", got, err)
		}
	}
}

// Somebody signs up with Ana's email and a password of their own, and then she does.
func TestTheLastSignUpWinsTheEmail(t *testing.T) {
	o := openOffice(t)
	stranger := o.visitor()
	theirs := o.register(stranger)
	ana := o.visitor()
	ana.Email, ana.Password = stranger.Email, "the password of Ana"
	o.aMinuteLater(stranger)
	hers := o.register(ana)

	o.wantRefused("the code of the first one", o.confirm(theirs, testCode))
	if err := o.confirm(hers, testCode); err != nil {
		t.Fatalf("the code of Ana: %v", err)
	}
	if err := o.signIn(ana); err != nil {
		t.Errorf("Ana does not enter: %v", err)
	}
	o.wantRefused("the password of the first one", o.signIn(stranger))

	email, _ := o.hashes(ana)
	if got := dbtest.Count(t, "SELECT count(*) FROM users WHERE email_hash = $1 AND status = 'CLOSED'", email); got != 1 || o.accounts(ana) != 2 {
		t.Errorf("%d accounts closed of %d, want 1 of 2", got, o.accounts(ana))
	}
}

// Whoever got the email wrong signs up again with the right one and the same phone: the page says so.
func TestAWrongEmailIsPutRightBySigningUpAgain(t *testing.T) {
	o := openOffice(t)
	wrong := o.visitor()
	before := o.register(wrong)
	o.aMinuteLater(wrong)
	right := o.visitor()
	right.Phone = wrong.Phone

	if err := o.confirm(o.register(right), testCode); err != nil {
		t.Fatalf("the code of the right email: %v", err)
	}
	if err := o.signIn(right); err != nil {
		t.Errorf("the right email does not enter: %v", err)
	}
	o.wantRefused("the code of the wrong email", o.confirm(before, testCode))
}

// A confirmed email is of its owner for good, and who tries it is told nothing.
func TestAnEmailWithAnOwnerIsNotTaken(t *testing.T) {
	o := openOffice(t)
	owner := o.visitor()
	if err := o.confirm(o.register(owner), testCode); err != nil {
		t.Fatal(err)
	}
	o.aMinuteLater(owner)
	other := o.visitor()
	other.Email, other.Password = owner.Email, "the password of another"

	challenge := o.register(other)
	if !store.IsUUID(challenge) {
		t.Errorf("the answer is %q", challenge)
	}
	o.wantRefused("the code", o.confirm(challenge, testCode))
	o.aMinuteLater(owner)
	if err := o.Resend(t.Context(), testTrace, challenge); err != nil {
		t.Errorf("another code: %v", err)
	}
	if got := o.accounts(owner); got != 1 {
		t.Errorf("%d accounts, want 1", got)
	}
	if err := o.signIn(owner); err != nil {
		t.Errorf("the owner does not enter: %v", err)
	}
	o.wantRefused("the other password", o.signIn(other))
}

// Nor is a phone, and whoever writes it is not told that either.
func TestAPhoneWithAnOwnerIsNotTaken(t *testing.T) {
	o := openOffice(t)
	owner := o.visitor()
	if err := o.confirm(o.register(owner), testCode); err != nil {
		t.Fatal(err)
	}
	o.aMinuteLater(owner)
	other := o.visitor()
	other.Phone = owner.Phone

	o.wantRefused("the code", o.confirm(o.register(other), testCode))
	if got := o.accounts(other); got != 0 {
		t.Errorf("%d accounts, want none", got)
	}
	if err := o.signIn(owner); err != nil {
		t.Errorf("the owner does not enter: %v", err)
	}
}

// Two people with one email at the same moment: one of them waits, and the other one gets in.
func TestOfTwoSignUpsAtOnceOneGoesOn(t *testing.T) {
	o := openOffice(t)
	both := []Input{o.visitor(), o.visitor()}
	both[1].Email = both[0].Email
	challenges, errs := make([]string, 2), make([]error, 2)
	var asking sync.WaitGroup
	for i, in := range both {
		asking.Go(func() { challenges[i], errs[i] = o.Register(t.Context(), store.NewID(), in) })
	}
	asking.Wait()
	o.Wait()

	first, second := 0, 1
	if errs[0] != nil {
		first, second = 1, 0
	}
	var soon *TooSoon
	if errs[first] != nil || !errors.As(errs[second], &soon) {
		t.Fatalf("the answers are %v", errs)
	}
	if err := o.confirm(challenges[first], testCode); err != nil {
		t.Errorf("the code: %v", err)
	}
	if err := o.signIn(both[first]); err != nil || o.accounts(both[0]) != 1 {
		t.Errorf("with %d accounts, it enters: %v", o.accounts(both[0]), err)
	}
}

func TestWhoAsksTooSoonIsToldHowLongIsLeft(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	challenge := o.register(in)
	_, again := o.Register(t.Context(), testTrace, in)
	for what, err := range map[string]error{"another sign-up": again, "another code": o.Resend(t.Context(), testTrace, challenge)} {
		var soon *TooSoon
		if !errors.As(err, &soon) || soon.After < time.Second || soon.After > time.Minute {
			t.Errorf("%s: %v", what, err)
		}
	}
	o.aMinuteLater(in)
	if err := o.Resend(t.Context(), testTrace, challenge); err != nil {
		t.Errorf("a minute later: %v", err)
	}
	o.Wait()
	if err := o.confirm(challenge, testCode); err != nil {
		t.Errorf("the second code: %v", err)
	}
}

func TestACodeIsTriedFiveTimes(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	challenge := o.register(in)
	for range 5 {
		o.wantRefused("a wrong code", o.confirm(challenge, "654321"))
	}
	o.wantRefused("the right one, too late", o.confirm(challenge, testCode))
	o.aMinuteLater(in)
	if err := o.Resend(t.Context(), testTrace, challenge); err != nil {
		t.Fatal(err)
	}
	o.Wait()
	if err := o.confirm(challenge, testCode); err != nil {
		t.Errorf("the right one, after asking for another: %v", err)
	}
}

func TestOfAMinorOnlyTheAgeStays(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	birth := time.Now().AddDate(-17, 0, 2)
	in.BirthDate = birth.Format(time.DateOnly)
	if _, err := o.Register(t.Context(), testTrace, in); !store.HasCode(err, CodeUnderage) {
		t.Fatalf("Register: %v", err)
	}
	email, phone := o.hashes(in)
	var age int
	var whole string
	dbtest.AsOwner(t, `SELECT (context->>'age_years')::integer, r::text FROM risk_events r
	    WHERE context->>'email_hash' = $1 AND context->>'phone_hash' = $2 AND trace_id = $3`, []any{email, phone, testTrace}, &age, &whole)
	if age != 16 || strings.Contains(whole, in.BirthDate) {
		t.Errorf("it is %d years old, and it says %s", age, whole)
	}
	if got := o.accounts(in); got != 0 {
		t.Errorf("%d accounts, want none", got)
	}
}

func TestABrowserThatDoesNotSayWhatItIsSignsUp(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	in.UserAgent = ""
	if err := o.confirm(o.register(in), testCode); err != nil {
		t.Error(err)
	}
}

func TestWhoAcceptsAnotherVersionIsTold(t *testing.T) {
	o := openOffice(t)
	missing, old, forged := o.visitor(), o.visitor(), o.visitor()
	missing.Accepted = missing.Accepted[:1]
	old.Accepted[0].VersionID = "a3000000-0000-4000-8000-000000000002" // in force, and not one of these
	forged.Accepted[0].EvidenceHash = strings.Repeat("0", 64)
	for code, in := range map[string]Input{
		"ERR_LEGAL_ACCEPTANCE_REQUIRED": missing, "ERR_LEGAL_NOT_EFFECTIVE": old, "ERR_LEGAL_EVIDENCE_MISMATCH": forged,
	} {
		if _, err := o.Register(t.Context(), testTrace, in); !store.HasCode(err, code) {
			t.Errorf("%v, want %s", err, code)
		}
	}
}

// An answer that is lost is asked for again, and nothing is undone without a state.
func TestTheStepsCanBeAskedAgain(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	p, err := o.check(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	started, err := o.table.Start(t.Context(), testTrace, Start{EmailHash: p.emailHash, PhoneHash: p.phoneHash, AddressHash: p.addressHash,
		Subject: store.NewID(), Accepted: p.Accepted})
	if err != nil || started.State != Create || len(started.Stale) != 0 || started.RetryAfter != 0 {
		t.Fatalf("Start: %+v, %v", started, err)
	}
	completion, err := o.seal(t.Context(), started.ChallengeID, p)
	if err != nil {
		t.Fatal(err)
	}
	attempt := started.ChallengeID
	for _, step := range []struct {
		name string
		ask  func() (State, error)
		want State
	}{
		{"a code of an account that is not there", func() (State, error) {
			use, err := o.table.UseCode(t.Context(), attempt)
			return use.State, err
		}, "PENDING"},
		{"note the identity", func() (State, error) { return o.table.ProviderCreated(t.Context(), attempt) }, OK},
		{"complete", func() (State, error) { return o.table.Complete(t.Context(), testTrace, completion) }, Completed},
		{"undo what is complete", func() (State, error) { return o.table.Compensate(t.Context(), attempt) }, Completed},
		{"confirm", func() (State, error) { return o.table.Confirm(t.Context(), testTrace, attempt) }, Verified},
	} {
		for range 2 {
			if got, err := step.ask(); err != nil || got != step.want {
				t.Errorf("%s: %q, %v, want %q", step.name, got, err, step.want)
			}
		}
	}
	another := completion
	another.UserID = store.NewID()
	if _, err := o.table.Complete(t.Context(), testTrace, another); !store.HasCode(err, codeOtherAccount) {
		t.Errorf("complete with another account: %v, want %s", err, codeOtherAccount)
	}
}

func TestASignUpCutHalfwayGivesItsIdentityToTheNextOne(t *testing.T) {
	o := openOffice(t)
	in := o.visitor()
	p, err := o.check(t.Context(), in)
	if err != nil {
		t.Fatal(err)
	}
	dead := store.NewID()
	start := Start{EmailHash: p.emailHash, PhoneHash: p.phoneHash, AddressHash: p.addressHash, Subject: dead, Accepted: p.Accepted}
	if _, err := o.table.Start(t.Context(), testTrace, start); err != nil {
		t.Fatal(err)
	}
	if err := o.identities.Create(t.Context(), dead, in.Email, "a password that nobody knows"); err != nil {
		t.Fatal(err)
	}
	o.aMinuteLater(in)
	start.Subject = store.NewID()
	started, err := o.table.Start(t.Context(), testTrace, start)
	if err != nil || started.State != Replace || !slices.Equal(started.Stale, []string{dead}) {
		t.Errorf("Start: %+v, %v", started, err)
	}
	o.aMinuteLater(in)
	if err := o.confirm(o.register(in), testCode); err != nil {
		t.Errorf("the next one: %v", err)
	}
}

func TestAnUnknownSignUpIsNobodys(t *testing.T) {
	table := openOffice(t).table
	nobody := store.NewID()
	use, useErr := table.UseCode(t.Context(), nobody)
	resent, resentErr := table.Resend(t.Context(), nobody)
	created, createdErr := table.ProviderCreated(t.Context(), nobody)
	undone, undoneErr := table.Compensate(t.Context(), nobody)
	confirmed, confirmedErr := table.Confirm(t.Context(), testTrace, nobody)
	if err := errors.Join(useErr, resentErr, createdErr, undoneErr, confirmedErr); err != nil {
		t.Fatal(err)
	}
	if got := []State{use.State, resent.State, created, undone, confirmed}; slices.ContainsFunc(got, func(s State) bool { return s != NotFound }) {
		t.Errorf("the states are %v, want all %s", got, NotFound)
	}
}
