// Package dbtest gives the tests the seeded database: `make check-go` starts one and sets the variable.
package dbtest

import (
	"crypto/sha256"
	"encoding/hex"
	"net/url"
	"os"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const databaseVariable = "LIBOX_TEST_DATABASE_URL"

// Open connects as the service does. Without a database, it skips the test.
func Open(t *testing.T) *pgxpool.Pool {
	t.Helper()
	return open(t, address(t))
}

func address(t *testing.T) string {
	t.Helper()
	address := os.Getenv(databaseVariable)
	if address == "" {
		t.Skipf("%s is not set: run `make check-go`", databaseVariable)
	}
	return address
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

// AsOwner scans one row into the given pointers. It only looks: transitions, events, audit, raffles
// and money cannot be read as libox_app.
func AsOwner(t *testing.T, query string, args []any, into ...any) {
	t.Helper()
	err := pgx.BeginTxFunc(t.Context(), asOwner(t), pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), query, args...).Scan(into...)
	})
	if err != nil {
		t.Fatal(err)
	}
}

func asOwner(t *testing.T) *pgxpool.Pool {
	t.Helper()
	owner, err := url.Parse(address(t))
	if err != nil {
		t.Fatal(err)
	}
	owner.User = url.User("postgres")
	return open(t, owner.String())
}

// AMinuteLater lets somebody sign up again with that email or that phone, as if a minute had gone by. It
// is the only thing that a test writes as the owner, with a function of local/seed_market.sql.
func AMinuteLater(t *testing.T, emailHash, phoneHash string) {
	t.Helper()
	if _, err := asOwner(t).Exec(t.Context(), "SELECT local_owner.a_minute_later($1, $2)", emailHash, phoneHash); err != nil {
		t.Fatal(err)
	}
}

// Count is AsOwner for one number.
func Count(t *testing.T, query string, args ...any) int {
	t.Helper()
	var count int
	AsOwner(t, query, args, &count)
	return count
}

// UUID returns a new one.
func UUID(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	if err := pool.QueryRow(t.Context(), "SELECT gen_random_uuid()::text").Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// NewPerson writes an account and its device, and returns its id.
func NewPerson(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	id, _ := NewAccount(t, pool)
	return id
}

// NewAccount writes an account and its device the way local/seed.sql does, except that the sign-in
// provider knows it by another id. It returns both.
func NewAccount(t *testing.T, pool *pgxpool.Pool) (id, subject string) {
	t.Helper()
	id, subject = UUID(t, pool), UUID(t, pool)
	err := pgx.BeginFunc(t.Context(), pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(t.Context(), "SET LOCAL ROLE libox_app"); err != nil {
			return err
		}
		if _, err := tx.Exec(t.Context(), `INSERT INTO users (id, market_code, status, email_enc, email_hash, email_verified_at, phone_enc, phone_hash,
		    birth_date_enc, auth_issuer, auth_subject, document_type, document_number_hash)
		  VALUES ($1::text::uuid, 'PE', 'ACTIVE', '\x00', $2, now(), '\x00', $3, '\x00', 'https://auth.libox.test', $5, 'DNI', $4)`,
			id, SHA256("email:"+id), SHA256("phone:"+id), SHA256("document:"+id), subject); err != nil {
			return err
		}
		_, err := tx.Exec(t.Context(), `INSERT INTO devices (id, fingerprint, fingerprint_basis) VALUES ($1, $2, 'INSTALL_ID')`,
			id, SHA256("device:"+id))
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return id, subject
}

// SHA256 is the hash of a text, as the database writes them.
func SHA256(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}
