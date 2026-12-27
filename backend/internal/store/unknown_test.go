package store

import (
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

// The id of the caller is a rejection. A row that the service had to have written is a defect.
func TestOnlyTheIDOfTheCallerIsNotFound(t *testing.T) {
	broken := func(constraint string) error {
		return &pgconn.PgError{Code: "23503", ConstraintName: constraint}
	}
	if err := OrUnknownID(broken("fk_theirs"), "fk_theirs"); !HasCode(err, CodeNotFound) {
		t.Errorf("their id: %v", err)
	}
	if err := OrUnknownID(broken("fk_ours"), "fk_theirs"); HasCode(err, CodeNotFound) || err == nil {
		t.Errorf("our row: %v", err)
	}
	if err := OrUnknownID(nil, "fk_theirs"); err != nil {
		t.Errorf("no error: %v", err)
	}
}
