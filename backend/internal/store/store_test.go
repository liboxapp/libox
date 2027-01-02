package store

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/liboxapp/libox/backend/internal/dbtest"
)

const seededClient = "a5000000-0000-4000-8000-000000000001"

func connect(t *testing.T) *DB {
	t.Helper()
	return &DB{Pool: dbtest.Open(t), Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

func TestActorIsStaffOnlyWithASubrole(t *testing.T) {
	if (Actor{ID: "a"}).IsStaff() {
		t.Error("an owner counts as staff")
	}
	if !(Actor{ID: "a", Subrole: "ADMIN_RISK"}).IsStaff() {
		t.Error("a person with a subrole does not count as staff")
	}
}

func TestErrorKeepsItsCodeAndItsCauseWhenWrapped(t *testing.T) {
	cause := errors.New("raised by the database")
	err := fmt.Errorf("activate: %w", &Error{Code: "ERR_CLIENT_KYB_REQUIRED", Cause: cause})

	var coded *Error
	if !errors.As(err, &coded) || coded.Code != "ERR_CLIENT_KYB_REQUIRED" {
		t.Fatalf("the code is lost: %v", err)
	}
	if !errors.Is(err, cause) {
		t.Error("the cause is lost")
	}
	if got := coded.Error(); got != "ERR_CLIENT_KYB_REQUIRED: raised by the database" {
		t.Errorf("Error() = %q", got)
	}
	if got := (&Error{Code: "ERR_RESOURCE_NOT_FOUND"}).Error(); got != "ERR_RESOURCE_NOT_FOUND" {
		t.Errorf("Error() without a cause = %q", got)
	}
}

func TestEveryTransactionRunsAsTheApplicationAndOnlyThem(t *testing.T) {
	db := connect(t)
	config := db.Pool.Config()
	config.MaxConns = 1 // what follows the transaction runs on the same connection
	single, err := pgxpool.NewWithConfig(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	defer single.Close()
	db.Pool = single

	var user, login, isolation, after string
	err = db.InTx(t.Context(), func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), "SELECT current_user, session_user, current_setting('transaction_isolation')").Scan(&user, &login, &isolation)
	})
	if err != nil || user != "libox_app" || login != "libox_api" || isolation != "read committed" {
		t.Fatalf("user = %q, login = %q, isolation = %q, err = %v", user, login, isolation, err)
	}
	if err := single.QueryRow(t.Context(), "SELECT current_user").Scan(&after); err != nil || after != "libox_api" {
		t.Errorf("after the transaction the connection acts as %q, %v", after, err)
	}
}

func TestAPassingFailureRepeatsTheWholeTransaction(t *testing.T) {
	db := connect(t)
	for _, test := range []struct {
		sqlState               string
		failures, wantAttempts int
		wantError              bool
	}{
		{"40P01", 0, 1, false}, {"40P01", 2, 3, false}, {"40P01", 9, 3, true},
		{"55P03", 1, 2, false}, {"40001", 1, 2, false},
		{"P0001", 1, 1, true}, {"23505", 1, 1, true},
	} {
		transactions := map[string]bool{}
		attempts := 0
		err := db.InTx(t.Context(), func(tx pgx.Tx) error {
			var id string
			if err := tx.QueryRow(t.Context(), "SELECT pg_current_xact_id()::text").Scan(&id); err != nil {
				return err
			}
			transactions[id] = true
			attempts++
			if attempts <= test.failures {
				return &pgconn.PgError{Code: test.sqlState}
			}
			return nil
		})
		if attempts != test.wantAttempts || len(transactions) != attempts || (err != nil) != test.wantError {
			t.Errorf("%d times %s: %d attempts in %d transactions, err = %v", test.failures, test.sqlState, attempts, len(transactions), err)
		}
	}
}

// Each transaction holds the row the other one wants. PostgreSQL undoes either of them.
func TestARealDeadlockEndsWellForBoth(t *testing.T) {
	db := connect(t)
	people := []string{dbtest.NewPerson(t, db.Pool), dbtest.NewPerson(t, db.Pool)}
	touch := func(tx pgx.Tx, person string) error {
		_, err := tx.Exec(t.Context(), `UPDATE users SET verification_level = verification_level WHERE id = $1`, person)
		return err
	}

	results := make([]error, len(people))
	attempts := make([]int, len(people))
	var holding, done sync.WaitGroup
	holding.Add(len(people))
	for i := range people {
		done.Go(func() {
			results[i] = db.InTx(t.Context(), func(tx pgx.Tx) error {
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

func TestADefectIsReportedEvenIfTheRequestIsGone(t *testing.T) {
	db := connect(t)
	move := Transition{Entity: "client", ID: seededClient, Trigger: "ACTIVATE_CLIENT",
		Actor: Actor{ID: "a1000000-0000-4000-8000-000000000004", Subrole: "ADMIN_RISK"}}
	for code, want := range map[string]int{
		"ERR_GUARD_EDGE_DISABLED": 1, "ERR_GUARD_UNKNOWN_PREDICATE": 1, "ERR_GUARD_INVALID_INPUT": 1, "ERR_GUARD_EVALUATION_FAILED": 1,
		"ERR_GUARD_NOT_SATISFIED": 0, "ERR_CLIENT_KYB_REQUIRED": 0,
	} {
		request, leave := context.WithCancel(t.Context())
		leave()
		move.TraceID = dbtest.UUID(t, db.Pool)
		db.ReportDefect(request, &Error{Code: code}, move)
		if got := dbtest.Count(t, `SELECT count(*) FROM audit_events WHERE trace_id = $1 AND entity_type = $2 AND entity_id = $3`,
			move.TraceID, move.Entity, move.ID); got != want {
			t.Errorf("%s: %d audit events, want %d", code, got, want)
		}
	}
}

func TestOnlyWhatTheDatabaseDidNotAnswerIsLost(t *testing.T) {
	for _, test := range []struct {
		err  error
		want bool
	}{
		{nil, false},
		{&Error{Code: "ERR_OPER_STATE"}, false},
		{fmt.Errorf("complete: %w", &pgconn.PgError{Code: "23514"}), false},
		{fmt.Errorf("complete: %w", &pgconn.PgError{Code: "08006"}), true},
		{&pgconn.PgError{Code: "XX000"}, true},
		{io.ErrUnexpectedEOF, true},
		{fmt.Errorf("complete: %w", context.DeadlineExceeded), true},
	} {
		if got := IsLost(test.err); got != test.want {
			t.Errorf("IsLost(%v) = %t", test.err, got)
		}
	}
}

func TestWhatTheDatabaseCouldNotDoIsNotWhatItRefused(t *testing.T) {
	for _, test := range []struct {
		err  error
		want bool
	}{
		{nil, false},
		{&Error{Code: "ERR_OPER_ARGUMENT"}, false},
		{&pgconn.PgError{Code: "23514"}, false},
		{&pgconn.PgError{Code: "42501"}, false},
		{&pgconn.PgError{}, false},
		{io.ErrUnexpectedEOF, true},
		{&pgconn.PgError{Code: "40P01"}, true},
		{&pgconn.PgError{Code: "53300"}, true},
		{&pgconn.PgError{Code: "55P03"}, true},
		{fmt.Errorf("complete: %w", &pgconn.PgError{Code: "57014"}), true},
		{&pgconn.PgError{Code: "58030"}, true},
	} {
		if got := CouldNot(test.err); got != test.want {
			t.Errorf("CouldNot(%v) = %t", test.err, got)
		}
	}
}

func TestCodedOnlyTranslatesDeliberateRejections(t *testing.T) {
	db := &DB{Uniques: map[string]string{"ux_known": "ERR_KNOWN"}}
	for _, test := range []struct {
		raised pgconn.PgError
		want   string
	}{
		{pgconn.PgError{Code: "P0001", Message: "ERR_RBAC_FORBIDDEN: detalle"}, "ERR_RBAC_FORBIDDEN"},
		{pgconn.PgError{Code: "LBG01", Message: "ERR_GUARD_NOT_SATISFIED: detalle"}, "ERR_GUARD_NOT_SATISFIED"},
		{pgconn.PgError{Code: "23505", ConstraintName: "ux_known"}, "ERR_KNOWN"},
		{pgconn.PgError{Code: "23505", ConstraintName: "clients_pkey"}, ""},
		{pgconn.PgError{Code: "P0001", Message: "sin código"}, ""},
		{pgconn.PgError{Code: "42501", Message: "ERR_PARECE: no lo es"}, ""},
	} {
		var rejection *Error
		got := ""
		if errors.As(db.coded(&test.raised), &rejection) {
			got = rejection.Code
		}
		if got != test.want {
			t.Errorf("coded(%s %q) = %q, want %q", test.raised.Code, test.raised.Message, got, test.want)
		}
	}
}
