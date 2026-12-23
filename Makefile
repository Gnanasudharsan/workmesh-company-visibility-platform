SHELL := /bin/bash
PNPM := corepack pnpm
COMPOSE := docker compose --env-file .env

.PHONY: docs-check loadtest help setup env install up down dev seed migrate test test-core test-api test-web lint typecheck build ports-free e2e-build e2e screenshots demo clean-db logs

help: ## List available commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

env:
	@test -f .env || (cp .env.example .env && echo "Created .env from .env.example")

install:
	$(PNPM) install

setup: env install up migrate seed ## One-time setup: env file, deps, containers, schema, demo data
	@echo "Setup complete. Run 'make dev' and open http://localhost:3002"

up: env ## Start PostgreSQL and Redis containers
	$(COMPOSE) up -d --wait

down: ## Stop containers (data volumes are kept)
	$(COMPOSE) down

logs: ## Tail container logs
	$(COMPOSE) logs -f --tail=100

migrate: ## Apply database migrations
	$(PNPM) --filter @workmesh/api exec prisma migrate deploy

seed: ## Load the synthetic demo companies (Northstar Labs + Meridian Systems)
	$(PNPM) --filter @workmesh/core build
	$(PNPM) --filter @workmesh/api run seed

dev: up ## Run core watcher, API (8020) and web (3002) in development mode
	$(PNPM) --filter @workmesh/core build
	$(PNPM) --parallel --filter @workmesh/core --filter @workmesh/api --filter @workmesh/web run dev

test: test-core test-api test-web ## Run all unit + integration tests

test-core:
	$(PNPM) --filter @workmesh/core test

test-api: up
	$(PNPM) --filter @workmesh/core build
	$(PNPM) --filter @workmesh/api run test

test-web:
	$(PNPM) --filter @workmesh/web test

lint: ## Lint all packages
	$(PNPM) --filter @workmesh/core build
	$(PNPM) -r run lint

typecheck: ## Type-check all packages
	$(PNPM) --filter @workmesh/core build
	$(PNPM) -r run typecheck

build: ## Production build of all packages
	$(PNPM) -r --workspace-concurrency=1 run build

# Playwright starts the API from apps/api/dist (and, with CI set, the web app from its .next build), so both
# are rebuilt first: a stale build can't be tested. Locally the web app runs `next dev` from source.
e2e-build:
	$(PNPM) --filter @workmesh/core build
	$(PNPM) --filter @workmesh/api build
	@if [ -n "$$CI" ]; then $(PNPM) --filter @workmesh/web build; fi

# Locally Playwright starts its own API (8020) and web app (3002), so both ports must be free: a server
# that is already running could be a stale build. Fails fast and names the process. Skipped in CI.
E2E_PORTS ?= 8020 3002
ports-free:
	@if [ -z "$$CI" ]; then \
	  if ! command -v lsof >/dev/null 2>&1; then echo "ports-free: lsof not found; can't check ports $(E2E_PORTS)." >&2; exit 1; fi; \
	  for port in $(E2E_PORTS); do \
	    line=$$(lsof -nP -iTCP:$$port -sTCP:LISTEN 2>/dev/null | awk 'NR==2 {print $$1, $$2}'); \
	    if [ -n "$$line" ]; then \
	      name=$${line% *}; pid=$${line#* }; \
	      echo "✖ Port $$port is already in use by $$name (PID $$pid)." >&2; \
	      echo "  make e2e and make screenshots start their own API (8020) and web app (3002) from fresh builds," >&2; \
	      echo "  so nothing else may be listening there. Stop it with:  kill $$pid" >&2; \
	      echo "  (or stop 'make dev' / your preview server), then run the command again." >&2; \
	      exit 1; \
	    fi; \
	  done; \
	fi

e2e: ports-free up e2e-build ## Run Playwright critical-journey tests against a freshly seeded stack (rebuilds first)
	$(PNPM) --filter @workmesh/web run e2e

screenshots: ports-free up e2e-build ## Capture real application screenshots into docs/screenshots (rebuilds first)
	$(PNPM) --filter @workmesh/web run screenshots

demo: setup ## Set up everything and start the app with demo data
	@echo "Demo credentials are in .demo-credentials.json (git-ignored)."
	$(MAKE) dev

clean-db: ## Drop and recreate the local database (destroys local data)
	$(PNPM) --filter @workmesh/api exec prisma migrate reset --force --skip-seed

docs-check: ## Validate every Mermaid diagram in README.md and docs/
	node scripts/validate-mermaid.mjs

loadtest: ## Measure API latency against a running, seeded API
	$(PNPM) --filter @workmesh/api run loadtest
