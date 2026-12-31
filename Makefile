# MVP1. The database schema is not in this repository: see local/stack.py.
.PHONY: local e2e sandbox-db check check-local check-go check-web

# Database, seed, API and web in the foreground, at http://localhost:3000/organizadores
local:
	@exec python3 local/stack.py up

# The browser scenario, on a stack of its own. One test: make e2e ARGS="-g Risk"
e2e:
	@python3 local/stack.py e2e $(ARGS)

# Copies the seeded database to the Supabase project of the test environment: see local/sandbox_db.py.
sandbox-db:
	@exec python3 local/sandbox_db.py

check: check-local check-go check-web

check-local:
	cd local && python3 -m unittest test_stack test_sandbox_db

check-go:
	cd backend && go build ./... && go vet ./...
	python3 local/stack.py db -- go test -count=1 -race ./...

# build goes before typecheck: Next.js generates the route types while building. Those of earlier
# builds may name pages that are gone.
check-web:
	rm -rf .next/types .next/dev/types .next-local/types .next-local/dev/types
	npm run build
	npm run typecheck
	npm run lint
	npm test
