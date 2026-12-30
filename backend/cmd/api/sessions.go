package main

import (
	"context"
	"sync"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

// memorySessions stands in for the operations on sessions that the database does not have yet: it
// goes away with them. It forgets everything when the service stops, and knows neither idle time nor
// accounts that are suspended.
type memorySessions struct {
	people []localenv.Person

	mu   sync.Mutex
	open map[string]string // subject by session
}

func newMemorySessions(people []localenv.Person) *memorySessions {
	return &memorySessions{people: people, open: map[string]string{}}
}

func (m *memorySessions) Open(_ context.Context, _ string, token auth.Token) error {
	if _, known := m.actor(token.Subject); !known {
		return &store.Error{Code: auth.CodeExpired}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.open[token.SessionID] = token.Subject
	return nil
}

func (m *memorySessions) Check(_ context.Context, _ string, token auth.Token, _ bool) (auth.Session, error) {
	m.mu.Lock()
	subject, open := m.open[token.SessionID]
	m.mu.Unlock()
	actor, known := m.actor(token.Subject)
	if !open || !known || subject != token.Subject {
		return auth.Session{}, &store.Error{Code: auth.CodeExpired}
	}
	return auth.Session{Actor: actor, NeedsCode: actor.IsStaff() && token.AAL != auth.AAL2}, nil
}

func (m *memorySessions) Close(_ context.Context, _, sessionID, _ string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.open, sessionID)
	return nil
}

func (m *memorySessions) actor(id string) (store.Actor, bool) {
	for _, person := range m.people {
		if person.ID != id {
			continue
		}
		actor := store.Actor{ID: id}
		if person.Subrole != nil {
			actor.Subrole = *person.Subrole
		}
		return actor, true
	}
	return store.Actor{}, false
}
