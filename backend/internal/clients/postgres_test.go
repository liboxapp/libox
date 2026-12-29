package clients

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/liboxapp/libox/backend/internal/dbtest"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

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
	return fixture{NewPostgres(dbtest.Open(t), localenv.Fixtures{
		IdentityProvider: "IDP_LOCAL",
		LegalDocuments:   []string{"a3000000-0000-4000-8000-000000000001", "a3000000-0000-4000-8000-000000000002"},
	}, slog.New(slog.NewTextHandler(io.Discard, nil))), t}
}

func (f fixture) asOwner(query string, args ...any) int {
	f.t.Helper()
	return dbtest.Count(f.t, query, args...)
}

func (f fixture) uuid() string {
	f.t.Helper()
	return dbtest.UUID(f.t, f.Pool)
}

func (f fixture) newPerson() Actor {
	f.t.Helper()
	return Actor{ID: dbtest.NewPerson(f.t, f.Pool)}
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
	if !store.HasCode(err, code) {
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

func TestTheNameOfTheSignUpIsTheTradeName(t *testing.T) {
	f := connect(t)
	owner := f.newOwner()
	client, err := f.Create(t.Context(), owner, f.uuid(), "Sorteos Rosa")
	if err != nil {
		t.Fatal(err)
	}
	if got := f.asOwner(`SELECT count(*) FROM clients WHERE id = $1 AND trade_name = 'Sorteos Rosa'`, client.ID); got != 1 {
		t.Error("the name is not kept as the trade name")
	}
}

func TestAnOrganizerIsShownByItsTradeName(t *testing.T) {
	f := connect(t)
	const seeded = "a5000000-0000-4000-8000-000000000001"
	client, err := f.Get(t.Context(), risk, seeded)
	if err != nil || client.DisplayName != "Sorteos Huamán" {
		t.Errorf("Get() = %+v, %v, want the trade name", client, err)
	}

	owner := f.newOwner()
	const signUp = `INSERT INTO clients (id, market_code, legal_name, entity_type, owner_user_id, owner_document_hash, trace_id)
	  SELECT gen_random_uuid(), 'PE', 'Sin nombre comercial', 'NATURAL', id, document_number_hash, $2 FROM users WHERE id = $1 RETURNING id::text`
	var nameless string
	if err := f.InTx(t.Context(), func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), signUp, owner.ID, f.uuid()).Scan(&nameless)
	}); err != nil {
		t.Fatal(err)
	}
	client, err = f.Get(t.Context(), risk, nameless)
	if err != nil || client.DisplayName != "Sin nombre comercial" {
		t.Errorf("without a trade name, Get() = %+v, %v, want the legal one", client, err)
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
	err := f.InTx(t.Context(), func(tx pgx.Tx) error {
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
	f.wantCode(err, store.CodeForbidden)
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
	if err := f.Pool.QueryRow(t.Context(), "SELECT CURRENT_DATE::text").Scan(&today); err != nil {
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
			fixture{f.Postgres, t}.wantCode(act(stranger, clientID), store.CodeNotFound)
			fixture{f.Postgres, t}.wantCode(act(risk, f.uuid()), store.CodeNotFound)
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

// No test disables an edge: the defect is played where the service asks for the transition.
func TestApprovingAndActivatingReportADefect(t *testing.T) {
	f := connect(t)
	_, clientID := f.newOrganizer()
	f.askTransition = func(context.Context, pgx.Tx, string, ...any) error {
		return &pgconn.PgError{Code: "P0001", Message: "ERR_GUARD_EDGE_DISABLED: apagada"}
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
