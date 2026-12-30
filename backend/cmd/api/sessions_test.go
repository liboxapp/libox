package main

import (
	"context"
	"testing"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

func TestMemorySessions(t *testing.T) {
	const rosa, carmen = "a1000000-0000-4000-8000-000000000001", "a1000000-0000-4000-8000-000000000003"
	subrole := "ADMIN_COMPLIANCE"
	ctx := context.Background()
	sessions := newMemorySessions([]localenv.Person{{ID: rosa}, {ID: carmen, Subrole: &subrole}})

	owner, staff := auth.Token{Subject: rosa, SessionID: "one", AAL: auth.AAL1}, auth.Token{Subject: carmen, SessionID: "two", AAL: auth.AAL1}
	if _, err := sessions.Check(ctx, "", owner, false); !store.HasCode(err, auth.CodeExpired) {
		t.Errorf("a session that nobody opened: %v", err)
	}
	for _, token := range []auth.Token{owner, staff} {
		if err := sessions.Open(ctx, "", token); err != nil {
			t.Fatal(err)
		}
	}
	if got, err := sessions.Check(ctx, "", owner, false); err != nil || got != (auth.Session{Actor: store.Actor{ID: rosa}}) {
		t.Errorf("the owner: %+v, %v", got, err)
	}
	if got, _ := sessions.Check(ctx, "", staff, false); !got.NeedsCode {
		t.Error("the staff came in with a password only")
	}
	staff.AAL = auth.AAL2
	if got, _ := sessions.Check(ctx, "", staff, false); got != (auth.Session{Actor: store.Actor{ID: carmen, Subrole: subrole}}) {
		t.Errorf("the staff: %+v", got)
	}
	if _, err := sessions.Check(ctx, "", auth.Token{Subject: carmen, SessionID: "one", AAL: auth.AAL2}, false); err == nil {
		t.Error("somebody used the session of another")
	}
	sessions.Close(ctx, "", "one", "LOGOUT")
	if _, err := sessions.Check(ctx, "", owner, false); !store.HasCode(err, auth.CodeExpired) {
		t.Errorf("a closed session: %v", err)
	}
	if err := sessions.Open(ctx, "", auth.Token{Subject: "nobody", SessionID: "three"}); err == nil {
		t.Error("a stranger opened a session")
	}
}
