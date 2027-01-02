package localauth

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// storeTimeout is less than what the service waits for this provider.
const storeTimeout = 5 * time.Second

// Postgres keeps the accounts in local_auth.accounts, a table of local/seed.sql that only this provider
// uses. In production there is none: Supabase Auth has its own.
type Postgres struct{ pool *pgxpool.Pool }

var _ Store = (*Postgres)(nil)

// NewPostgres expects a pool that enters as the service does.
func NewPostgres(pool *pgxpool.Pool) *Postgres { return &Postgres{pool} }

// Load implements Store.
func (p *Postgres) Load() ([]Registered, error) {
	ctx, cancel := context.WithTimeout(context.Background(), storeTimeout)
	defer cancel()
	rows, err := p.pool.Query(ctx, "SELECT id::text, email, password_hash, sent_at, confirmed_at FROM local_auth.accounts")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Registered, error) {
		var one Registered
		var sent, confirmed *time.Time
		err := row.Scan(&one.ID, &one.Email, &one.PasswordHash, &sent, &confirmed)
		if sent != nil {
			one.SentAt = *sent
		}
		if confirmed != nil {
			one.ConfirmedAt = *confirmed
		}
		return one, err
	})
}

// Save implements Store.
func (p *Postgres) Save(one Registered) error {
	return p.exec(`INSERT INTO local_auth.accounts (id, email, password_hash, sent_at, confirmed_at) VALUES ($1, $2, $3, $4, $5)
	    ON CONFLICT (id) DO UPDATE SET email = excluded.email, password_hash = excluded.password_hash,
	      sent_at = excluded.sent_at, confirmed_at = excluded.confirmed_at`,
		one.ID, one.Email, one.PasswordHash, nullIfZero(one.SentAt), nullIfZero(one.ConfirmedAt))
}

// Delete implements Store.
func (p *Postgres) Delete(id string) error {
	return p.exec("DELETE FROM local_auth.accounts WHERE id = $1", id)
}

func (p *Postgres) exec(query string, args ...any) error {
	ctx, cancel := context.WithTimeout(context.Background(), storeTimeout)
	defer cancel()
	_, err := p.pool.Exec(ctx, query, args...)
	return err
}

func nullIfZero(at time.Time) *time.Time {
	if at.IsZero() {
		return nil
	}
	return &at
}
