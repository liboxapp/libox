package localauth

import (
	"bytes"
	"slices"
	"testing"
	"time"

	"github.com/liboxapp/libox/backend/internal/dbtest"
)

func TestTheTableKeepsAnAccountAsItIs(t *testing.T) {
	pool := dbtest.Open(t)
	table := NewPostgres(pool)
	id := dbtest.UUID(t, pool)
	find := func() *Registered {
		t.Helper()
		all, err := table.Load()
		if err != nil {
			t.Fatal(err)
		}
		if i := slices.IndexFunc(all, func(one Registered) bool { return one.ID == id }); i >= 0 {
			return &all[i]
		}
		return nil
	}
	at := time.Date(2027, 1, 1, 15, 0, 0, 0, time.UTC)
	created := Registered{ID: id, Email: id + "@libox.test", PasswordHash: []byte{1, 0, 2}}
	asked, confirmed := created, created
	asked.SentAt = at
	confirmed.ConfirmedAt = at.Add(time.Minute)
	for name, want := range map[string]Registered{"created": created, "asked for a code": asked, "confirmed": confirmed} {
		if err := table.Save(want); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		got := find()
		if got == nil || got.Email != want.Email || !bytes.Equal(got.PasswordHash, want.PasswordHash) ||
			!got.SentAt.Equal(want.SentAt) || !got.ConfirmedAt.Equal(want.ConfirmedAt) {
			t.Errorf("%s: it keeps %+v, want %+v", name, got, want)
		}
	}
	for range 2 {
		if err := table.Delete(id); err != nil {
			t.Fatal(err)
		}
	}
	if got := find(); got != nil {
		t.Errorf("deleted, and it keeps %+v", got)
	}
}
