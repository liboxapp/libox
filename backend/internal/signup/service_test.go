package signup

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/store"
)

func TestANewAccountGoesThroughItsStepsInOrder(t *testing.T) {
	s, w := newService(t)
	challenge, err := s.Register(t.Context(), testTrace, anInput())
	s.Wait()
	if err != nil || challenge != testChallenge {
		t.Fatalf("Register = %q, %v", challenge, err)
	}
	wantCalls(t, w, "requirements", "start", "create identity", "created "+testChallenge, "complete "+testChallenge, "send code")
	if want := (Identity{w.start.Subject, "ana@libox.test", "a good password"}); w.identity != want || !store.IsUUID(want.Subject) {
		t.Errorf("identity = %+v, want %+v", w.identity, want)
	}
	if w.sent != "ana@libox.test" {
		t.Errorf("the code went to %q", w.sent)
	}
}

func TestTheDatabaseGetsHashesAndSealedValues(t *testing.T) {
	s, w := newService(t)
	if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
		t.Fatal(err)
	}
	s.Wait()
	vault, done := newVault(t), w.completion
	email, _ := vault.EmailHash(t.Context(), "ana@libox.test")
	phone, _ := vault.PhoneHash(t.Context(), "+51987654321")
	address, _ := vault.IPHash(t.Context(), anInput().Address)
	device, _ := vault.DeviceHash(t.Context(), "WEB", done.UserID)
	if w.start.EmailHash != email || w.start.PhoneHash != phone || w.start.AddressHash != address || done.AddressHash != address {
		t.Errorf("hashes of Start = %+v, of Complete = %s", w.start, done.AddressHash)
	}
	if done.DeviceFingerprint != device || done.UserAgent != "a browser" {
		t.Errorf("device = %s, %q", done.DeviceFingerprint, done.UserAgent)
	}
	if !store.IsUUID(done.UserID) || done.UserID == w.start.Subject {
		t.Errorf("user = %q, identity = %q", done.UserID, w.start.Subject)
	}
	opens := func(table, column, row string, sealed []byte, want string) {
		t.Helper()
		if got, err := vault.Open(t.Context(), pii.Place{Table: table, Column: column, Row: row}, sealed); err != nil || got != want {
			t.Errorf("%s.%s = %q, %v", table, column, got, err)
		}
	}
	opens("users", "email_enc", done.UserID, done.EmailSealed, "ana@libox.test")
	opens("users", "phone_enc", done.UserID, done.PhoneSealed, "+51987654321")
	opens("users", "birth_date_enc", done.UserID, done.BirthDateSealed, "1990-02-28")
	if len(done.Accepted) != 2 || len(w.start.Accepted) != 2 || done.Accepted[0].ID == done.Accepted[1].ID {
		t.Fatalf("accepted = %+v", done.Accepted)
	}
	for i, accepted := range done.Accepted {
		opens("legal_document_acceptances", "ip_address_enc", accepted.ID, accepted.AddressSealed, "192.0.2.7")
		if accepted.Acceptance != anInput().Accepted[i] || w.start.Accepted[i] != anInput().Accepted[i] || !store.IsUUID(accepted.ID) {
			t.Errorf("acceptance %d = %+v", i, accepted)
		}
	}
}

func TestTheAnswerDoesNotWaitForTheProvider(t *testing.T) {
	s, w := newService(t)
	ctx, leave := context.WithCancel(t.Context())
	answered := make(chan struct{})
	w.before["create identity"] = func(ctx context.Context) {
		<-answered
		if ctx.Err() != nil {
			t.Error("the sign-up ends with the request")
		}
		if _, limited := ctx.Deadline(); !limited {
			t.Error("the sign-up can wait for ever")
		}
	}
	if _, err := s.Register(ctx, testTrace, anInput()); err != nil {
		t.Fatal(err)
	}
	leave()
	close(answered)
	s.Wait()
	wantCalls(t, w, "requirements", "start", "create identity", "created "+testChallenge, "complete "+testChallenge, "send code")
}

func TestAnEmailOrPhoneWithAnOwnerGetsTheSameAnswerAndNothingElse(t *testing.T) {
	s, w := newService(t)
	w.started = Started{State: None, ChallengeID: testChallenge}
	challenge, err := s.Register(t.Context(), testTrace, anInput())
	s.Wait()
	if err != nil || challenge != testChallenge {
		t.Errorf("Register = %q, %v", challenge, err)
	}
	wantCalls(t, w, "requirements", "start")
}

func TestTheLastSignUpDeletesTheIdentitiesOfTheOnesItReplaces(t *testing.T) {
	s, w := newService(t)
	w.started = Started{State: Replace, ChallengeID: testChallenge, Stale: []string{"old-1", "old-2"}}
	if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
		t.Fatal(err)
	}
	s.Wait()
	wantCalls(t, w, "requirements", "start", "delete identity old-1", "delete identity old-2", "create identity",
		"created "+testChallenge, "complete "+testChallenge, "send code")
}

func TestAReplacedIdentityThatStaysKeepsTheNewOneFromBeingCreated(t *testing.T) {
	s, w := newService(t)
	w.started = Started{State: Replace, ChallengeID: testChallenge, Stale: []string{"old-1", "old-2"}}
	w.fails["delete identity"] = errLost
	if challenge, err := s.Register(t.Context(), testTrace, anInput()); err != nil || challenge != testChallenge {
		t.Errorf("Register = %q, %v", challenge, err)
	}
	s.Wait()
	// Nothing was created for this attempt. The ones that it replaces are not its own to compensate: the
	// next sign-up with that email gets their identities to delete again.
	wantCalls(t, w, "requirements", "start", "delete identity old-1", "compensate "+testChallenge)
}

// The database leaves a minute between two sign-ups with the same email or phone, so the one that is
// replaced is over before the new one creates an identity with its email.
func TestASignUpIsOverBeforeAnotherOneCanReplaceIt(t *testing.T) {
	if all := finishLimit + undoLimit; all >= time.Minute {
		t.Errorf("a sign-up can last %s after its answer", all)
	}
}

func TestASignUpThatFailsHalfwayLeavesNoIdentity(t *testing.T) {
	undo := []string{"delete identity its own", "compensate " + testChallenge}
	create, created, complete := "create identity", "created "+testChallenge, "complete "+testChallenge
	for name, test := range map[string]struct {
		given func(*world)
		want  []string
	}{
		"the provider has that email":      {failing("create identity", auth.ErrEmailTaken), append([]string{create}, undo...)},
		"the provider does not answer":     {failing("create identity", errLost), append([]string{create}, undo...)},
		"the identity cannot be noted":     {failing("created", errRefused), append([]string{create, created}, undo...)},
		"another one replaced it early":    {func(w *world) { w.created = Stale }, append([]string{create, created}, undo...)},
		"another one replaced it late":     {func(w *world) { w.completed = []State{Stale} }, append([]string{create, created, complete}, undo...)},
		"the email got an owner meanwhile": {func(w *world) { w.completed = []State{Taken} }, append([]string{create, created, complete}, undo...)},
		"the database refuses the account": {failing("complete", errRefused), append([]string{create, created, complete}, undo...)},
		// A rejection without a code of its own is an answer as well.
		"the account breaks a constraint": {failing("complete", &pgconn.PgError{Code: "23514"}), append([]string{create, created, complete}, undo...)},
		"the database says something new": {func(w *world) { w.completed = []State{"NEW"} }, append([]string{create, created, complete}, undo...)},
		"the account cannot be sealed":    {failing("seal", errLost), undo[1:]},
		"the device has no hash":          {failing("hash device", errLost), undo[1:]},
		// The next sign-up with that email finds it in its list, and deletes it.
		"the identity cannot be deleted": {func(w *world) {
			w.fails["create identity"], w.fails["delete identity"] = errLost, errLost
		}, append([]string{create}, undo...)},
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			test.given(w)
			if challenge, err := s.Register(t.Context(), testTrace, anInput()); err != nil || challenge != testChallenge {
				t.Errorf("Register = %q, %v: it tells that the sign-up failed", challenge, err)
			}
			s.Wait()
			wantCalls(t, w, append([]string{"requirements", "start"}, test.want...)...)
		})
	}
}

// Nobody else would know that something was left behind.
func TestASignUpThatCannotBeUndoneIsReported(t *testing.T) {
	for _, step := range []string{"delete identity", "compensate"} {
		t.Run(step, func(t *testing.T) {
			s, w := newService(t)
			log := logOf(s)
			w.fails["created"], w.fails[step] = errRefused, errors.New("it failed to "+step)
			if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
				t.Fatal(err)
			}
			s.Wait()
			if !reports(log, "it failed to "+step) {
				t.Errorf("the log: %s", log)
			}
		})
	}
}

// The identity of an attempt that is completed is the one of an account.
func TestTheIdentityOfACompletedAttemptIsNeverDeleted(t *testing.T) {
	steps := []string{"requirements", "start", "create identity", "created " + testChallenge, "complete " + testChallenge}
	for name, test := range map[string]struct {
		given func(*world)
		want  []string
	}{
		"before it is noted":              {func(w *world) { w.created = Completed }, steps[:4]},
		"with the account of another one": {failing("complete", &store.Error{Code: "ERR_OPER_STATE"}), steps},
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			test.given(w)
			if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
				t.Fatal(err)
			}
			s.Wait()
			wantCalls(t, w, test.want...)
		})
	}
}

func TestACodeThatIsNotSentLeavesTheAccountToAskForAnother(t *testing.T) {
	s, w := newService(t)
	w.fails["send code"] = errLost
	if challenge, err := s.Register(t.Context(), testTrace, anInput()); err != nil || challenge != testChallenge {
		t.Errorf("Register = %q, %v", challenge, err)
	}
	s.Wait()
	wantCalls(t, w, "requirements", "start", "create identity", "created "+testChallenge, "complete "+testChallenge, "send code")
}

func TestNobodyIsRegisteredWithoutHashes(t *testing.T) {
	for _, purpose := range []string{pii.Email, pii.Phone, pii.IP} {
		s, w := newService(t)
		w.fails["hash "+purpose] = errLost
		if _, err := s.Register(t.Context(), testTrace, anInput()); !errors.Is(err, errLost) {
			t.Errorf("without the hash of the %s, Register = %v", purpose, err)
		}
		wantCalls(t, w)
	}
}

func TestASignUpIsUndoneWithTimeOfItsOwn(t *testing.T) {
	s, w := newService(t)
	s.limit = time.Millisecond
	w.before["create identity"] = func(ctx context.Context) { <-ctx.Done() }
	w.fails["create identity"] = errLost
	w.before["delete identity"] = func(ctx context.Context) {
		if ctx.Err() != nil {
			t.Error("there is no time left to delete the identity")
		}
	}
	if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
		t.Fatal(err)
	}
	s.Wait()
	wantCalls(t, w, "requirements", "start", "create identity", "delete identity its own", "compensate "+testChallenge)
}

func TestASignUpIsUndoneAgainWhenTheDatabaseCouldNot(t *testing.T) {
	s, w := newService(t)
	w.fails["create identity"] = errLost
	losing("compensate", 1)(w)
	if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
		t.Fatal(err)
	}
	s.Wait()
	undo := "compensate " + testChallenge
	wantCalls(t, w, "requirements", "start", "create identity", "delete identity its own", undo, undo)
}

func TestALostAnswerDoesNotDeleteTheIdentityOfAnAccount(t *testing.T) {
	complete := "complete " + testChallenge
	for name, test := range map[string]struct {
		answers []State
		want    []string
	}{
		"the second one arrives":  {[]State{"", Completed}, []string{complete, complete, "send code"}},
		"the second one is stale": {[]State{"", Stale}, []string{complete, complete, "delete identity its own", "compensate " + testChallenge}},
		// Nobody knows whether the account exists: the next sign-up with that email will find out.
		"none arrives": {[]State{"", ""}, []string{complete, complete}},
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			w.completed = test.answers
			if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
				t.Fatal(err)
			}
			s.Wait()
			wantCalls(t, w, append([]string{"requirements", "start", "create identity", "created " + testChallenge}, test.want...)...)
		})
	}
}

// The same call, asked again, is only refused if the first one did nothing. Any other failure of the second
// one says nothing of the first.
func TestOnlyARefusalOfTheRepetitionUndoesWhatMayBeDone(t *testing.T) {
	undo := []string{"delete identity its own", "compensate " + testChallenge}
	for _, step := range []string{"created", "complete"} {
		for name, test := range map[string]struct {
			second error
			want   []string
		}{"refused": {errRefused, undo}, "failed": {&pgconn.PgError{Code: "42501"}, nil}} {
			t.Run(step+" "+name, func(t *testing.T) {
				s, w := newService(t)
				losing(step, 1)(w)
				lose := w.before[step]
				w.before[step] = func(ctx context.Context) {
					if lose(ctx); w.fails[step] == nil {
						w.fails[step] = test.second
					}
				}
				if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
					t.Fatal(err)
				}
				s.Wait()
				steps := []string{"requirements", "start", "create identity", "created " + testChallenge}
				if step == "complete" {
					steps = append(steps, "complete "+testChallenge)
				}
				steps = append(steps, steps[len(steps)-1]) // again
				wantCalls(t, w, append(steps, test.want...)...)
			})
		}
	}
}

// A wait that ran out is not an answer about the sign-up, so nothing is deleted without one.
func TestAStepThatTheDatabaseCouldNotDoIsAskedAgain(t *testing.T) {
	rest := map[string][]string{"created": {"complete " + testChallenge, "send code"}, "complete": {"send code"}}
	for step, after := range rest {
		for name, test := range map[string]struct {
			times int
			want  []string
		}{"and then it can": {1, after}, "and it still cannot": {2, nil}} {
			t.Run(step+" "+name, func(t *testing.T) {
				s, w := newService(t)
				losing(step, test.times)(w)
				w.fails[step] = &pgconn.PgError{Code: "57014"}
				if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
					t.Fatal(err)
				}
				s.Wait()
				steps := []string{"requirements", "start", "create identity", "created " + testChallenge}
				if step == "complete" {
					steps = append(steps, "complete "+testChallenge)
				}
				steps = append(steps, steps[len(steps)-1]) // again
				wantCalls(t, w, append(steps, test.want...)...)
			})
		}
	}
}

func TestAnIdentityIsNotedAgainWhenTheAnswerIsLost(t *testing.T) {
	steps := []string{"requirements", "start", "create identity", "created " + testChallenge, "created " + testChallenge}
	for name, test := range map[string]struct {
		lost int
		want []string
	}{
		"the second one arrives": {1, append(steps, "complete "+testChallenge, "send code")},
		"none arrives":           {2, steps},
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			losing("created", test.lost)(w)
			if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
				t.Fatal(err)
			}
			s.Wait()
			wantCalls(t, w, test.want...)
		})
	}
}

func TestAPanicAfterTheAnswerDoesNotStopTheService(t *testing.T) {
	s, w := newService(t)
	w.before["create identity"] = func(context.Context) { panic("a defect") }
	if _, err := s.Register(t.Context(), testTrace, anInput()); err != nil {
		t.Fatal(err)
	}
	s.Wait()
}

func TestTheLimitOfSendsIsTheDatabases(t *testing.T) {
	s, w := newService(t)
	w.started = Started{State: RateLimited, RetryAfter: 42 * time.Second}
	_, err := s.Register(t.Context(), testTrace, anInput())
	wantTooSoon(t, err, 42*time.Second)
	s.Wait()
	wantCalls(t, w, "requirements", "start")
}

func wantTooSoon(t *testing.T, err error, after time.Duration) {
	t.Helper()
	var soon *TooSoon
	if !store.HasCode(err, auth.CodeRateLimited) || !errors.As(err, &soon) || soon.After != after {
		t.Errorf("err = %#v, want to wait %s", err, after)
	}
}

func TestWhatTheDatabaseRejectsAtTheStartIsTold(t *testing.T) {
	s, w := newService(t)
	w.fails["start"] = &store.Error{Code: "ERR_LEGAL_EVIDENCE_MISMATCH"}
	if _, err := s.Register(t.Context(), testTrace, anInput()); !store.HasCode(err, "ERR_LEGAL_EVIDENCE_MISMATCH") {
		t.Errorf("Register = %v", err)
	}
	w.fails["start"], w.started = nil, Started{State: "NEW", ChallengeID: testChallenge}
	if challenge, err := s.Register(t.Context(), testTrace, anInput()); err == nil {
		t.Errorf("Register = %q with a state that nobody knows", challenge)
	}
	s.Wait()
	wantCalls(t, w, "requirements", "start", "requirements", "start")
}

// It may be noted, so it is not asked again, and the visitor is told the same as with any other answer.
func TestASignUpThatTheDatabaseDoesNotAnswerLooksLikeTheRest(t *testing.T) {
	s, w := newService(t)
	w.fails["start"] = errLost
	if challenge, err := s.Register(t.Context(), testTrace, anInput()); err != nil || !store.IsUUID(challenge) {
		t.Errorf("Register = %q, %v", challenge, err)
	}
	s.Wait()
	wantCalls(t, w, "requirements", "start")
}

func TestTheAgeIsTheOneInTheMarketToday(t *testing.T) {
	lastMinute := time.Date(2027, time.January, 2, 4, 59, 0, 0, time.UTC) // 23:59 of the first in Lima
	for _, test := range []struct {
		name     string
		now      time.Time
		birth    string
		minor    bool
		recorded int
	}{
		{"turns 18 today", at, "2009-01-01", false, 0},
		{"turns 18 tomorrow", at, "2009-01-02", true, 17},
		{"turns 18 tomorrow in Lima, today in Greenwich", lastMinute, "2009-01-02", true, 17},
		{"has just turned 18 in Lima", lastMinute.Add(time.Minute), "2009-01-02", false, 0},
		{"turns 18 later this year", at, "2009-12-31", true, 17},
		{"is 18 since last year", at, "2008-12-31", false, 0},
		{"was born on a leap day, the day before", time.Date(2026, time.February, 28, 17, 0, 0, 0, time.UTC), "2008-02-29", true, 17},
		{"was born on a leap day, the day after", time.Date(2026, time.March, 1, 17, 0, 0, 0, time.UTC), "2008-02-29", false, 0},
		{"was born today", at, "2027-01-01", true, 0},
	} {
		t.Run(test.name, func(t *testing.T) {
			s, w := newService(t)
			s.now = func() time.Time { return test.now }
			input := anInput()
			input.BirthDate = test.birth
			_, err := s.Register(t.Context(), testTrace, input)
			s.Wait()
			if !test.minor {
				if err != nil || w.calls[1] != "start" {
					t.Errorf("Register = %v, calls %v", err, w.calls)
				}
				return
			}
			if !store.HasCode(err, CodeUnderage) {
				t.Errorf("Register = %v", err)
			}
			wantCalls(t, w, "requirements", "underage")
			vault := newVault(t)
			email, _ := vault.EmailHash(t.Context(), input.Email)
			phone, _ := vault.PhoneHash(t.Context(), input.Phone)
			address, _ := vault.IPHash(t.Context(), input.Address)
			if want := (Underage{email, phone, address, test.recorded}); w.underage != want {
				t.Errorf("recorded %+v, want %+v", w.underage, want)
			}
		})
	}
}

func TestTheMinimumAgeIsTheOneOfTheMarket(t *testing.T) {
	s, w := newService(t)
	w.requirements.MinAge = 21
	input := anInput()
	input.BirthDate = "2007-01-01"
	if _, err := s.Register(t.Context(), testTrace, input); !store.HasCode(err, CodeUnderage) {
		t.Errorf("Register = %v", err)
	}
}

func TestNobodyIsRegisteredWithoutTheTimeZoneOfTheMarket(t *testing.T) {
	s, w := newService(t)
	w.requirements.TimeZone = "America/Nowhere"
	if _, err := s.Register(t.Context(), testTrace, anInput()); err == nil {
		t.Error("the age was compared in some other time zone")
	}
	wantCalls(t, w, "requirements")
}

func TestAMinorIsRefusedEvenIfItCannotBeRecorded(t *testing.T) {
	s, w := newService(t)
	w.fails["underage"] = errLost
	input := anInput()
	input.BirthDate = "2015-06-30"
	if _, err := s.Register(t.Context(), testTrace, input); !store.HasCode(err, CodeUnderage) {
		t.Errorf("Register = %v", err)
	}
}

func TestWhatIsWrittenWrongDoesNotReachTheDatabase(t *testing.T) {
	for name, test := range map[string]struct {
		change func(*Input)
		want   error
	}{
		"no email":                     {func(in *Input) { in.Email = "ana" }, pii.ErrBadEmail},
		"a real email":                 {func(in *Input) { in.Email = "ana@example.com" }, ErrTestEmailsOnly},
		"a real email that ends alike": {func(in *Input) { in.Email = "ana@notlibox.test" }, ErrTestEmailsOnly},
		"no phone":                     {func(in *Input) { in.Phone = "987654321" }, pii.ErrBadPhone},
		"a short password":             {func(in *Input) { in.Password = "elevenchars" }, ErrBadPassword},
		"a password of 11 characters and more bytes": {func(in *Input) { in.Password = strings.Repeat("ñ", 11) }, ErrBadPassword},
		"a password that the provider would cut":     {func(in *Input) { in.Password = strings.Repeat("a", 73) }, ErrBadPassword},
		"few characters and too many bytes":          {func(in *Input) { in.Password = strings.Repeat("ñ", 37) }, ErrBadPassword},
		"no date":                                    {func(in *Input) { in.BirthDate = "1990-02-30" }, ErrBadBirthDate},
		"a date with something after":                {func(in *Input) { in.BirthDate = "1990-02-28T00:00:00Z" }, ErrBadBirthDate},
		"a date before 1900":                         {func(in *Input) { in.BirthDate = "1899-12-31" }, ErrBadBirthDate},
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			input := anInput()
			test.change(&input)
			if _, err := s.Register(t.Context(), testTrace, input); !errors.Is(err, test.want) {
				t.Errorf("Register = %v, want %v", err, test.want)
			}
			wantCalls(t, w)
		})
	}
}

func TestNobodyIsBornTomorrow(t *testing.T) {
	s, w := newService(t)
	input := anInput()
	input.BirthDate = "2027-01-02"
	if _, err := s.Register(t.Context(), testTrace, input); !errors.Is(err, ErrBadBirthDate) {
		t.Errorf("Register = %v", err)
	}
	wantCalls(t, w, "requirements")
}

func TestTheOldestPersonIsTaken(t *testing.T) {
	s, _ := newService(t)
	input := anInput()
	input.BirthDate = "1900-01-01"
	if _, err := s.Register(t.Context(), testTrace, input); err != nil {
		t.Error(err)
	}
}

func TestTheLongestAndShortestPasswordsAreTaken(t *testing.T) {
	for _, password := range []string{strings.Repeat("a", 12), strings.Repeat("a", 72), strings.Repeat("ñ", 36)} {
		s, _ := newService(t)
		input := anInput()
		input.Password = password
		if _, err := s.Register(t.Context(), testTrace, input); err != nil {
			t.Errorf("%d bytes: %v", len(password), err)
		}
		s.Wait()
	}
}

func TestTheUserAgentFitsInItsColumn(t *testing.T) {
	s, w := newService(t)
	input := anInput()
	input.UserAgent = "\x00\xff" + strings.Repeat("ñ", 600) // PostgreSQL stores neither of the first two
	if _, err := s.Register(t.Context(), testTrace, input); err != nil {
		t.Fatal(err)
	}
	s.Wait()
	if w.completion.UserAgent != strings.Repeat("ñ", 512) {
		t.Errorf("%d characters", len([]rune(w.completion.UserAgent)))
	}
}

func TestNobodySignsUpWithoutTheDocumentsInForce(t *testing.T) {
	for name, documents := range map[string][]Document{
		"one has no version": {{Code: "TERMS_OF_USE", VersionID: termsVersion}, {Code: "PRIVACY_POLICY"}},
		"there is none":      nil,
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			w.requirements.Documents = documents
			if _, err := s.Requirements(t.Context()); !store.HasCode(err, CodeNoEffectiveVersion) {
				t.Errorf("Requirements = %v", err)
			}
			if _, err := s.Register(t.Context(), testTrace, anInput()); !store.HasCode(err, CodeNoEffectiveVersion) {
				t.Errorf("Register = %v", err)
			}
			wantCalls(t, w, "requirements", "requirements")
		})
	}
}

func TestTheRequirementsAreTheOnesOfTheDatabase(t *testing.T) {
	s, w := newService(t)
	got, err := s.Requirements(t.Context())
	if err != nil || got.MinAge != 18 || len(got.Documents) != 2 {
		t.Errorf("Requirements = %+v, %v", got, err)
	}
	w.fails["requirements"] = errLost
	if _, err := s.Requirements(t.Context()); !errors.Is(err, errLost) {
		t.Errorf("Requirements = %v", err)
	}
}

func TestTheRightCodeConfirmsTheEmail(t *testing.T) {
	s, w := newService(t)
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); err != nil {
		t.Fatal(err)
	}
	wantCalls(t, w, "use code "+testChallenge, "check code 123456", "confirm "+testChallenge)
	if w.email != "ana@libox.test" {
		t.Errorf("the code was checked for %q", w.email)
	}
}

func TestAWrongCodeConfirmsNothing(t *testing.T) {
	s, w := newService(t)
	w.fails["check code"] = &store.Error{Code: auth.CodeInvalidCredentials}
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !store.HasCode(err, auth.CodeInvalidCredentials) {
		t.Errorf("Confirm = %v", err)
	}
	wantCalls(t, w, "use code "+testChallenge, "check code 123456", "is confirmed "+testSubject)
}

func TestACodeThatTheDatabaseDoesNotTakeNeverReachesTheProvider(t *testing.T) {
	for _, state := range []State{"EXHAUSTED", "EXPIRED", "SUPERSEDED", "PENDING", "NONE", "NOT_FOUND", "NEW"} {
		t.Run(string(state), func(t *testing.T) {
			s, w := newService(t)
			w.code = CodeUse{State: state}
			if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !store.HasCode(err, auth.CodeInvalidCredentials) {
				t.Errorf("Confirm = %v", err)
			}
			wantCalls(t, w, "use code "+testChallenge)
		})
	}
}

func TestACodeThatTheDatabaseCannotCountIsNotChecked(t *testing.T) {
	s, w := newService(t)
	w.fails["use code"] = errLost
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !errors.Is(err, errLost) {
		t.Errorf("Confirm = %v", err)
	}
	wantCalls(t, w, "use code "+testChallenge)
}

func TestConfirmingTwiceIsNoTrouble(t *testing.T) {
	s, w := newService(t)
	w.code = CodeUse{State: Verified}
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); err != nil {
		t.Error(err)
	}
	wantCalls(t, w, "use code "+testChallenge)
}

// The provider spends the code, the database fails, and the person tries again with the same code.
func TestACodeSpentWhileTheDatabaseFailedStillConfirms(t *testing.T) {
	s, w := newService(t)
	w.fails["confirm"] = errLost
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !errors.Is(err, errLost) {
		t.Errorf("Confirm = %v", err)
	}
	w.calls, w.fails["confirm"], w.isConfirmed = nil, nil, true
	w.fails["check code"] = &store.Error{Code: auth.CodeInvalidCredentials}
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); err != nil {
		t.Errorf("Confirm = %v", err)
	}
	wantCalls(t, w, "use code "+testChallenge, "check code 123456", "is confirmed "+testSubject, "confirm "+testChallenge)
}

// The code is spent by then, and the visitor has no other.
func TestAnEmailIsConfirmedAgainWhenTheAnswerIsLost(t *testing.T) {
	s, w := newService(t)
	losing("confirm", 1)(w)
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); err != nil {
		t.Errorf("Confirm = %v", err)
	}
	wantCalls(t, w, "use code "+testChallenge, "check code 123456", "confirm "+testChallenge, "confirm "+testChallenge)
}

func TestASignUpReplacedWhileItsCodeWasCheckedIsNotConfirmed(t *testing.T) {
	s, w := newService(t)
	w.confirmed = "SUPERSEDED"
	if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !store.HasCode(err, auth.CodeInvalidCredentials) {
		t.Errorf("Confirm = %v", err)
	}
}

// It is only asked about an email that had no owner, so its failure would tell which ones have one.
func TestAProviderThatFailsGetsTheAnswerOfAWrongCode(t *testing.T) {
	unavailable, wrong := &store.Error{Code: auth.CodeUnavailable}, &store.Error{Code: auth.CodeInvalidCredentials}
	use, check, ask := "use code "+testChallenge, "check code 123456", "is confirmed "+testSubject
	for name, test := range map[string]struct {
		fails map[string]error
		want  []string
		cause string
	}{
		"a wrong code":          {map[string]error{"check code": wrong}, []string{use, check, ask}, ""},
		"it does not answer":    {map[string]error{"check code": unavailable}, []string{use, check}, auth.CodeUnavailable},
		"it asks to wait":       {map[string]error{"check code": &store.Error{Code: auth.CodeRateLimited}}, []string{use, check}, auth.CodeRateLimited},
		"it fails at the doubt": {map[string]error{"check code": wrong, "is confirmed": unavailable}, []string{use, check, ask}, auth.CodeUnavailable},
	} {
		t.Run(name, func(t *testing.T) {
			s, w := newService(t)
			log := logOf(s)
			w.fails = test.fails
			if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !store.HasCode(err, auth.CodeInvalidCredentials) {
				t.Errorf("Confirm = %v", err)
			}
			wantCalls(t, w, test.want...)
			if test.cause == "" && log.Len() > 0 || test.cause != "" && !reports(log, test.cause) {
				t.Errorf("the log: %s", log)
			}
		})
	}
}

// The web waits 10 seconds, and would say that the service does not answer only for an email without an owner.
func TestAProviderThatSaysNothingDoesNotHoldTheAnswer(t *testing.T) {
	for _, silent := range []string{"check code", "is confirmed"} {
		t.Run(silent, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				s, w := newService(t)
				w.fails["check code"] = &store.Error{Code: auth.CodeInvalidCredentials}
				w.before["check code"] = func(context.Context) { time.Sleep(3 * time.Second) }
				w.fails[silent] = &store.Error{Code: auth.CodeUnavailable}
				w.before[silent] = func(ctx context.Context) {
					select {
					case <-ctx.Done():
					case <-time.After(10 * time.Second):
					}
				}
				start := time.Now()
				if err := s.Confirm(t.Context(), testTrace, testChallenge, "123456"); !store.HasCode(err, auth.CodeInvalidCredentials) {
					t.Errorf("Confirm = %v", err)
				}
				if took := time.Since(start); took != 5*time.Second {
					t.Errorf("it took %s", took)
				}
			})
		})
	}
}

func logOf(s *Service) *strings.Builder {
	log := new(strings.Builder)
	s.logger = slog.New(slog.NewTextHandler(log, nil))
	return log
}

// reports tells whether one line is an error with its cause and with what to look for it by.
func reports(log *strings.Builder, cause string) bool {
	for line := range strings.Lines(log.String()) {
		if strings.Contains(line, "level=ERROR") && strings.Contains(line, "trace_id="+testTrace) &&
			strings.Contains(line, "attempt_id="+testChallenge) && strings.Contains(line, cause) {
			return true
		}
	}
	return false
}

func TestACodeOfAnotherAccountCannotBeRead(t *testing.T) {
	s, w := newService(t)
	w.code.UserID = testSubject
	err := s.Confirm(t.Context(), testTrace, testChallenge, "123456")
	if !store.HasCode(err, auth.CodeInvalidCredentials) || !errors.Is(err, pii.ErrUnreadable) {
		t.Errorf("Confirm = %v", err)
	}
	wantCalls(t, w, "use code "+testChallenge)
}

func TestAnotherCodeIsSentAfterTheAnswer(t *testing.T) {
	s, w := newService(t)
	answered := make(chan struct{})
	w.before["send code"] = func(context.Context) { <-answered }
	if err := s.Resend(t.Context(), testTrace, testChallenge); err != nil {
		t.Fatal(err)
	}
	close(answered)
	s.Wait()
	wantCalls(t, w, "resend "+testChallenge, "send code")
	if w.sent != "ana@libox.test" {
		t.Errorf("the code went to %q", w.sent)
	}
}

func TestACodeOfAnotherAccountIsNotSent(t *testing.T) {
	s, w := newService(t)
	w.resent.UserID = testSubject
	if err := s.Resend(t.Context(), testTrace, testChallenge); err != nil {
		t.Errorf("Resend = %v: it tells that there was somebody to send it to", err)
	}
	s.Wait()
	wantCalls(t, w, "resend "+testChallenge)
}

func TestAskingForAnotherCodeDoesNotTellWhetherThereIsASignUp(t *testing.T) {
	s, w := newService(t)
	for _, state := range []State{"NONE", "NOT_FOUND"} {
		w.resent = CodeUse{State: state}
		if err := s.Resend(t.Context(), testTrace, testChallenge); err != nil {
			t.Errorf("Resend = %v when the database says %s", err, state)
		}
	}
	w.resent = CodeUse{State: RateLimited, RetryAfter: time.Hour}
	wantTooSoon(t, s.Resend(t.Context(), testTrace, testChallenge), time.Hour)
	s.Wait()
	wantCalls(t, w, "resend "+testChallenge, "resend "+testChallenge, "resend "+testChallenge)
}

func TestAResendThatTheDatabaseDoesNotAnswerLooksLikeTheRest(t *testing.T) {
	s, w := newService(t)
	w.fails["resend"] = errLost
	if err := s.Resend(t.Context(), testTrace, testChallenge); err != nil {
		t.Errorf("Resend = %v", err)
	}
	s.Wait()
	wantCalls(t, w, "resend "+testChallenge)
}

func TestAResendThatTheDatabaseRefusesFails(t *testing.T) {
	s, w := newService(t)
	w.fails["resend"] = errRefused
	if err := s.Resend(t.Context(), testTrace, testChallenge); !errors.Is(err, errRefused) {
		t.Errorf("Resend = %v", err)
	}
	w.fails["resend"], w.resent = nil, CodeUse{State: "NEW"}
	if err := s.Resend(t.Context(), testTrace, testChallenge); err == nil {
		t.Error("a state that nobody knows passes for a send")
	}
}
