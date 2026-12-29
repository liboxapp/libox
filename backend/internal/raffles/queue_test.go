package raffles

import (
	"testing"
	"time"
)

// waiting reads the whole queue of somebody, by the smallest pages. Other tests leave raffles in it,
// so nothing is said of how many there are.
func (f fixture) waiting(actor Actor) map[string]Waiting {
	f.t.Helper()
	found := map[string]Waiting{}
	page := PositionPage{Limit: 1}
	for {
		listed := must[[]Waiting](f)(f.Waiting(f.t.Context(), actor, page))
		if len(listed) == 0 {
			return found
		}
		last := listed[len(listed)-1]
		if _, again := found[last.ID]; again || page.After != nil && last.Since.Before(page.After.At) {
			f.t.Fatalf("after %+v comes %+v", page.After, last)
		}
		found[last.ID], page.After = last, &Position{last.Since, last.ID}
	}
}

// Every step is seen by who can take it, and by the ones who only watch.
func TestARaffleWaitsForWhoeverReviewsIt(t *testing.T) {
	f := connect(t)
	s := f.newDraft()
	id := s.created.RaffleID
	reviewers := map[string]Actor{"valuator": valuator, "legal": legal, "moderator": moderator, "super": super}
	wantSeen := func(status string, names ...string) {
		t.Helper()
		seen := map[string]bool{}
		for _, name := range names {
			seen[name] = true
		}
		for name, actor := range reviewers {
			got, isListed := f.waiting(actor)[id]
			if isListed != seen[name] {
				t.Errorf("%s: the %s sees it: %t", status, name, isListed)
			}
			if !isListed {
				continue
			}
			want := Waiting{ID: id, Code: s.created.Code, Title: s.draft.Title, Status: status, Market: "PE", ClientID: s.clientID, ClientName: "Rifas de prueba", TotalTickets: 100, Since: got.Since}
			if got != want || time.Since(got.Since) > time.Minute {
				t.Errorf("%s: the %s reads\n%+v, want\n%+v", status, name, got, want)
			}
		}
	}

	wantSeen("DRAFT")
	must[string](f)(f.DraftTerms(t.Context(), s.owner, id, terms, template))
	must[Moved](f)(f.Move(t.Context(), s.owner, s.trace, id, Submit, ""))
	wantSeen("PENDING_VALUATION", "valuator", "legal", "super")

	valuation := must[Valuation](f)(f.OpenValuation(t.Context(), valuator, s.trace, s.created.PrizeID))
	for shop := range 2 {
		must[string](f)(f.AddReference(t.Context(), valuator, valuation.ID, f.reference(shop, 50000)))
	}
	s.decision = must[Decision](f)(f.ApproveValuation(t.Context(), valuator, valuation.ID, 50000, reason))
	must[Moved](f)(f.Move(t.Context(), valuator, s.trace, id, PassValuation, ""))
	wantSeen("PENDING_LEGAL", "legal", "super")

	must[Moved](f)(f.Move(t.Context(), legal, s.trace, id, PassLegalGate, ""))
	wantSeen("PENDING_APPROVAL", "moderator", "super")

	must[string](f)(f.Accept(t.Context(), s.owner, s.trace, f.affidavit(s)))
	must[Moved](f)(f.Publish(t.Context(), moderator, s.trace, id, &Terms{terms, *s.decision.Minimum}, ""))
	wantSeen("ACTIVE")
}

func TestOnlyTheStaffReadsTheLegalNameOfAnOrganizerWithoutATradeName(t *testing.T) {
	f := connect(t)
	f.tradeName = nil
	id := f.newValuation().created.RaffleID
	if waiting, isListed := f.waiting(valuator)[id]; !isListed || waiting.ClientName != "Persona de prueba" {
		t.Errorf("the queue reads %+v", waiting)
	}
	id = f.newPublished().created.RaffleID
	if organizer := must[Published](f)(f.Published(t.Context(), id)).Organizer; organizer != nil {
		t.Errorf("its page says that %q organizes it", *organizer)
	}
	if listed, isListed := f.onSale()[id]; !isListed || listed.Organizer != nil {
		t.Errorf("the catalog reads %+v", listed)
	}
}

func TestTheQueueIsOnlyForWhoeverReviews(t *testing.T) {
	f := connect(t)
	owner, _ := f.newOrganizer()
	for name, actor := range map[string]Actor{
		"an owner": owner, "compliance": compliance, "risk": risk, "somebody who says they are of legal": {ID: valuator.ID, Subrole: legal.Subrole},
	} {
		_, err := f.Waiting(t.Context(), actor, PositionPage{Limit: 20})
		if err == nil {
			t.Errorf("%s reads the queue", name)
		}
		f.wantCode(err, "ERR_RBAC_FORBIDDEN")
	}
}
