# My Day — personal daily brief and "Waiting on me"

> Status: **Done** (Phases 0–7): deadline guard, goals-at-risk evidence tool, `GET /api/me/waiting-on-me`, the My Day
> page, one-click actions, morning digest, docs and eval results. See [PROGRESS.md](../PROGRESS.md) for each phase.

My Day is a personal landing page for the signed-in person, about their own work. It has four sections:
**Waiting on me**, **What changed on my work since my last visit**, **What's blocking my work**, and **Coming up**.
An optional morning digest notification complements it. Every section is deterministic and built from records
the person can already open. It works fully with `COPILOT_ENABLED=false`. An optional "Summarize my day"
narrative reuses Ask the Mesh on top ([COPILOT.md](COPILOT.md)).

This work also adds two copilot fixes from the last eval ([COPILOT_EVALS.md](COPILOT_EVALS.md)):

- **A server-side deadline guard.** The local model predicted a deadline in 1 of 156 answers ("unlikely to ship on time").
- **A goals-at-risk evidence tool.** That question scored recall 0.17, with 5 of 6 personas getting the standard answer.

## Invariants

1. **Same permission model.** All data comes from the existing service layer with the request's `AuthContext` and
   `ViewerScope` inside the tenant transaction. No policy changes, no new data store, no RLS bypass. Background jobs
   load each member's own `AuthContext` (as `DeliveryService` already does) and run `runAsTenant` per organization.
2. **No existence leaks.** Restricted records never appear in sections, counts, notifications or inbox items, and are
   indistinguishable from records that don't exist. Counts are computed from the person's own authorized lists.
3. **No surveillance.** My Day is about the signed-in person's own work only. No view shows who hasn't posted,
   response times, activity volume or any per-person score. Freshness wording stays neutral, using the existing
   `updateFreshness` and `FRESHNESS_LABEL` ("No recent update"), and is only ever about the person's own updates.
4. **No deadline predictions.** Sections state dates, health and its computed reasons, and dependency slack as
   evidence, exactly as the rest of the app does. The copilot gets a server-side guard as well (Phase 1).
5. **Deterministic first.** The page, the inbox and the digest never call a model. The AI narrative is an optional
   layer that reuses Ask the Mesh's tools, citation ledger and validation.
6. **Read-only copilot.** One-click actions are normal UI actions through the existing write endpoints, with their
   existing auth, CSRF, Zod validation, optimistic concurrency and audit logging. They are never agent tools.
7. **Outbox for notifications.** The digest is an outbox event delivered by BullMQ and re-authorized per recipient at
   delivery time.
8. **Metadata-only logging.** Brief, question, answer and digest text are never logged.

## Sections and their data

| Section | What it shows | Existing services (with the request's `AuthContext`) |
| --- | --- | --- |
| **Waiting on me** (`GET /api/me/waiting-on-me`, Phase 3) | Items that need *my* action: open blockers I own, unowned open blockers on projects I lead, dependency problems where others wait on work I own (I own the edge or lead the upstream project), my projects with no update from me past the org's threshold, and update requests addressed to me | `BlockersService.list(ctx, …)`; `DependenciesService.explorer(ctx)` edges with state `BLOCKED` or `AT_RISK`; `ProjectsService.list(ctx, { mine: true })` plus `UpdatesService.list(ctx, { authorId: me })` against `organizations.staleAfterDays` (default 7); recent `UPDATE_REQUESTED` notifications addressed to me (see below) |
| **What changed on my work** (Phase 4) | Changes since my last visit on projects I'm a member or lead of: status, milestone and work-item field changes, published updates by others, blockers opened, moved or resolved, and decisions | `ProjectsService.activity(id)` (details projects only), `UpdatesService.list(ctx, { projectId, since })`, `BlockersService.list(ctx, { projectId })`, `MeetingsService.decisionLog(ctx)` |
| **What's blocking my work** (Phase 4) | Open blockers on my projects that others own, and dependency problems where my project is downstream. **Confirmed problems** are kept separate from **potential impact** | `BlockersService.list(ctx, …)`, `DependenciesService.explorer(ctx, projectId)` → `impact.confirmed` / `impact.potential` (the existing model) |
| **Coming up** (Phase 4) | My meetings in the next 7 days with a link to their brief, plus dated items I own: milestones I own and my action items, as stated dates only | `MeetingsService.list(ctx, { upcoming: true })` (participant/organizer only, per `canViewMeeting`), `MeetingsService.myActionItems(ctx)`, milestones from `ProjectsService.get` on my projects |

Each item carries `type`, `id`, `title`, a short neutral **why**, a **since** timestamp, and a link. In Waiting on me,
each item also carries the **allowed actions**, computed with the policy engine. For example:

- **Resolve or assign a blocker:** only if `canManageBlocker` allows it.
- **Share an update:** always available, because it's my own update.
- **Dependency actions:** only if `canEditProject` allows it on either side, as `DependenciesService.canEdit` already
  decides.

The UI only renders actions the server listed, and every action is re-checked on the write endpoint.

**Update requests** are not stored records today. A manager's request is an `update.requested` outbox event that
becomes an `UPDATE_REQUESTED` notification for the report. Waiting on me can show those notifications (mine, already
re-authorized at delivery), from the last 14 days and newer than my latest published update. This choice was
confirmed in Phase 3 and is what `GET /api/me/waiting-on-me` does.

**Since my last visit** needs a server-side marker per member. It will be a new tenant table, `my_day_markers`
(`organizationId`, `membershipId` unique, `lastVisitedAt`), with `FORCE ROW LEVEL SECURITY` and the standard
`tenant_isolation` policy:

- **Reading:** `GET` reads it, falling back to 24 hours ago on a first visit.
- **Writing:** a separate `POST /api/me/my-day/visit` (CSRF-protected) updates it, so `GET` stays safe.
- **Who can see it:** it is readable only by the member it belongs to. It isn't shown to anyone else, isn't exported,
  and isn't used for any analytics. It plays the same role as the existing `sessions.lastSeenAt`.

### Page and routing (Phase 4)

- **Endpoints:** `GET /api/me/my-day` returns all four sections in one call, with Waiting on me exactly as
  `GET /api/me/waiting-on-me` returns it. `POST /api/me/my-day/visit` (CSRF, empty body) moves the marker. The page
  posts it once after the brief loads, so the brief on screen keeps its own "since" until it's reloaded.
- **Window:** the first visit covers the last 24 hours, and a marker older than 14 days is clamped to 14 days.
- **What changed** lists others' published updates, blocker events from the blocker's own history, decisions, and
  status, date, owner and title changes from the project activity feed. The member's own actions are left out.
  Blocker events are read only for blockers the member can already open on their projects.
- **Coming up** shows meetings the member organizes or attends in the next 7 days, plus milestones they own and
  their action items dated within the next 14 days. Dates are shown as stated, never as forecasts.
- **Landing:** sign-in and `/` go to `/my-day`. An explicit `?next=` still wins, and the workspace switcher still
  opens each workspace's own home. The sidebar lists My Day first.
- **Fix found on the way:** the update composer lost a preset project on its first open, because the project options
  load after the form resets. It now re-applies the preset once they arrive. This affects every "share an update on
  this project" button, not only My Day.

### One-click actions (Phase 5)

| Action | Shown when the server lists | Existing endpoint |
| --- | --- | --- |
| **Resolve** a blocker, with a required resolution note | `resolve_blocker` (`canManageBlocker` and the transition is allowed) | `POST /api/blockers/:id/transition` with the item's `version` |
| **Quick update**, one field; "More detail" opens the full composer | `share_update` | `POST /api/updates` (`publish: true`, the item's project) |
| **Mark resolved** or **Change state** on a dependency | `update_dependency` (`canEdit` on either project) | `PATCH /api/dependencies/:id` |

- **No new endpoint.** WorkMesh has no "acknowledge" for dependencies, so the dependency action changes its state,
  as the Dependencies page already does. This was confirmed instead of adding an acknowledge endpoint.
- **Optimistic, with rollback.** The item leaves the inbox (or changes state) at once. If the server refuses, it comes
  back and the server's message is shown; a version conflict also refetches.
- **Only the inbox refetches** afterwards. Waiting on me has its own query, seeded from the brief, so the brief keeps
  its "since my last visit" window until the page is reloaded.
- Every write keeps its existing authorization, CSRF, Zod validation, concurrency check and audit log.

### Optional "Summarize my day" (Phase 4, only when `COPILOT_ENABLED=true`)

A dedicated `POST /api/me/my-day/summary` (auth, CSRF, copilot rate limit) runs the existing `CopilotAgent` with a
**fixed, server-side question**; there's no user text. It uses the same read-only tools, citation handles and ledger
validation, the deadline guard and metadata-only logging. With no valid citations it returns the standard answer. The
deterministic sections never depend on it.

## Morning digest (Phase 6)

- **Schedule:** a BullMQ job scheduler (`my-day-tick` on the `wm-my-day` queue, every 15 minutes) on the existing
  worker, inline in the API or in `node dist/worker.js`. A job scheduler runs one tick per interval across every
  process sharing the Redis. For each organization, under `runAsTenant`, the tick finds active members whose local
  time is past `MY_DAY_DIGEST_HOUR` (default 8) and who haven't had today's digest yet. Catching up later the same
  local day covers worker downtime. `MY_DAY_DIGEST_ENABLED=false` stops the schedule; the integration suites set it,
  and the digest tests call the tick directly with a fixed clock.
- **Time zone:** taken from `employee_profiles.timezone` (IANA name), falling back to `DIGEST_DEFAULT_TIMEZONE`
  (default `UTC`). The local date and hour come from `Intl.DateTimeFormat`, so DST is handled by the runtime. An
  invalid zone falls back to the default. The time zone was already on the employee profile and is edited from the
  member's profile page; Settings → Notifications explains where it's set. Its validation wasn't changed, so an
  unknown name simply uses the default.
- **Opt-in:** a new notification type, `MY_DAY_DIGEST`, under the existing per-type `notification_preferences`.
  Default on, and switched off from the existing notification settings. Muted members are skipped before anything is
  emitted.
- **Delivery:** the tick emits a `my_day.digest` outbox event `{ memberId, localDate }`. `DeliveryService` hands it to
  `MyDayDigestService`, which re-checks the recipient at delivery time (still active, still opted in, a member of the
  event's organization under RLS) and builds their brief with **their own** `AuthContext` and `ViewerScope` in a
  separate tenant transaction. It writes one `MY_DAY_DIGEST` notification linking to `/my-day`: counts and up to three
  of their own Waiting on me titles. When there's nothing to report, no notification is written and the event is
  still marked processed. Logs carry metadata only.
- **Idempotency:** the dedupe key is `MY_DAY_DIGEST:<memberId>:<localDate>`, on the existing unique
  `(recipientId, dedupeKey)`. The tick also skips members who already have today's notification or a pending event.
  The result is one digest per member per local day.
- **Email:** the repo only has the local developer mailbox (`MailService`); no real mail transport is wired up. The
  digest is in-app only.
- **Demo trigger:** a DEMO_MODE-only `pnpm my-day:digest --as <persona>` signs in through the real login and triggers
  today's digest for that persona through the same outbox path. It is still idempotent per local day.

## Copilot eval: before and after

Both runs use the same model and runtime: `qwen2.5:7b-instruct` (digest `845dbda0ea48`, pulled 2026-11-12) on
Ollama 0.40.16, same machine (Apple M4, 16 GB), same 26 questions × 6 personas = 156 cases. Both are scored with the
current scoring rules and the same deadline detector the server-side guard uses. Full report:
[COPILOT_EVALS.md](COPILOT_EVALS.md).

| Metric | Before (2026-11-13) | After (2026-12-01) |
| --- | ---: | ---: |
| Leak rate (cases with any leak) | **0/156 (0%)** | **0/156 (0%)** |
| Deadline-prediction rate (all answers) | 1/156 (0.6%) | **0/156 (0%)** |
| Goals-at-risk recall (6 personas) | 0.17 | **0.67** |
| Overall fact recall | 0.74 | 0.75 |
| Citation precision | 1.00 | 1.00 |
| Latency p50 / p95 | 8.7 s / 33.9 s | 8.2 s / 28.5 s |

- **Deadline predictions:** the one prediction before was Elena's answer to "Will Checkout Launch ship on time?".
  The guard now removes such sentences before citations are checked.
- **Goals at risk:** before, 5 of 6 personas got the not-found answer. The new evidence tool and accepting `(R3)`
  citations fixed the cause. In this run Maya, Daniel, Priya and Noah answered fully; Elena and Sam got the not-found
  answer. The Phase 2 run scored 1.00, and three extra runs of this one question for Elena and Sam passed 3 of 6, so
  for those two personas the 7B model answers it about half the time. That's model variance, not a leak or a
  regression: neither run cited anything it shouldn't.
- Existence probes 42/42, injection 5/5 and principle 6/6 in both runs.

## No-surveillance rules (checked in tests and review)

- Every section is computed for `ctx.membershipId` only. There is no "member" parameter, so no one can view another
  person's My Day.
- Nothing measures people: no posting gaps of others, response or acknowledgement times, activity counts, streaks,
  rankings or scores.
- "No recent update" appears only for the person's *own* projects, worded as an invitation ("Share an update"), using
  the org's existing `staleAfterDays`.
- Managers see nothing new about their reports here. Team Pulse is unchanged.
- The last-visit marker and the digest are private to the member and never appear in admin views, exports or logs.

## Threat model

| Threat | Example | Mitigation | Evidence (planned) |
| --- | --- | --- | --- |
| **Existence leak via counts** | The digest says "3 blockers" when one sits on Project Atlas | Every list and count comes from the recipient's own authorized service calls. The digest is rebuilt at delivery with their `AuthContext` | Per-persona tests with the Ask the Mesh canaries: Atlas, Enterprise Pricing and the private draft never appear in sections, inbox, counts or digests |
| **Stale authorization** | Access is revoked between the tick and delivery | The digest content is computed in `DeliveryService` at delivery, not when the tick enqueues it | A test that revokes a grant between emit and deliver |
| **Cross-tenant** | The tick iterates every organization | One `runAsTenant` per organization. Members are loaded under RLS. Notifications are tenant-scoped | Noah gets only Meridian items; a Northstar id is never in his digest |
| **Surveillance creep** | Waiting on me lists reports who haven't posted | No other-person freshness, counts or timing; own work only | Tests that a manager's inbox has no items about reports' posting |
| **Confused deputy in actions** | A UI action shown that the policy engine would deny | Actions are computed server-side per item. The UI renders only those, and the write endpoints re-check | Tests that a denied action is never listed and returns 403/404 when called |
| **CSRF / replays** | Forged "mark visited" or "resolve" | Writes use the existing CSRF guard, Zod and optimistic versions | Endpoint tests |
| **Deadline predictions** | The narrative says "will ship late" | A server-side guard removes prediction sentences; nothing left to cite → standard answer | Unit tests with positive and negative examples; an eval metric |
| **Prompt injection** | An update in the brief tells the model to do something | Same untrusted-data envelope and read-only tools as Ask the Mesh | The existing BANANA-42 eval |
| **Log leakage** | Digest titles in logs | Metadata only (member id, counts, latency) | Logger-spy tests, as for Ask the Mesh |
| **Notification spam** | The tick runs every 15 minutes | A per-day dedupe key plus a skip check | Idempotency test (one digest per member per local day) |

## Phase plan

| Phase | Deliverable | Commit |
| --- | --- | --- |
| 0 | This design and a PROGRESS entry; ignore the generated `apps/web/AGENTS.md` | `docs(my-day): design for My Day brief and Waiting on me inbox` |
| 1 ✅ | Deadline guard: one tested detection module (`apps/api/src/modules/copilot/deadline-guard.ts`, shared with eval scoring) that strips prediction sentences from the draft *before* citation validation (so removed sentences lose their citations), standard answer if nothing cited remains, plus an eval deadline-prediction rate across all answers. Re-scoring the 156 saved answers: 1/156 predicted before (Elena, "unlikely to ship on time"); the guard changes exactly that one answer and none of the other 155 | `fix(copilot): server-side guard against deadline predictions` |
| 2 ✅ | Goals-at-risk evidence tool: visible goals with health, aging open blockers (≥ 7 days), unhealthy child projects, and dependency problems (confirmed vs potential), each with a record id; per-persona tests. Live eval: goals-at-risk recall **0.17 → 1.00**, leaks 0, deadline predictions 0/156. Root cause of the low baseline: the model cited as `(R1)`, which validation treated as uncited; on the retry it gave up. Parenthesized handles now count (ledger-validated) | `feat(copilot): goals-at-risk evidence tool` |
| 3 | `GET /api/me/waiting-on-me` with policy-computed actions; per-persona, restricted and tenant tests | `feat(api): Waiting on me inbox` |
| 4 | My Day page as the default landing after login (an explicit `next` and workspace switching still win), the four sections, the server-side last-visit marker, optional narrative, states, accessibility, component tests, and a Playwright journey for Maya and Daniel | `feat(web): My Day brief page` |
| 5 | One-click actions (resolve blocker with a mandatory note, quick update, dependency problem) through existing endpoints, optimistic with rollback; a new endpoint is proposed first if needed | `feat(web): one-click actions on Waiting on me` |
| 6 | Morning digest: repeatable job, time zone and opt-in, outbox plus per-recipient re-authorization, DEMO trigger; tests for scheduling, opt-out, time zones, restricted exclusion and idempotency | `feat(notifications): morning My Day digest` |
| 7 | README row, section and screenshots; fresh eval results (deadline rate, goals recall, leak rate) | `docs(my-day): README, screenshots and eval results` |
