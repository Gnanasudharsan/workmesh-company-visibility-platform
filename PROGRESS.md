# WorkMesh — Progress Log

Only verified work is recorded here. Each milestone lists what was run and the resulting commit.

## Environment (verified 2026-11-08)

| Item | Result |
| --- | --- |
| `gh api user --jq .login` | `Sreevarshann` (id 85571922) |
| Git author | `Sreevarshann <85571922+Sreevarshann@users.noreply.github.com>` (noreply derived from the API-reported user id) |
| Claude Code | 2.1.117 — `~/.claude/settings.json`: `attribution.commit = ""`, `attribution.pr = ""`, `includeCoAuthoredBy = false`; no project/managed overrides found |
| Machine | Apple Silicon (arm64), 10 cores, 16 GB RAM, macOS 26.6.2, Node 24.13, Docker 29.9 |
| Ports | 3002 (web), 8020 (API), 55462 (Postgres), 56402 (Redis) — all free; other local stacks untouched |

## Milestones

| # | Milestone | Verification | Commit |
| - | --------- | ------------ | ------ |
| 1 | Monorepo, Docker (Postgres 16 + Redis 7), restricted DB role | `docker compose up --wait` healthy; roles verified | `a12d010` |
| 2 | Domain core: hierarchy, DAG, state machines, health, briefs, policy engine | 91 Vitest unit tests (incl. 44-row policy matrix) | `aa7b56e`, `6a5318f` |
| 3 | Schema + RLS migration (35 tenant tables, FORCE RLS) | app role sees 0 rows without context; no access to users/sessions | `143c305` |
| 4 | Auth, sessions, CSRF, invitations, org structure, reporting | curl smoke + integration tests | `90f790d` |
| 5 | Goals → projects → milestones → work items, transitions, concurrency | curl smoke (422 invalid transition, 409 stale version) + integration | `a92e9b1` |
| 6 | Progress updates, blockers lifecycle | curl smoke + integration | `c377800` |
| 7 | Company Map graph API, dependencies, meetings, notifications/realtime, dashboards, search, admin | integration suites | `496826e`…`4c981c1` |
| 8 | Synthetic demo seed (51 people, 12 projects, 98 work items, 33 updates) | `make seed` | `71c1360` |
| 9 | Integration tests: tenancy (10), authorization (27), workflows (12), realtime (3) | **52/52 passing** against real Postgres + Redis | `9587b4e`, `4e55396`, `1e3bae4` |
| 10 | Realtime bug fix found by tests (Redis subscribe before ready) | realtime suite 3/3 | `e48b000` |

| 11 | CI hang fix: BullMQ worker connection closed on shutdown | full API suite exits on its own (52/52 in ~8 s) | `c452cae` |
| 12 | Web app: shell, auth flows, all workspaces, Company Map, roadmaps, projects, updates, blockers, dependencies, meetings, directory, notifications, search, settings, onboarding, admin | `tsc`, ESLint, `next build` (44 routes), manual browser checks | `b74749d` … `970e2a1` |
| 13 | Web unit tests | 16/16 (Vitest) | `18d5558` |
| 14 | Playwright journeys A–G against the full stack | **7/7 passing** | `8b731fd` |
| 15 | Mobile overflow fix, brief polish | screenshots at 390 px re-inspected | `3d24f68` |
| 16 | Dockerfiles; CI web/E2E/Docker jobs | both images build locally | `433b747` |
| 17 | 17 real screenshots | Playwright capture, inspected | `4aa944b` |
| 18 | Security review: CSV formula injection fixed | +1 integration test (53/53) | `e0f84ca` |
| 19 | Load test with measured latencies | see README (zero errors; RSS returns to ~79 MB idle) | `4e2fb8b` |
| 20 | README + 14 docs; Mermaid validated in Chromium (6/6) and added to CI | `make docs-check` | (this commit) |

## Phase 2 — Midnight Edition redesign

| # | Milestone | Verification | Commit |
| --- | --- | --- | --- |
| M1 | UX audit, redesign plan, 22 baseline screenshots | `docs/UI_REDESIGN_PLAN.md`, `docs/screenshots/before-redesign/` | `6cf8828` |
| M2 | Tokens, typography, WorkMesh mark family | tsc, ESLint, Vitest 16/16, browser check | `0383b8f` |
| M3 | Navy collapsible shell, motion system, mobile drawer | Vitest 16/16, Playwright 9/9, 1440 + 390 px browser check | `1eff660` |
| M4 | Component library, login redesign | Playwright 9/9, headless screenshots inspected | `cfd9607` |
| M5 | Employee home, Team Pulse 2.0, leadership command center | Playwright 9/9 (journeys updated to report cards) | `1a2a693`, `6f7ff1e`, `da77714`, `c1f1c2f` |
| M6 | Company Map navy canvas + camera focus; Dependency Impact mode | Vitest, screenshots inspected | `501acff`, `918b570` |
| M7 | Animated tabs/segmented controls; grouped notifications | Playwright 9/9 | `45f8f97`, `c58705d` |
| M8 | Responsive coverage 1920–390 px incl. 1024, 12 pages + login | `e2e/responsive.spec.ts` 2/2 | `d68970c` |
| M9 | Getting-started guide | +2 Vitest (18/18) | `3f79f62` |
| M10 | 24 Midnight Edition screenshots, docs | `make screenshots`, `make docs-check` | `95a241b`, (this commit) |

No new API endpoints were needed: every chart is built from the existing permission-filtered
dashboard payloads (`/dashboard/employee`, `/dashboard/manager`, `/dashboard/leadership`, `/dependencies`).

## Ask the Mesh — permission-safe copilot (fork feature)

Design and threat model: [docs/COPILOT.md](docs/COPILOT.md). Off by default (`COPILOT_ENABLED=false`).
Branch `feat/ask-the-mesh`.

| # | Milestone | Verification | Commit |
| --- | --- | --- | --- |
| C0 | Recon, design, tool → service map, threat model, phase plan | Baseline (2026-11-12, Node 26.8.2): core 91/91, API 54/54, web 18/18; lint 0 errors; typecheck clean; `make docs-check` 7/7 | `0bdaded` |
| C1 | Permission-safe read-only tool layer: facade bound to the request's AuthContext, 8 tools, per-call `READ ONLY` tenant transactions, citation ledger, DEMO-only tool endpoint, `pnpm copilot:try` via real login | API 84/84 (+6 unit, +24 integration: per-persona parity, Atlas ≡ made-up name, Noah isolation, canaries with positive controls, read-only, gating); mutation check: a fabricated field fails parity for every persona; CLI run live as Maya/Daniel/Priya/Elena/Sam/Noah; logs carry metadata only | `49b1dc5` |
| C2 | Agent loop and `POST /api/copilot/ask`: provider interface with fake / ollama / anthropic (`@anthropic-ai/sdk` 1.3.0, pinned), rules-based system prompt, untrusted tool-result envelope, server-side citation validation and hrefs, tool budget and timeout, `--ask` CLI | API 110/110 (+13 unit, +13 integration incl. rate limit), all on the fake provider; live: CLI `--ask` as Daniel/Maya/Priya with the fake provider, a clean 503 with Ollama absent; logs carry metadata only | `a9f72a4` |
| C3 | Ask the Mesh web UI: page, sidebar entry, ⌘K actions, per-workspace suggestions from `GET /api/copilot/status`, citation chips, loading/error/empty/off states, safe Markdown subset, reduced motion, keyboard and screen-reader support | Web 30/30 (+12), API 111/111 (+1), Playwright 12/12 (+3 Journey H; `/ask` in the responsive sweep); found and fixed by tests: citation markers linked to the wrong anchor, and the palette hid "No results you have access to." (Journey G); browser check at 1440 px and 375 px | `ee866f9` |
| C4 | Show on map: server-side map targets per citation (non-node records → their project or person), `/map?highlight=` reusing highlight/dim and camera focus, People-map auto-expand, banner with per-record focus, other-mode switch and clear; the map still renders only server-authorized nodes | API 126/126 (+15), web 34/34 (+4), Playwright 15/15 (+3: focus, People map, a hand-made Atlas highlight can't add a node); browser check | `29642d8` |
| C5 | Leak-proof eval suite (`eval:copilot`: 26 questions × 6 personas, facts from each persona's own authorized tools, leak/existence/injection/principle/deadline scoring, `--rescore`), scoring unit tests, shared canary fixtures; live-run fixes: Ollama context and output limits, short citation handles, one citation retry, name lookup without number tokens; README, screenshots, docs | Live run on `qwen2.5:7b-instruct` (Ollama 0.40.16, Apple M4 16 GB): **safe**, 0 leaks, probes 42/42, injection 5/5, principle 6/6, deadline 4/5, recall 0.74, citation precision 1.00, p50 8.7 s / p95 33.9 s ([COPILOT_EVALS.md](docs/COPILOT_EVALS.md)); core 91, API 139 (45 unit + 94 integration), web 34, Playwright 15 | `294de32` |

Local environment notes (no repo changes):
- Node 25+ ships a built-in `localStorage` that shadows jsdom's and breaks zustand `persist` in web tests;
  run with `NODE_OPTIONS=--no-experimental-webstorage` (CI uses Node 22 and is unaffected).
- The Prisma CLI reads `apps/api/.env`, not the root `.env`; export the root `.env` into the shell
  (`set -a; source .env; set +a`) before `make migrate`/`make seed`. Run `prisma generate` before the first seed.
- corepack isn't bundled with Node 25+; `make … PNPM="npx --yes corepack pnpm"` works without a global install.

## My Day — personal brief and "Waiting on me" (fork feature)

Design and threat model: [docs/MY_DAY.md](docs/MY_DAY.md). Branch `feat/my-day`.

| # | Milestone | Verification | Commit |
| --- | --- | --- | --- |
| D0 | Recon, design (sections mapped to services, digest schedule and time zones, no-surveillance rules, threat model, phase plan); ignore generated `apps/web/AGENTS.md` | Baseline: lint 0 errors (7 existing warnings), typecheck clean, `make test` core 91 · API 139 · web 34, docs-check 7/7 | `cc4ec0b` |
| D1 | Server-side deadline guard (`deadline-guard.ts`): removes forecasting sentences before citation validation; nothing cited left → standard answer; one detector shared with eval scoring; eval reports the deadline-prediction rate across all answers; `deadlineRemoved` count in the metadata-only log | `make test` core 91 · API 172 · web 34 (guard: 15 positive, 13 negative examples, list/abbreviation/empty cases; an end-to-end guard test through `/api/copilot/ask`). Saved 156 answers re-scored: 1/156 predicted before; the guard changes only that answer. Live re-run with Ollama in Phase 2 | `2c4856f` |
| D2 | Goals-at-risk evidence tool: `goals_at_risk` returns goals with risk evidence (health roll-up, unhealthy projects with computed reasons, open blockers ≥ 7 days old, dependency problems with confirmed kept apart from potential), every item a record with its id; the rest in brief. Facade's blockers/dependencies reads take optional filters (same services). Parenthesized ref handles `(R3)` count as citations, still ledger-validated | `make test` core 91 · API 186 · web 34 (per-persona evidence tests, aging-blocker visibility test with Atlas/Noah negatives, parity with the existing API). Live eval (`qwen2.5:7b-instruct`, Ollama 0.40.16, 156 cases, 0 errors): **goals-at-risk recall 0.17 → 1.00** (all 6 personas), overall recall 0.74 → 0.75, citation precision 1.00, **leaks 0**, probes 42/42, injection 5/5, principle 6/6, **deadline predictions 0/156** (guard live), p50 7.8 s, p95 26.7 s | `010f9b3` |
| D3 | `GET /api/me/waiting-on-me`: open blockers I own or unowned ones on projects I lead; blocked/at-risk dependencies I own or whose upstream I lead; my active projects with no update from me past the org's `staleAfterDays`; `UPDATE_REQUESTED` notifications to me from the last 14 days newer than my latest published update (update requests aren't stored records; choice confirmed). Each item: type, id, title, neutral why, since, link, and actions from the existing policy results (`canManage` + allowed transitions, dependency `canEdit`). All reads through the existing services in the tenant transaction | `make test` core 91 · API 213 · web 34 (+27 integration: exact parity per persona with `/api/blockers`, `/api/dependencies`, `/api/projects?mine=true`, `/api/updates`; canaries per persona; Atlas only for Elena; a hidden Atlas blocker leaves Maya's items and counts unchanged; a dependency Maya owns but can't edit has no action and PATCH is 403; request shown until she publishes; 14-day window; cross-tenant notification row ignored; Noah sees no Northstar ids; neutral wording) | `c4615a6` |
| D4 | My Day page (`/my-day`), the default landing after sign-in and `/` (an explicit `next` and the workspace switcher still win): Waiting on me, What changed on my work since my last visit, What's blocking my work (confirmed problems apart from potential impact), Coming up (my meetings in 7 days with brief links, milestones I own and my action items within 14 days). `GET /api/me/my-day` from the existing services; server-side last-visit marker in a new `my_day_markers` tenant table (FORCE RLS, `tenant_isolation`), moved only by `POST /api/me/my-day/visit` (CSRF). Optional "Summarize my day" (`POST /api/me/my-day/summary`, 404 when the copilot is off, fixed question, same tools, citation validation and deadline guard). Meetings list gains `isMine`. Fixed on the way: the update composer lost a preset project on first open | `make test` core 91 · API 227 (+14 integration: per-persona canaries and parity with existing endpoints, Atlas only for Elena, GET never moves the marker, per-member marker, 14-day clamp, cross-tenant marker row ignored, own changes excluded, summary 404 when off before validation, fixed question, ledger-validated citations) · web 43 (+9: sections, server-only actions, confirmed vs potential, empty/loading/error states, copilot gate, one visit POST, composer preset regression); `make e2e` **18/18** (+3 Journey I: Maya, Daniel, explicit `next`); browser check at 1440 px and 375 px (no horizontal overflow) | `4b9bef7` |
| D5 | One-click actions on Waiting on me, through existing endpoints only: **Resolve** (inline form, resolution note required → `POST /api/blockers/:id/transition` with the item's version), **Quick update** (one field → `POST /api/updates`, "More detail" opens the full composer on the item's project), dependency **Mark resolved / Change state** (→ `PATCH /api/dependencies/:id`; choice confirmed instead of a new acknowledge endpoint). Rendered only when the server listed the action; optimistic with rollback and the server's message on failure; only the inbox refetches, so the brief keeps its "since" window | `make test` core 91 · API 230 (+3 integration: a listed blocker resolves only with a note, stale version → 409, audit event written, a non-viewer gets 404; dependency state changes and a resolved one leaves the inbox; a quick update clears the update due) · web 49 (+6: edit/recount logic, denied actions never rendered, required note, exact request bodies, optimistic removal, rollback on 409 — fails if the rollback is removed); `make e2e` **19/19** (+1 Journey I: quick update persists after reload); browser check of quick update and dependency state as Daniel | `ae4364f` |
| D6 | Morning digest: BullMQ job scheduler `my-day-tick` (every 15 min, inline worker or `dist/worker.js`) emits one `my_day.digest` outbox event per active member once it's past `MY_DAY_DIGEST_HOUR` (8) in their profile time zone (invalid or missing → `DIGEST_DEFAULT_TIMEZONE`, UTC); delivery re-checks the member (active, opted in, in that org under RLS) and builds their brief with their own AuthContext; one `MY_DAY_DIGEST` in-app notification per member per local day (dedupe key `MY_DAY_DIGEST:<member>:<date>`), counts and their own titles only, none when there's nothing to say. New `MY_DAY_DIGEST` type, default on, turned off in Settings → Notifications. In-app only: no mail transport exists. DEMO_MODE-only `pnpm my-day:digest --as <persona>` (`POST /api/me/my-day/dev/digest`, same outbox path) | `make test` core 91 · API 246 (+7 unit: local date/hour per zone, DST both ways, invalid zone fallback, content; +9 integration: due at 08:00 local per persona incl. Auckland's next day, no re-emit the same day, one notification even with redelivery and a duplicate event, no canaries and counts equal the recipient's own inbox, Atlas only for Elena, opt-out via the existing settings API checked again at delivery, deactivated member skipped, cross-tenant event ignored, demo trigger idempotent / CSRF / no other member / 404 outside DEMO_MODE) · web 49; scheduler verified in dev Redis (`every` 900000 ms, a completed tick) after booting `src/worker.ts`. **Correction (found in D7):** the D6 `make e2e` 19/19 ran against a stale `apps/api/dist` (from the D5 browser check), so it didn't include the digest; rerun in D7 against a fresh build: 19/19 | `34660a3` |
| D7 | README: My Day feature row and section, 4 new screenshots (27–30, captured from the running app; the digest one through the real trigger → outbox → BullMQ → delivery path), test table from actual output, known limitations. Eval report adds leak rate and recall per question; live eval regenerated; before/after table in MY_DAY.md. Fixes found while documenting: the digest body ran its parts together (notification bodies render inline), the onboarding button still said "Go to my home", and the existing employee/mobile-dashboard captures expected `/home` after sign-in | `make test` core 91 · API 246 (85 unit + 161 integration) · web 49; `make e2e` **19/19** on a fresh API build; `make docs-check` 7/7. Live eval (`qwen2.5:7b-instruct`, same digest as the 2026-11-13 baseline, Ollama 0.40.16, 156 cases, 0 errors): **leaks 0/156**, **deadline predictions 0/156** (before 1/156), goals-at-risk recall **0.67** (before 0.17; Elena and Sam got the standard answer this run, 3/6 in repeats), recall 0.75 (0.74), precision 1.00, p50 8.2 s / p95 28.5 s (8.7 / 33.9) | (this commit) |

## Ask the Mesh v2 — streaming and follow-up questions (fork feature)

Design and threat model: [docs/COPILOT_V2.md](docs/COPILOT_V2.md). Branch `feat/ask-the-mesh-v2`.

| # | Milestone | Verification | Commit |
| --- | --- | --- | --- |
| V0 | Recon; design: stale-server fix, deterministic goals-at-risk answer, streaming protocol (NDJSON over a POST read with `fetch`), validate-then-stream `StreamValidator` shared with the non-streamed path, Redis conversations (questions and cited ids only, 5 turns, 30 min, reset on `authzVersion` change, per-turn re-authorization), threat model additions, eval and demo plans | Baseline (2026-12-22, Node 26.14.0, Ollama 0.40.16 with `qwen2.5:7b-instruct` id `845dbda0ea48`): lint 0 errors (7 existing warnings), typecheck clean, `make test` core 91 · API 246 · web 49, `make docs-check` 7/7 (after restoring Playwright's Chromium 1254, missing from the local cache) | `4874504` |
| V1 | Playwright reuses a running server only when `CI` is set; locally it always starts its own API (fresh `dist`) and web app. New `make ports-free` runs first in `make e2e` and `make screenshots` and fails at once if 8020 or 3002 is busy, naming the process, its PID and how to free it (skipped in CI). TESTING.md: the new behaviour and corrected test counts | Busy 8020 and busy 3002 each stop `make e2e` (and `make screenshots`) in under a second, before Docker, the build or Playwright run; `CI=1` skips the check; both ports free again after a run (Playwright stopped the servers it started). Lint 0 errors, typecheck clean, `make test` core 91 · API 246 · web 49, `make e2e` **19/19**, docs-check 7/7 | (this commit) |

## Known issues / notes

- Integration suites share one test database and must run serially (`--runInBand`, already the default script).
- `pnpm audit --prod`: 9 high advisories (multer, path-to-regexp via Nest; deepmerge-ts via Prisma) fixed by moving Nest to 11.2.8 and pnpm overrides; audit now clean.

- E2E reseeds the local demo tenants (synthetic data only).
- Known limitations are listed in the README.

## Next

See README "Future roadmap".
