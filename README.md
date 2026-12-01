<div align="center">

<img src="apps/web/public/icon.svg" width="56" alt="WorkMesh logo" />

# WorkMesh

**Know who's building what. Understand how it all connects.**

A multi-tenant company visibility platform for growing companies (≈20–150 people). WorkMesh connects people, teams, goals, projects, progress updates, blockers, dependencies and decisions in one permission-aware system — without surveillance.

[![CI](https://github.com/Sreevarshann/workmesh-company-visibility-platform/actions/workflows/ci.yml/badge.svg)](https://github.com/Sreevarshann/workmesh-company-visibility-platform/actions/workflows/ci.yml)

</div>

![Employee home — Midnight Edition](docs/screenshots/midnight-edition/02-employee-dashboard.png)

> All screenshots are real browser captures of the running app (Playwright). The data belongs to **Northstar Labs, a fictional company with synthetic demo data**.

---

## The problem

During an internship at a ~50-person company, managers didn't reliably know what their interns and engineers were working on, so people repeatedly re-explained their assignments, stage, progress, next steps and blockers. At the same time, most employees understood the work of maybe ten colleagues — the rest of the company was invisible. That produced status meetings, duplicate work, unclear ownership, dependency surprises and slow onboarding.

## Why WorkMesh exists

WorkMesh models the company as two connected structures — **Company → Departments → Teams → People** and **Goals → Initiatives → Projects → Milestones → Work items** — joined by ownership, membership, reporting lines, dependencies and progress updates. It answers, from real records:

- Who works here, how is the company organized, who manages whom?
- Which team owns what, and what is each person responsible for?
- Which goals does a project support, how far along is it, and what changed since last time?
- What is blocked, who owns the blocker, and which cross-team dependencies may delay a launch?
- What does a manager need to know before a meeting?
- **And for every one of those: what is *this* user legitimately allowed to see?**

Principles: visibility without surveillance; transparency without confidentiality leaks; progress measured by outcomes; permissions enforced on the server. WorkMesh has **no** activity tracking, keystroke/screen/webcam monitoring, online-time metrics or productivity scores. The core is deterministic: permissions, health, dependency impact and meeting briefs never use an LLM. **Ask the Mesh** is an optional AI layer on top, off by default, that answers only from records the user can already see.

## Midnight Edition

The interface is the **Midnight Edition** design: a midnight-navy command layer (sidebar, heroes, the
Company Map canvas) over a calm porcelain workspace, with electric teal, soft violet and warm amber
accents and semantic status colors that always come with an icon and a label.

- **Signature visuals** — the *Living WorkMesh* constellation (decorative only, on login and heroes) and,
  backed by real data, the employee *contribution map* (Task → Project → Initiative → Goal) and the navy
  Company Map with camera focus and an inspector.
- **Role dashboards rebuilt** — employee home with a navy hero and getting-started guide; Team Pulse 2.0
  ("Your Team, At a Glance", report cards, blocker radar); a leadership command center with goal rings,
  portfolio donut, department health and a strategic milestone timeline; Dependency Explorer **Impact mode**.
- **One motion system** — 120–280 ms, transform/opacity only, shared-layout indicators in the sidebar,
  tabs and segmented controls; everything honors `prefers-reduced-motion`.
- **Charts only show authorized data** and each one has a text summary for assistive technology.

Docs: [UI architecture](docs/UI_ARCHITECTURE.md) · [Design tokens](docs/DESIGN_TOKENS.md) ·
[Screenshot gallery](docs/SCREENSHOTS.md) · before/after: [`before-redesign/`](docs/screenshots/before-redesign/)
vs [`midnight-edition/`](docs/screenshots/midnight-edition/).

## Key features

| Area | What it does |
| --- | --- |
| **Interactive Company Map** | React Flow + ELK. People mode (company → departments → teams → people, reporting & dotted lines) and Work mode (goals → initiatives → projects → milestones, dependency edges). Progressive disclosure, search & jump, department/status filters, three layouts, reporting-subtree focus, back history, minimap, and an accessible tree-list alternative. Only server-authorized nodes are ever sent. |
| **My Day** | The page you land on after sign-in: what's waiting on you (blockers you own, dependency problems on your work, updates due, update requests), what changed on your projects since your last visit, what's blocking your work (confirmed problems apart from potential impact) and what's coming up. One-click resolve, quick update and dependency state through the existing endpoints, and an optional 8:00 digest in your own time zone. About your own work only: no view of anyone else's activity. |
| **Role-aware workspaces** | One app, five workspaces derived on the server from real relationships: Employee, Manager (Team Pulse), Project lead, Leadership, Admin. |
| **Progress updates** | Quick update in under a minute (focus, stage, next step), optional detail (completed, help needed from whom, confidence), audiences from *private draft* to *organization*, edit history, acknowledgements, comments, "I'm blocked" creates a tracked blocker atomically. |
| **Blockers** | Open → Assigned → Investigating/Waiting → Resolved (→ Reopened), validated transitions, owner assignment, mandatory resolution notes, full event timeline, linked work items pause and resume automatically, opt-in escalation. |
| **Roadmaps** | Timeline, board, sortable list, milestone tracker and goal hierarchy over the same records. Explainable health; computed progress kept separate from owner-reported estimates. |
| **Dependencies** | DAG with cycle prevention, explorer that separates **confirmed problems** from **potential downstream impact**, with paths and slack evidence — no deadline predictions. |
| **Meeting briefs** | Deterministic, per-viewer briefs of what changed since the last meeting (work done, milestones, new/unresolved blockers, status changes, deadlines, decisions required, help requests, open actions, missing information), each item linked to its source. Agenda, decisions, action items, recurring roll-forward, Markdown and print-to-PDF export. No recording or transcription. |
| **Directory & discovery** | People, teams searchable by responsibility, departments, team missions and points of contact. |
| **Notifications & realtime** | Transactional outbox → BullMQ → notifications re-authorized per recipient, deduplicated; Socket.IO pings to per-member rooms only; clients refetch through the authorized API. |
| **Search** | PostgreSQL full-text search with authorization applied in SQL, ⌘K palette. |
| **Ask the Mesh** *(optional AI, off by default)* | Plain-language questions ("What's blocking Checkout Launch?") answered from WorkMesh records with a cited source for every claim, and *Show on map*. The copilot sees exactly what the signed-in user sees: read-only tools over the existing authorized services, server-validated citations, and the same answer for restricted and missing records. Local model by default (Ollama). |
| **Administration** | Members & roles, invitations, teams & departments, reporting-line editor with history, delegations, a permission inspector that explains real policy decisions, audit log. |

## Employee workspace

![Company Map — People view](docs/screenshots/midnight-edition/05-company-map-people.png)

What am I working on, what's my stage, what's next, am I blocked, who can help, which goal does my work support, what is my team doing. The update composer:

![Progress update composer](docs/screenshots/midnight-edition/10-update-composer.png)

## Manager workspace — Team Pulse

![Team Pulse](docs/screenshots/midnight-edition/03-manager-team-pulse.png)

Each report's current focus, latest *shared* update with neutral freshness ("Updated this week", "No current update" — never "inactive"), next milestone, blockers and help requests; filters by team, project, status and period; ask for an update or assign a follow-up in one click. Blocker queue:

![Blocker queue](docs/screenshots/midnight-edition/11-blocker-queue.png) ![Blocker timeline](docs/screenshots/midnight-edition/12-blocker-timeline.png)

## Leadership workspace

![Leadership overview](docs/screenshots/midnight-edition/04-leadership-dashboard.png)

Goal progress, portfolio and department health, delivery risks *with the reasons*, changes since the last review, strategic milestones, cross-initiative dependencies, ownership gaps and pending decisions. Executives receive **summaries** of non-restricted projects — seniority never unlocks details.

## Company Map — Work view, roadmap and projects

![Work map](docs/screenshots/midnight-edition/06-company-map-work.png)
![Roadmap timeline](docs/screenshots/midnight-edition/08-roadmap-timeline.png)
![Project detail](docs/screenshots/midnight-edition/09-project-detail.png)
![Dependency explorer](docs/screenshots/midnight-edition/13-dependency-explorer.png)
![Team profile](docs/screenshots/midnight-edition/07-team-profile.png)

## Meeting Briefs

![Meeting brief](docs/screenshots/midnight-edition/14-meeting-brief.png)

## My Day — your daily brief

![My Day](docs/screenshots/midnight-edition/27-my-day.png)

> Captured with Ask the Mesh on (scripted demo provider), so the optional *Summarize my day* card is shown; with
> `COPILOT_ENABLED=false` the page is the same without it.

Sign-in now lands on **My Day**, a brief for the signed-in person about their own work. An explicit `?next=` link
and the workspace switcher still win.

- **Waiting on me:** open blockers you own (or unowned ones on projects you lead), blocked or at-risk dependencies
  where others wait on work you own, your active projects without a recent update from you, and update requests
  addressed to you. Each item says why it's there and since when, in neutral words.
- **What changed on my work** since your last visit: others' updates, blocker changes, decisions, and status, date
  and owner changes on your projects. Your own actions are left out. The last-visit marker is stored per member on
  the server and is visible to no one else.
- **What's blocking my work:** blockers others own on your projects, and dependency problems where your project is
  downstream, with **confirmed problems** kept apart from **potential impact**.
- **Coming up:** your meetings in the next 7 days with a link to each brief, and dated items you own, as stated dates.

![Quick update from Waiting on me](docs/screenshots/midnight-edition/28-my-day-quick-update.png)

**One-click actions** call the existing write endpoints, with their usual authorization, CSRF, validation, concurrency
check and audit log: **Resolve** a blocker (a resolution note is still required), a **Quick update**, and **Mark
resolved / Change state** on a dependency. An action appears only when the server's policy engine allows it; the
list updates at once and rolls back with the server's message if the write is refused.

<p>
  <img src="docs/screenshots/midnight-edition/29-my-day-mobile.png" alt="My Day on a phone" width="260">
  <img src="docs/screenshots/midnight-edition/30-my-day-digest.png" alt="Morning digest notification" width="520">
</p>

**Morning digest.** Around 08:00 in the time zone on your profile, an in-app notification sums up your day: counts
and up to three of your own items. It goes through the transactional outbox and BullMQ and is rebuilt at delivery
with your own permissions, so it can't mention anything you can't open. One per day; turn it off in Settings →
Notifications. Try it locally with `pnpm --filter @workmesh/api my-day:digest --as maya` (DEMO_MODE only).

Everything on the page is deterministic and works with `COPILOT_ENABLED=false`. With Ask the Mesh on, an optional
**Summarize my day** asks the copilot a fixed question over the same records, with the same citation checks.
Design, threat model and no-surveillance rules: [docs/MY_DAY.md](docs/MY_DAY.md).

## Ask the Mesh — optional AI copilot

![Ask the Mesh](docs/screenshots/midnight-edition/25-ask-the-mesh.png)

Ask about projects, people, blockers, dependencies and goals in plain words. Every answer comes from WorkMesh
records and cites them; *Show on map* opens the Company Map focused on the cited records.

![Show on map](docs/screenshots/midnight-edition/26-ask-the-mesh-on-map.png)

> Screenshots use the scripted demo provider (`COPILOT_PROVIDER=fake`), so the answer wording is canned; the
> citations, links and map focus are the real server-side ones.

- **Sees exactly what you see.** Eight read-only tools call the existing service layer with your `AuthContext`,
  in read-only RLS transactions. There is no second data store and no policy change.
- **No existence leaks.** A restricted record looks exactly like one that doesn't exist. The copilot never mentions
  permissions, and counts cover only what you can see.
- **Cited or nothing.** Citations are validated on the server against what your tools returned in this request.
  With none left, the answer is *"I couldn't find anything about that in WorkMesh."*
- **Injection-aware.** Employee-written text reaches the model as escaped, untrusted data. Tools can't write.
- **WorkMesh principles.** It describes work and won't rank people or predict deadlines: a server-side guard removes
  any sentence that forecasts delivery before citations are checked. Question and answer text is never logged.

Enable it with `COPILOT_ENABLED=true` and a provider: `ollama` (local, default model `qwen2.5:7b-instruct`) or
`anthropic` (optional; sends your authorized tool results to Anthropic). Try it from the terminal:

```bash
pnpm copilot:try --as daniel --ask "What's blocking Checkout Launch?"
```

Design and threat model: [docs/COPILOT.md](docs/COPILOT.md) · leak-proof eval results:
[docs/COPILOT_EVALS.md](docs/COPILOT_EVALS.md) (`pnpm --filter @workmesh/api eval:copilot`).

## Role-based permissions

| Persona (demo) | Sees | Does not see |
| --- | --- | --- |
| **Employee** — Maya Chen, intern | Own work & drafts, teammates' team-visible updates, org-visible projects in detail, *summaries* of discoverable members-only projects | Team-only projects of other teams, members-only non-discoverable projects, the restricted acquisition project (no name, count, edge or search hit), anyone's drafts |
| **Manager** — Daniel Okafor | Updates shared with his management line (direct + indirect + delegated), Team Pulse, blockers of reports on projects he can see | His reports' private drafts; updates about projects he can't see in detail |
| **Project lead** — Priya Nair | Full details of the project she leads, contributors' project-visible updates even though they don't report to her | Team Pulse (no reports) |
| **Executive** — Elena Vasquez (owner) | Portfolio-wide summaries, goals, risks; details only where she has a relationship | Details of projects she isn't on — "executive" grants summaries, not content |
| **Org admin** — Sam Patel | Members, invitations, structure, reporting, audit, permission inspector | Confidential project content — admin is configuration power, not content access |

![Permission inspector](docs/screenshots/midnight-edition/16-admin-permission-inspector.png)
![Reporting line editor](docs/screenshots/midnight-edition/15-admin-reporting.png)

## System architecture

```mermaid
flowchart LR
  subgraph Browser
    W["Next.js 16 app<br/>React 19 · TanStack Query · React Flow"]
  end
  subgraph API["NestJS 11 API (modular monolith)"]
    G["AuthGuard<br/>session → AuthContext"] --> C["CSRF guard"] --> T["Tenant transaction<br/>SET app.org_id (local)"] --> CT["Controllers"]
    CT --> P["Policy engine<br/>@workmesh/core"]
    CT --> O[("Outbox row<br/>same transaction")]
    WK["Worker<br/>BullMQ consumer · poller"]
    RG["Socket.IO gateway<br/>per-member rooms"]
  end
  PG[("PostgreSQL 16<br/>FORCE RLS · FTS")]
  RD[("Redis 7<br/>BullMQ · pub/sub")]
  W -- "REST + cookie + X-CSRF-Token" --> G
  W <-- "events (IDs only)" --> RG
  CT --> PG
  O --> RD --> WK
  WK -- "re-authorize each recipient" --> PG
  WK -- publish --> RD --> RG
```

Details: [ARCHITECTURE](docs/ARCHITECTURE.md) · [COPILOT](docs/COPILOT.md) · [DATABASE](docs/DATABASE.md) · [AUTHORIZATION](docs/AUTHORIZATION.md) · [TENANCY](docs/TENANCY.md) · [EVENTS](docs/EVENTS.md) · [ORGANIZATION_GRAPH](docs/ORGANIZATION_GRAPH.md) · [ROADMAPS](docs/ROADMAPS.md) · [PROGRESS_UPDATES](docs/PROGRESS_UPDATES.md) · [MEETINGS](docs/MEETINGS.md) · [SECURITY](docs/SECURITY.md) · [TESTING](docs/TESTING.md) · [DECISIONS](docs/DECISIONS.md) · [DEPLOYMENT](docs/DEPLOYMENT.md) · [DEMO](docs/DEMO.md)

## Technology stack

**Frontend** Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 (design tokens) · Radix UI primitives in a shadcn-style component layer · Motion · React Flow (@xyflow/react) + ELK.js · TanStack Query & Table · Zustand · React Hook Form · Recharts · cmdk · Lucide · Geist & Space Grotesk (self-hosted) · date-fns · Socket.IO client
**Backend** Node.js 22+ · NestJS 11 · Prisma 6 · PostgreSQL 16 (RLS, full-text search) · Redis 7 · BullMQ · Socket.IO · Zod · Argon2id · Pino · prom-client · Swagger (dev)
**Shared** `@workmesh/core` — pure TypeScript policy engine, graph algorithms, state machines, health and brief logic used by API and web
**Quality** Vitest · Jest + Supertest · Playwright · ESLint · GitHub Actions · Gitleaks · pnpm audit · Docker

## Database design

35 tenant tables, each carrying `organizationId` and protected by `FORCE ROW LEVEL SECURITY` for the restricted `workmesh_app` role; global tables (`users`, `sessions`, reset tokens, mailbox) have no grants for that role at all. Integrity rules Prisma can't express live in SQL: one pending invitation per email, one active primary manager per person, no self-management, no self-dependencies, value ranges. Reporting lines, blocker events, update revisions and field-level change events are append-only history. See [docs/DATABASE.md](docs/DATABASE.md).

## Authorization architecture

A single, pure, deny-by-default policy engine (`packages/core/src/policy.ts`) combines **RBAC** (owner/admin/executive/member), **ReBAC** (reports-to transitively, team membership/leadership, department headship, project membership/leadership, delegations, explicit grants) and **ABAC** (tenant, visibility classification, discoverability, membership status, grant/delegation expiry). Projects have three access levels — `none`, `summary`, `details`. The API builds an `AuthContext` once per request, cached by `(org, member, org.authzVersion)`; every write that changes who can see what bumps `authzVersion` in the same transaction, so revocation is immediate. List endpoints pre-filter in SQL with the same sets and re-check every row. See [docs/AUTHORIZATION.md](docs/AUTHORIZATION.md).

## Local setup

Requirements: Node 22+ (corepack), Docker. Ports: web **3002**, API **8020**, Postgres **55462**, Redis **56402** (all bound to 127.0.0.1, isolated compose project `workmesh`).

```bash
make setup   # .env from .env.example, install, start Postgres + Redis, migrate, seed demo data
```

```bash
make dev     # API on http://localhost:8020 (Swagger at /api/docs), web on http://localhost:3002
```

Other targets: `make up`, `make down`, `make seed`, `make test`, `make lint`, `make typecheck`, `make build`, `make e2e`, `make screenshots`, `make demo`.

## Demo personas

Sign in at http://localhost:3002/login. With `DEMO_MODE=true` (local only — the API refuses to start with it in production) the login page offers one-click personas: **Employee** (Maya Chen), **Manager** (Daniel Okafor), **Project lead** (Priya Nair), **Executive** (Elena Vasquez), **Org admin** (Sam Patel). A random password for all demo users is generated on every `make seed` and written to the git-ignored `.demo-credentials.json`. A second tenant, **Meridian Systems** (`noah.berg@meridian.example`), exists to demonstrate isolation. Walkthroughs: [docs/DEMO.md](docs/DEMO.md).

## Tests

| Suite | Tool | Count | Result (local, 2026-12-01) |
| --- | --- | ---: | --- |
| Domain core: policy matrix, hierarchy & DAG algorithms, state machines, health, briefs, dedupe | Vitest | 91 | ✅ 91 passed |
| API integration on real Postgres + Redis: tenancy & RLS (10), authorization matrix (27), workflows/journeys (14), realtime sockets (3), Ask the Mesh tool layer (37: per-persona parity, restricted ≡ missing, isolation, canaries, goals-at-risk evidence, read-only), ask endpoint (16) and rate limit (1), Waiting on me (30), My Day brief and marker (14), morning digest (9) — all on a scripted fake model | Jest + Supertest + socket.io-client | 161 | ✅ 161 passed |
| API unit: citations, handles and map targets, citation retry (32), deadline guard (32), facade (6), eval scoring (8), digest time zones and content (7) | Jest | 85 | ✅ 85 passed |
| Web components & client, incl. Ask the Mesh, My Day sections, one-click actions and the update composer | Vitest + Testing Library | 49 | ✅ 49 passed |
| Critical journeys A–I (H: Ask the Mesh; I: My Day for Maya and Daniel, quick update, explicit `next`) + responsive (no overflow on 14 pages at 1920–390 px) and keyboard/mobile-nav checks | Playwright | 19 | ✅ 19 passed |

Measured API latency (300 requests/endpoint, concurrency 10, seeded Northstar data of 51 people / 12 projects / 98 work items; MacBook Apple Silicon 10-core 16 GB, API in dev mode with pretty logging, Postgres & Redis in Docker):

| Endpoint | p50 ms | p95 ms | p99 ms | req/s |
| --- | ---: | ---: | ---: | ---: |
| Health (DB + RLS + Redis + queue checks) | 15.8 | 59.5 | 108.9 | 478 |
| Employee dashboard | 80.2 | 101.5 | 174.2 | 118 |
| Team Pulse | 68.9 | 121.7 | 138.3 | 129 |
| Leadership dashboard | 83.3 | 164.2 | 252.3 | 105 |
| Project list with health | 32.7 | 38.0 | 40.5 | 298 |
| People graph, every team expanded | 54.0 | 63.7 | 68.5 | 182 |
| Work graph | 39.8 | 53.7 | 57.6 | 242 |
| Update feed (policy-filtered) | 31.0 | 37.5 | 39.4 | 314 |
| Full-text search | 54.9 | 62.6 | 88.2 | 177 |

Zero errors. API RSS ≈ 79 MB idle, up to ≈ 440 MB during the run, back to ≈ 79 MB when idle (heap growth reclaimed, not a leak). Reproduce with `pnpm --filter @workmesh/api loadtest`. These numbers are for this dataset and machine only.

## CI/CD

GitHub Actions ([ci.yml](.github/workflows/ci.yml)): lint + typecheck + core unit tests · API integration & authorization suites against Postgres 16/Redis 7 service containers with the RLS role · web unit tests + production build · Playwright journeys · Docker builds of both images · Gitleaks over full history · production dependency audit.

## Security model

Opaque 256-bit session tokens in HTTP-only `SameSite=Lax` cookies (only SHA-256 hashes stored) · CSRF double-submit + Origin check · Argon2id passwords · rate-limited auth endpoints · Zod validation on every input · deny-by-default policy engine + PostgreSQL RLS · 404 for anything you may not see (no existence probing) · `Cache-Control: private, no-store` on API responses · Helmet + CSP on the web app · audit log without free-text content or secrets · request bodies never logged · notifications/realtime re-authorized per recipient and carry no confidential names. Threat model: [docs/SECURITY.md](docs/SECURITY.md).

## Known limitations

- Single-region modular monolith; the in-process AuthContext cache and Throttler store are per instance (use Redis-backed storage when running several API instances).
- PDF export uses the browser's print-to-PDF with a print stylesheet; there is no server-rendered PDF.
- Email is a local developer mailbox; a real SMTP/API transport is not wired up.
- No file attachments; "related work" links point to WorkMesh records only.
- Restricted-goal visibility is binary (owner/grant); per-field ABAC policies are not user-configurable yet.
- Mentions (`@name`) aren't parsed; "help needed from" is the explicit mention mechanism.
- The API image keeps full dependencies (≈ 900 MB) so migrations can run from it; a slimmer runtime image is future work.
- Not deployed publicly — runs locally and in CI only.
- Ask the Mesh is single-turn (no conversation memory) with no answer caching. Answer quality depends on the model.
  With the default local `qwen2.5:7b-instruct`, the [eval](docs/COPILOT_EVALS.md) (2026-12-01, 156 cases) shows
  0 leaks, 42/42 existence probes, 5/5 injection and 6/6 principle checks, and 0 of 156 answers predicting a
  deadline: a server-side guard now removes forecasting sentences. Fact recall is 0.75. "Which goals are at risk?"
  scored 0.67: Elena and Sam got the not-found answer in this run, and in 10 attempts for those two (across runs) 5
  were fully answered, so this small model is inconsistent on that question. On a 16 GB machine the local model
  needs other memory-heavy apps closed. The copilot's rate limit is per API process, and timing side channels are
  accepted as for the rest of the API.
- My Day: the digest is in-app only (no mail transport). Time zones are a free-text profile field, so an unknown
  name silently uses `DIGEST_DEFAULT_TIMEZONE`. "Since my last visit" moves when the page loads, so a reload shows
  only what changed since that load. There's no "acknowledge" for dependency problems: the one-click action changes
  the dependency's state. "Summarize my day" inherits the copilot's limits above.
- `make e2e` and `make screenshots` reuse a running stack and start the API from `apps/api/dist`, so run
  `pnpm --filter @workmesh/api build` first after API changes (CI builds fresh).

## Future roadmap

1. Calendar integration (read-only) to create meeting briefs automatically for recurring syncs.
2. Configurable visibility policies per resource field, and organization-level default audiences.
3. SSO (OIDC/SAML) and SCIM provisioning for directory sync.
4. Slack/Teams digest delivery of briefs and blocker escalations (opt-in, payloads re-authorized).
5. Historical health trends per project and goal, computed from change events.

---

Built by [Sreevarshann](https://github.com/Sreevarshann). Synthetic demo data only — no real company or person is depicted.

Ask the Mesh by Gnanasudharsan Ashokumar, built on WorkMesh by Sreevarshann.
