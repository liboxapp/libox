package clients

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/url"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/localenv"
)

// These tests need the seeded database: `make check-go` starts one and sets the variable.
const databaseVariable = "LIBOX_TEST_DATABASE_URL"

const (
	reason       = "revisado en la prueba"
	seededClient = "a5000000-0000-4000-8000-000000000001"
	seededKYB    = "a6000000-0000-4000-8000-000000000001"
)

var (
	compliance = Actor{ID: "a1000000-0000-4000-8000-000000000003", Subrole: "ADMIN_COMPLIANCE"}
	risk       = Actor{ID: "a1000000-0000-4000-8000-000000000004", Subrole: "ADMIN_RISK"}
	nextYear   = time.Now().AddDate(1, 0, 0).Format(time.DateOnly)
)

type fixture struct {
	*Postgres
	t *testing.T
}

func connect(t *testing.T) fixture {
	t.Helper()
	address := os.Getenv(databaseVariable)
	if address == "" {
		t.Skipf("%s is not set: run `make check-go`", databaseVariable)
	}
	return fixture{NewPostgres(open(t, address), localenv.Fixtures{
		IdentityProvider: "IDP_LOCAL",
		LegalDocuments:   []string{"a3000000-0000-4000-8000-000000000001", "a3000000-0000-4000-8000-000000000002"},
	}, slog.New(slog.NewTextHandler(io.Discard, nil))), t}
}

func open(t *testing.T, address string) *pgxpool.Pool {
	t.Helper()
	pool, err := pgxpool.New(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// asOwner only looks: transitions, events and audit cannot be read as libox_app.
func (f fixture) asOwner(query string, args ...any) int {
	f.t.Helper()
	address, err := url.Parse(os.Getenv(databaseVariable))
	if err != nil {
		f.t.Fatal(err)
	}
	address.User = url.User("postgres")
	var count int
	err = pgx.BeginTxFunc(f.t.Context(), open(f.t, address.String()), pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		return tx.QueryRow(f.t.Context(), query, args...).Scan(&count)
	})
	if err != nil {
		f.t.Fatal(err)
	}
	return count
}

func (f fixture) uuid() string {
	f.t.Helper()
	var id string
	if err := f.pool.QueryRow(f.t.Context(), "SELECT gen_random_uuid()::text").Scan(&id); err != nil {
		f.t.Fatal(err)
	}
	return id
}

// newPerson writes an account and its device the way local/seed.sql does.
func (f fixture) newPerson() Actor {
	f.t.Helper()
	id := f.uuid()
	err := f.inTx(f.t.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(f.t.Context(), `INSERT INTO users (id, market_code, status, email_enc, email_hash, phone_enc, phone_hash,
		    birth_date_enc, auth_issuer, auth_subject, document_type, document_number_hash)
		  VALUES ($1::text::uuid, 'PE', 'ACTIVE', '\x00', $2, '\x00', $3, '\x00', 'https://auth.libox.test', $1::text, 'DNI', $4)`,
			id, sha256Hex("email:"+id), sha256Hex("phone:"+id), sha256Hex("document:"+id)); err != nil {
			return err
		}
		_, err := tx.Exec(f.t.Context(), `INSERT INTO devices (id, fingerprint, fingerprint_basis) VALUES ($1, $2, 'INSTALL_ID')`,
			id, sha256Hex("device:"+id))
		return err
	})
	if err != nil {
		f.t.Fatal(err)
	}
	return Actor{ID: id}
}

func (f fixture) newOwner() Actor {
	f.t.Helper()
	owner := f.newPerson()
	if verified, err := f.VerifyIdentity(f.t.Context(), owner, f.uuid(), "PASS"); err != nil || !verified {
		f.t.Fatalf("VerifyIdentity(PASS) = %v, %v", verified, err)
	}
	return owner
}

// newOrganizer returns an owner and an organizer with its KYB file pending.
func (f fixture) newOrganizer() (Actor, string) {
	f.t.Helper()
	owner := f.newOwner()
	client, err := f.Create(f.t.Context(), owner, f.uuid(), "Sorteos de prueba")
	if err != nil {
		f.t.Fatal(err)
	}
	if _, err := f.SubmitKYB(f.t.Context(), owner, f.uuid(), client.ID); err != nil {
		f.t.Fatal(err)
	}
	return owner, client.ID
}

func (f fixture) wantCode(err error, code string) {
	f.t.Helper()
	if !hasCode(err, code) {
		f.t.Errorf("error = %v, want %s", err, code)
	}
}

func (f fixture) wantStatus(clientID, status string, kybStatus string) {
	f.t.Helper()
	client, err := f.Get(f.t.Context(), risk, clientID)
	if err != nil {
		f.t.Fatal(err)
	}
	if client.Status != status || client.KYBStatus == nil || *client.KYBStatus != kybStatus {
		f.t.Errorf("client = %+v, want %s with its file %s", client, status, kybStatus)
	}
}

func TestEveryTransactionRunsAsTheApplicationAndOnlyThem(t *testing.T) {
	f := connect(t)
	config := f.pool.Config()
	config.MaxConns = 1 // what follows the transaction runs on the same connection
	single, err := pgxpool.NewWithConfig(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	defer single.Close()
	f.Postgres = NewPostgres(single, f.fixtures, f.logger)

	var user, login, isolation, after string
	err = f.inTx(t.Context(), func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), "SELECT current_user, session_user, current_setting('transaction_isolation')").Scan(&user, &login, &isolation)
	})
	if err != nil || user != "libox_app" || login != "libox_api" || isolation != "read committed" {
		t.Fatalf("user = %q, login = %q, isolation = %q, err = %v", user, login, isolation, err)
	}
	if err := single.QueryRow(t.Context(), "SELECT current_user").Scan(&after); err != nil || after != "libox_api" {
		t.Errorf("after the transaction the connection acts as %q, %v", after, err)
	}
}

func TestAnOrganizerGoesFromSignUpToActive(t *testing.T) {
	f := connect(t)
	owner := f.newOwner()
	client, err := f.Create(t.Context(), owner, f.uuid(), "Sorteos Rosa")
	if err != nil {
		t.Fatal(err)
	}
	want := Client{ID: client.ID, DisplayName: "Sorteos Rosa", Kind: "NATURAL", Market: "PE", Status: "PENDING_KYB"}
	if client != want {
		t.Fatalf("Create() = %+v, want %+v", client, want)
	}
	submitted, err := f.SubmitKYB(t.Context(), owner, f.uuid(), client.ID)
	if err != nil || submitted.Status != "PENDING" {
		t.Fatalf("SubmitKYB() = %+v, %v", submitted, err)
	}
	approval, activation := f.uuid(), f.uuid()
	approved, err := f.ApproveKYB(t.Context(), compliance, approval, client.ID, reason, nextYear)
	if err != nil || approved != (KYB{ID: submitted.ID, Status: "APPROVED"}) {
		t.Fatalf("ApproveKYB() = %+v, %v", approved, err)
	}
	status, err := f.Activate(t.Context(), risk, activation, client.ID, reason)
	if err != nil || status != "ACTIVE" {
		t.Fatalf("Activate() = %q, %v", status, err)
	}
	f.wantStatus(client.ID, "ACTIVE", "APPROVED")

	const trail = `SELECT count(*) FROM state_transitions t JOIN audit_events a ON a.id = t.audit_event_id
	  JOIN event_outbox e ON e.aggregate_id = t.entity_id AND e.trace_id = t.trace_id
	  WHERE t.trace_id = $1 AND t.entity_id = $2 AND t.actor_id = $3 AND t.actor_subrole = $4`
	if got := f.asOwner(trail, approval, submitted.ID, compliance.ID, compliance.Subrole); got != 1 {
		t.Errorf("the approval left %d transitions with event and audit, want 1", got)
	}
	if got := f.asOwner(trail, activation, client.ID, risk.ID, risk.Subrole); got != 1 {
		t.Errorf("the activation left %d transitions with event and audit, want 1", got)
	}
}

func TestADecisionIsKeptAsItWasTaken(t *testing.T) {
	f := connect(t)
	_, clientID := f.newOrganizer()
	approval, activation := f.uuid(), f.uuid()
	if _, err := f.ApproveKYB(t.Context(), compliance, approval, clientID, "motivo de la aprobación", nextYear); err != nil {
		t.Fatal(err)
	}
	if _, err := f.Activate(t.Context(), risk, activation, clientID, "motivo de la activación"); err != nil {
		t.Fatal(err)
	}

	for trace, want := range map[string]string{approval: "motivo de la aprobación", activation: "motivo de la activación"} {
		if got := f.asOwner(`SELECT count(*) FROM state_transitions WHERE trace_id = $1 AND reason = $2`, trace, want); got != 1 {
			t.Errorf("%d transitions keep the reason %q, want 1", got, want)
		}
	}
	const files = `SELECT count(*) FROM client_kyb WHERE client_id = $1 AND expires_at = $2::text::date AND approved_by = $3`
	if got := f.asOwner(files, clientID, nextYear, compliance.ID); got != 1 {
		t.Errorf("%d files expire on %s and name who approved them, want 1", got, nextYear)
	}
}

func TestARejectedSignUpLeavesNoOrganizerBehind(t *testing.T) {
	f := connect(t)
	person := f.newPerson()
	_, err := f.Create(t.Context(), person, f.uuid(), "Sin verificar")
	f.wantCode(err, "ERR_CLIENT_HOLDER_UNVERIFIED")
	// The list of the person would not show an organizer without its owner: this looks at the table.
	if got := f.asOwner(`SELECT count(*) FROM clients WHERE owner_user_id = $1`, person.ID); got != 0 {
		t.Errorf("%d organizers left without an owner", got)
	}
}

func TestTheLatestFileIsTheOneShownAndApproved(t *testing.T) {
	f := connect(t)
	owner, clientID := f.newOrganizer()
	// The service does not reject files yet. The database does, and the application may ask for it.
	err := f.inTx(t.Context(), func(tx pgx.Tx) error {
		_, err := tx.Exec(t.Context(), `SELECT client_kyb_apply_transition(id, 'REJECT_KYB', $2, $3, $4, NULL, $5)
		  FROM client_kyb WHERE client_id = $1`, clientID, compliance.ID, compliance.Subrole, reason, f.uuid())
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	f.wantStatus(clientID, "PENDING_KYB", "REJECTED")

	second, err := f.SubmitKYB(t.Context(), owner, f.uuid(), clientID)
	if err != nil {
		t.Fatal(err)
	}
	f.wantStatus(clientID, "PENDING_KYB", "PENDING")
	approved, err := f.ApproveKYB(t.Context(), compliance, f.uuid(), clientID, reason, nextYear)
	if err != nil || approved.ID != second.ID {
		t.Errorf("ApproveKYB() = %+v, %v, want the second file, %s", approved, err, second.ID)
	}
	f.wantStatus(clientID, "PENDING_KYB", "APPROVED")

	_, err = f.SubmitKYB(t.Context(), owner, f.uuid(), clientID)
	f.wantCode(err, codeKYBSubmitted)
}

func TestOnlyComplianceApprovesAndOnlyRiskActivates(t *testing.T) {
	f := connect(t)
	owner, clientID := f.newOrganizer()

	_, err := f.ApproveKYB(t.Context(), risk, f.uuid(), clientID, reason, nextYear)
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")
	_, err = f.ApproveKYB(t.Context(), owner, f.uuid(), clientID, reason, nextYear)
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")
	f.wantStatus(clientID, "PENDING_KYB", "PENDING")

	if _, err := f.ApproveKYB(t.Context(), compliance, f.uuid(), clientID, reason, nextYear); err != nil {
		t.Fatal(err)
	}
	_, err = f.Activate(t.Context(), compliance, f.uuid(), clientID, reason)
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")
	_, err = f.Activate(t.Context(), owner, f.uuid(), clientID, reason)
	f.wantCode(err, "ERR_RBAC_FORBIDDEN")
	f.wantStatus(clientID, "PENDING_KYB", "APPROVED")
}

func TestStaffDoNotSubmitTheFileOfAnOrganizer(t *testing.T) {
	f := connect(t)
	client, err := f.Create(t.Context(), f.newOwner(), f.uuid(), "Sin expediente")
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.SubmitKYB(t.Context(), compliance, f.uuid(), client.ID)
	f.wantCode(err, codeForbidden)
	if got, err := f.Get(t.Context(), compliance, client.ID); err != nil || got.KYBStatus != nil {
		t.Errorf("a rejected submission leaves %+v, %v", got, err)
	}
}

func TestActivationNeedsAnApprovedFile(t *testing.T) {
	f := connect(t)
	_, clientID := f.newOrganizer()
	_, err := f.Activate(t.Context(), risk, f.uuid(), clientID, reason)
	f.wantCode(err, codeKYBRequired)
	f.wantStatus(clientID, "PENDING_KYB", "PENDING")
}

func TestApprovalNeedsAFile(t *testing.T) {
	f := connect(t)
	client, err := f.Create(t.Context(), f.newOwner(), f.uuid(), "Sin expediente")
	if err != nil {
		t.Fatal(err)
	}
	_, err = f.ApproveKYB(t.Context(), compliance, f.uuid(), client.ID, reason, nextYear)
	f.wantCode(err, codeKYBRequired)
}

func TestAFileThatExpiresTodayIsNotApproved(t *testing.T) {
	f := connect(t)
	_, clientID := f.newOrganizer()
	var today string
	if err := f.pool.QueryRow(t.Context(), "SELECT CURRENT_DATE::text").Scan(&today); err != nil {
		t.Fatal(err)
	}
	_, err := f.ApproveKYB(t.Context(), compliance, f.uuid(), clientID, reason, today)
	f.wantCode(err, "ERR_KYB_EXPIRY_NOT_FUTURE")
	f.wantStatus(clientID, "PENDING_KYB", "PENDING")
}

func TestIdentityCheck(t *testing.T) {
	f := connect(t)
	person := f.newPerson()
	steps := []struct {
		result string
		want   bool
	}{{"FAIL", false}, {"PASS", true}, {"PASS", true}, {"FAIL", true}}
	for i, step := range steps {
		if i == 1 {
			_, err := f.Create(t.Context(), person, f.uuid(), "Sin verificar")
			f.wantCode(err, "ERR_CLIENT_HOLDER_UNVERIFIED")
			if found, err := f.List(t.Context(), person); err != nil || len(found) != 0 {
				t.Errorf("a rejected sign-up leaves %+v, %v", found, err)
			}
		}
		got, err := f.VerifyIdentity(t.Context(), person, f.uuid(), step.result)
		if err != nil || got != step.want {
			t.Errorf("step %d: VerifyIdentity(%s) = %v, %v, want %v", i+1, step.result, got, err, step.want)
		}
	}
	const checks = `SELECT count(*) FROM identity_verifications WHERE user_id = $1 AND result::text = $2`
	for _, result := range []string{"FAIL", "PASS"} {
		if got := f.asOwner(checks, person.ID, result); got != 2 {
			t.Errorf("%d checks written with the result %s, want 2", got, result)
		}
	}
	other := f.newPerson()
	verified, err := f.Verified(t.Context(), []string{person.ID, other.ID})
	if err != nil || !verified[person.ID] || verified[other.ID] {
		t.Errorf("Verified() = %v, %v", verified, err)
	}
}

func TestAPersonHasOneOrganizerAndOneOpenFile(t *testing.T) {
	f := connect(t)
	owner, clientID := f.newOrganizer()
	_, err := f.Create(t.Context(), owner, f.uuid(), "Otro")
	f.wantCode(err, codeAlreadyExists)
	_, err = f.SubmitKYB(t.Context(), owner, f.uuid(), clientID)
	f.wantCode(err, codeKYBSubmitted)
}

func TestSomebodyElsesOrganizerDoesNotExist(t *testing.T) {
	f := connect(t)
	owner, clientID := f.newOrganizer()
	stranger := f.newOwner()
	for name, act := range map[string]func(Actor, string) error{
		"Get": func(a Actor, id string) error { _, err := f.Get(t.Context(), a, id); return err },
		"SubmitKYB": func(a Actor, id string) error {
			_, err := f.SubmitKYB(t.Context(), a, f.uuid(), id)
			return err
		},
		"ApproveKYB": func(a Actor, id string) error {
			_, err := f.ApproveKYB(t.Context(), a, f.uuid(), id, reason, nextYear)
			return err
		},
		"Activate": func(a Actor, id string) error {
			_, err := f.Activate(t.Context(), a, f.uuid(), id, reason)
			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			fixture{f.Postgres, t}.wantCode(act(stranger, clientID), codeNotFound)
			fixture{f.Postgres, t}.wantCode(act(risk, f.uuid()), codeNotFound)
		})
	}

	mine, err := f.List(t.Context(), owner)
	if err != nil || len(mine) != 1 || mine[0].ID != clientID {
		t.Errorf("the owner lists %+v, %v", mine, err)
	}
	all, err := f.List(t.Context(), compliance)
	seen := map[string]bool{}
	for _, client := range all {
		seen[client.ID] = true
	}
	if err != nil || !seen[clientID] || !seen[seededClient] {
		t.Errorf("staff miss an organizer: %v, %v", seen, err)
	}
}

func TestTwoApprovalsAtOnceLeaveOne(t *testing.T) {
	f := connect(t)
	_, clientID := f.newOrganizer()
	traces := []string{f.uuid(), f.uuid()}
	results := make([]error, len(traces))
	var ready, done sync.WaitGroup
	ready.Add(1)
	for i, trace := range traces {
		done.Go(func() {
			ready.Wait()
			_, results[i] = f.ApproveKYB(t.Context(), compliance, trace, clientID, reason, nextYear)
		})
	}
	ready.Done()
	done.Wait()

	if (results[0] == nil) == (results[1] == nil) {
		t.Fatalf("results = %v, want exactly one approval", results)
	}
	f.wantCode(errors.Join(results...), "ERR_CLIENT_KYB_INVALID_TRANSITION")
	if got := f.asOwner(`SELECT count(*) FROM state_transitions WHERE trace_id = ANY($1::uuid[])`, traces); got != 1 {
		t.Errorf("%d transitions, want 1", got)
	}
	f.wantStatus(clientID, "PENDING_KYB", "APPROVED")
}

func TestADeadlockRepeatsTheWholeTransaction(t *testing.T) {
	f := connect(t)
	deadlock := &pgconn.PgError{Code: sqlStateDeadlock}
	for _, test := range []struct{ failures, wantAttempts int }{{0, 1}, {2, 3}, {9, 3}} {
		transactions := map[string]bool{}
		attempts := 0
		err := f.inTx(t.Context(), func(tx pgx.Tx) error {
			var id string
			if err := tx.QueryRow(t.Context(), "SELECT pg_current_xact_id()::text").Scan(&id); err != nil {
				return err
			}
			transactions[id] = true
			attempts++
			if attempts <= test.failures {
				return deadlock
			}
			return nil
		})
		if attempts != test.wantAttempts || len(transactions) != attempts || (err == nil) != (test.failures < maxAttempts) {
			t.Errorf("%d deadlocks: %d attempts in %d transactions, err = %v", test.failures, attempts, len(transactions), err)
		}
	}
}

// Each transaction holds the row the other one wants. PostgreSQL undoes either of them.
func TestARealDeadlockEndsWellForBoth(t *testing.T) {
	f := connect(t)
	people := []Actor{f.newPerson(), f.newPerson()}
	touch := func(tx pgx.Tx, person Actor) error {
		_, err := tx.Exec(t.Context(), `UPDATE users SET verification_level = verification_level WHERE id = $1`, person.ID)
		return err
	}

	results := make([]error, len(people))
	attempts := make([]int, len(people))
	var holding, done sync.WaitGroup
	holding.Add(len(people))
	for i := range people {
		done.Go(func() {
			results[i] = f.inTx(t.Context(), func(tx pgx.Tx) error {
				attempts[i]++
				err := touch(tx, people[i])
				if attempts[i] == 1 {
					holding.Done()
					holding.Wait()
				}
				if err != nil {
					return err
				}
				return touch(tx, people[1-i])
			})
		})
	}
	done.Wait()

	if err := errors.Join(results...); err != nil || attempts[0]+attempts[1] != 3 {
		t.Errorf("attempts = %v, err = %v, want both to pass and one of them to repeat", attempts, err)
	}
}

// No test disables an edge: the defect is played where the service asks for the transition.
func TestApprovingAndActivatingReportADefect(t *testing.T) {
	f := connect(t)
	_, clientID := f.newOrganizer()
	f.askTransition = func(context.Context, pgx.Tx, string, ...any) error {
		return &pgconn.PgError{Code: sqlStateRaised, Message: "ERR_GUARD_EDGE_DISABLED: apagada"}
	}
	approval, activation := f.uuid(), f.uuid()
	_, err := f.ApproveKYB(t.Context(), compliance, approval, clientID, reason, nextYear)
	f.wantCode(err, "ERR_GUARD_EDGE_DISABLED")
	_, err = f.Activate(t.Context(), risk, activation, clientID, reason)
	f.wantCode(err, "ERR_GUARD_EDGE_DISABLED")

	const onFile = `SELECT count(*) FROM audit_events a JOIN client_kyb k ON k.id = a.entity_id
	  WHERE a.trace_id = $1 AND a.entity_type = 'client_kyb' AND k.client_id = $2`
	if got := f.asOwner(onFile, approval, clientID); got != 1 {
		t.Errorf("approving reports the defect of the file %d times, want 1", got)
	}
	const onClient = `SELECT count(*) FROM audit_events WHERE trace_id = $1 AND entity_type = 'client' AND entity_id = $2`
	if got := f.asOwner(onClient, activation, clientID); got != 1 {
		t.Errorf("activating reports the defect of the organizer %d times, want 1", got)
	}
}

func TestADefectIsReportedEvenIfTheRequestIsGone(t *testing.T) {
	f := connect(t)
	const audits = `SELECT count(*) FROM audit_events WHERE trace_id = $1 AND entity_type = $2 AND entity_id = $3`
	edgeDisabled := &pgconn.PgError{Code: sqlStateRaised, Message: "ERR_GUARD_EDGE_DISABLED: apagada"}
	ordinary := &pgconn.PgError{Code: sqlStateRaised, Message: "ERR_CLIENT_KYB_REQUIRED: falta"}

	for _, test := range []struct {
		entity, id, trigger string
		actor               Actor
		rejection           error
		want                int
	}{
		{entityClient, seededClient, triggerActivate, risk, edgeDisabled, 1},
		{entityKYB, seededKYB, triggerApproveKYB, compliance, edgeDisabled, 1},
		{entityClient, seededClient, triggerActivate, risk, ordinary, 0},
	} {
		request, leave := context.WithCancel(t.Context())
		trace := f.uuid()
		err := f.transition(request, test.entity, test.trigger, test.actor, trace, func(pgx.Tx) (string, error) {
			leave()
			return test.id, test.rejection
		})
		if !errors.Is(err, test.rejection) {
			t.Errorf("transition() = %v, want the original rejection", err)
		}
		if got := f.asOwner(audits, trace, test.entity, test.id); got != test.want {
			t.Errorf("%s, %v: %d audit events, want %d", test.entity, test.rejection, got, test.want)
		}
	}
}

func TestCodedOnlyTranslatesDeliberateRejections(t *testing.T) {
	for _, test := range []struct {
		raised pgconn.PgError
		want   string
	}{
		{pgconn.PgError{Code: "P0001", Message: "ERR_RBAC_FORBIDDEN: detalle"}, "ERR_RBAC_FORBIDDEN"},
		{pgconn.PgError{Code: "LBG01", Message: "ERR_GUARD_NOT_SATISFIED: detalle"}, "ERR_GUARD_NOT_SATISFIED"},
		{pgconn.PgError{Code: "23505", ConstraintName: "ux_clients_owner_doc"}, codeAlreadyExists},
		{pgconn.PgError{Code: "23505", ConstraintName: "ux_clients_natural_owner"}, codeAlreadyExists},
		{pgconn.PgError{Code: "23505", ConstraintName: "clients_pkey"}, ""},
		{pgconn.PgError{Code: "P0001", Message: "sin código"}, ""},
		{pgconn.PgError{Code: "42501", Message: "ERR_PARECE: no lo es"}, ""},
	} {
		var rejection *Error
		got := ""
		if errors.As(coded(&test.raised), &rejection) {
			got = rejection.Code
		}
		if got != test.want {
			t.Errorf("coded(%s %q) = %q, want %q", test.raised.Code, test.raised.Message, got, test.want)
		}
	}
}
