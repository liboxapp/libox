// Package store is what every aggregate shares to talk to the database: one transaction as
// libox_app, its rejections as stable codes and the report of a broken state machine.
package store

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// Market is the only market of MVP1.
	Market = "PE"

	CodeNotFound  = "ERR_RESOURCE_NOT_FOUND"
	CodeForbidden = "ERR_RBAC_FORBIDDEN"

	maxAttempts   = 3
	reportTimeout = 5 * time.Second

	sqlStateRaised = "P0001"
	sqlStateGuard  = "LBG01"
	sqlStateUnique = "23505"
	sqlStateNoRow  = "23503"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$`)

// IsUUID reports whether the text can be an id of the database.
func IsUUID(text string) bool { return uuidPattern.MatchString(text) }

// NewID is a random id.
func NewID() string {
	var b [16]byte
	rand.Read(b[:]) // never fails: it aborts the program instead
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:])
}

var codePattern = regexp.MustCompile(`^ERR_[A-Z0-9_]+`)

// passing are the failures that the same transaction, run again, can get past.
var passing = map[string]bool{
	"40P01": true, // deadlock
	"55P03": true, // a lock did not come in time
	"40001": true, // serialization
}

// systemDefects are the rejections that mean the state machine is wrong, not the request.
var systemDefects = map[string]bool{
	"ERR_GUARD_EDGE_DISABLED":     true,
	"ERR_GUARD_UNKNOWN_PREDICATE": true,
	"ERR_GUARD_INVALID_INPUT":     true,
	"ERR_GUARD_EVALUATION_FAILED": true,
}

// Actor is the person who acts. Subrole is empty for anybody who does not work at Libox.
type Actor struct {
	ID      string
	Subrole string
}

// IsStaff reports whether the actor works at Libox.
func (a Actor) IsStaff() bool { return a.Subrole != "" }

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

// HasCode reports whether err is a rejection with that code.
func HasCode(err error, code string) bool {
	var rejection *Error
	return errors.As(err, &rejection) && rejection.Code == code
}

// IsLost reports whether err leaves in doubt if the database did what it was asked. An error that
// PostgreSQL itself gives, with a code of ours or without it, means that it did nothing. Those of the
// classes 08 and XX may come from a pooler that lost it, which does not know either.
func IsLost(err error) bool {
	var rejection *Error
	if err == nil || errors.As(err, &rejection) {
		return false
	}
	var raised *pgconn.PgError
	return !errors.As(err, &raised) || strings.HasPrefix(raised.Code, "08") || strings.HasPrefix(raised.Code, "XX")
}

// unable are the classes of SQLSTATE that say that the database could not do it now: a transaction undone,
// no resources, a lock or a time that ran out, somebody stopping it, and its disk.
var unable = map[string]bool{"40": true, "53": true, "55": true, "57": true, "58": true}

// CouldNot reports whether the same call, asked again, may go well: the database did not say that it was
// wrong. Any other error is its answer, and it will be the same one.
func CouldNot(err error) bool {
	if IsLost(err) {
		return true
	}
	var rejection *Error
	var raised *pgconn.PgError
	return !errors.As(err, &rejection) && errors.As(err, &raised) && len(raised.Code) == 5 && unable[raised.Code[:2]]
}

// OrNotFound translates a query that found no row.
func OrNotFound(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return &Error{Code: CodeNotFound}
	}
	return err
}

// OrUnknownID translates an operation that was given the id of something that does not exist. The
// foreign key is the one over the id that comes from the caller: breaking another is a defect.
func OrUnknownID(err error, foreignKey string) error {
	var raised *pgconn.PgError
	if errors.As(err, &raised) && raised.Code == sqlStateNoRow && raised.ConstraintName == foreignKey {
		return &Error{Code: CodeNotFound, Cause: err}
	}
	return err
}

// NullIfEmpty is how an optional text reaches the database.
func NullIfEmpty(text string) *string {
	if text == "" {
		return nil
	}
	return &text
}

// DB runs transactions as libox_app. Uniques gives a code to the unique constraints that a person
// can break, by constraint name. Drawn are the ones over a value that the database draws at random:
// another run draws another.
type DB struct {
	Pool    *pgxpool.Pool
	Logger  *slog.Logger
	Uniques map[string]string
	Drawn   map[string]bool
}

func (db *DB) repeatable(raised *pgconn.PgError) bool {
	return passing[raised.Code] || raised.Code == sqlStateUnique && db.Drawn[raised.ConstraintName]
}

// InTx runs work in one transaction as libox_app. A deadlock undoes all of it, so all of it is
// repeated: work must leave nothing behind outside the database that a second run would spoil.
func (db *DB) InTx(ctx context.Context, work func(pgx.Tx) error) error {
	var err error
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		err = pgx.BeginTxFunc(ctx, db.Pool, pgx.TxOptions{IsoLevel: pgx.ReadCommitted}, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SET LOCAL ROLE libox_app"); err != nil {
				return err
			}
			return work(tx)
		})
		var raised *pgconn.PgError
		if !errors.As(err, &raised) || !db.repeatable(raised) {
			break
		}
		db.Logger.Warn("transaction undone by the database", "attempt", attempt, "sqlstate", raised.Code)
	}
	return db.coded(err)
}

// coded turns what the database rejected on purpose into an *Error. The rest stays as it is.
func (db *DB) coded(err error) error {
	var raised *pgconn.PgError
	if !errors.As(err, &raised) {
		return err
	}
	switch raised.Code {
	case sqlStateRaised, sqlStateGuard:
		if code := codePattern.FindString(raised.Message); code != "" {
			return &Error{Code: code, Cause: err}
		}
	case sqlStateUnique:
		if code := db.Uniques[raised.ConstraintName]; code != "" {
			return &Error{Code: code, Cause: err}
		}
	}
	return err
}

// Transition is one move of the state machine, for its report.
type Transition struct {
	Entity  string
	ID      string
	Trigger string
	Actor   Actor
	TraceID string
}

// ReportDefect leaves a trace of a rejection that means the state machine itself is at fault, and
// does nothing with an ordinary one. It needs a transaction of its own, because the one that failed
// is undone. The request may be gone by now, and the defect is written anyway.
func (db *DB) ReportDefect(ctx context.Context, rejection error, move Transition) {
	var defect *Error
	if !errors.As(rejection, &defect) || !systemDefects[defect.Code] {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), reportTimeout)
	defer cancel()
	err := db.InTx(ctx, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `SELECT fsm_report_defect($1, $2, $3, $4, $5, $1, $6, $7, $8)`,
			defect.Code, move.Entity, move.ID, move.Trigger, Market, move.Actor.ID, NullIfEmpty(move.Actor.Subrole), move.TraceID)
		return err
	})
	if err != nil {
		db.Logger.Error("defect not reported", "trace_id", move.TraceID, "code", defect.Code, "cause", err.Error())
	}
}
