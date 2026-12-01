import { Injectable } from "@nestjs/common";
import type { AuthContext } from "@workmesh/core";
import { Db } from "../../common/db.service";
import { DependenciesService } from "../graph/dependencies.service";
import { MeetingsService } from "../meetings/meetings.service";
import { BlockersService } from "../updates/blockers.service";
import { UpdatesService } from "../updates/updates.service";
import { ProjectsService } from "../work/projects.service";
import { WaitingOnMeService, type ProjectRef } from "./waiting-on-me.service";

const DAY = 86_400_000;
/** First visit: show the last day. A marker older than this is clamped, so the brief stays short. */
const FIRST_VISIT_WINDOW = DAY;
const MAX_SINCE = 14 * DAY;
const MEETINGS_AHEAD = 7 * DAY;
const DATED_AHEAD = 14 * DAY;
const MAX_CHANGES = 60;

export type ChangeKind = "update" | "blocker_opened" | "blocker_resolved" | "blocker_changed" | "decision" | "field_change";

export interface ChangeItem {
  kind: ChangeKind;
  /** Record kind and id the item links to. */
  type: "update" | "blocker" | "decision" | "project" | "milestone" | "work_item";
  id: string;
  title: string;
  detail: string | null;
  at: string;
  href: string;
  project: ProjectRef | null;
  actor: { id: string; name: string } | null;
}

const iso = (d: Date | string) => new Date(d).toISOString();
const ref = (p: { id: string; name: string; key: string } | null | undefined): ProjectRef | null => (p ? { id: p.id, name: p.name, key: p.key } : null);
const human = (v: string | null) => (v ? v.toLowerCase().replace(/_/g, " ") : "none");
const FIELD_LABEL: Record<string, string> = { status: "Status", targetDate: "Target date", dueDate: "Due date", ownerId: "Owner", assigneeId: "Assignee", priority: "Priority", leadId: "Lead", title: "Title", name: "Name" };

/**
 * The My Day brief: deterministic, computed for ctx.membershipId only, from the existing services
 * with the request's AuthContext inside the tenant transaction. It never depends on the copilot.
 */
@Injectable()
export class MyDayService {
  constructor(
    private readonly db: Db,
    private readonly waiting: WaitingOnMeService,
    private readonly projects: ProjectsService,
    private readonly updates: UpdatesService,
    private readonly blockers: BlockersService,
    private readonly dependencies: DependenciesService,
    private readonly meetings: MeetingsService,
  ) {}

  /** Last visit, clamped; a first visit falls back to the last 24 hours. Readable only by its member. */
  async since(ctx: AuthContext, now: Date) {
    const marker = await this.db.tx.myDayMarker.findUnique({ where: { membershipId: ctx.membershipId } });
    const floor = new Date(now.getTime() - MAX_SINCE);
    if (!marker) return { since: new Date(now.getTime() - FIRST_VISIT_WINDOW), firstVisit: true };
    return { since: marker.lastVisitedAt < floor ? floor : marker.lastVisitedAt, firstVisit: false };
  }

  async markVisit(ctx: AuthContext, now = new Date()) {
    await this.db.tx.myDayMarker.upsert({
      where: { membershipId: ctx.membershipId },
      update: { lastVisitedAt: now },
      create: { organizationId: ctx.orgId, membershipId: ctx.membershipId, lastVisitedAt: now },
    });
    return { ok: true, lastVisitedAt: now.toISOString() };
  }

  async brief(ctx: AuthContext, now = new Date()) {
    const me = ctx.membershipId;
    const { since, firstVisit } = await this.since(ctx, now);
    const [waiting, myProjects, recentUpdates, allBlockers, graph, meetings, actionItems, decisions] = await Promise.all([
      this.waiting.list(ctx, now),
      this.projects.list(ctx, { mine: true }),
      this.updates.list(ctx, { since, limit: 100 }),
      this.blockers.list(ctx, { scope: "all" }),
      this.dependencies.explorer(ctx),
      this.meetings.list(ctx, { upcoming: true }),
      this.meetings.myActionItems(ctx),
      this.meetings.decisionLog(ctx),
    ]);
    const mine = new Map(myProjects.map((p) => [p.id, ref(p)!]));
    const detailed = myProjects.filter((p) => p.access === "details").map((p) => p.id);
    const leads = (id: string | null | undefined) => !!id && ctx.projectRoles.get(id) === "LEAD";

    /* ---------------------- What changed on my work since my last visit ---------------------- */
    const changes: ChangeItem[] = [];
    for (const u of recentUpdates) {
      if (!u.project || !mine.has(u.project.id) || u.author?.id === me || !u.publishedAt) continue;
      changes.push({ kind: "update", type: "update", id: u.id, title: u.currentFocus, detail: u.author ? `Update from ${u.author.name}` : "New update", at: iso(u.publishedAt), href: `/updates/${u.id}`, project: mine.get(u.project.id)!, actor: u.author ? { id: u.author.id, name: u.author.name } : null });
    }
    // Blocker history (the same events the blocker page shows), only for blockers I can already see
    // on my projects, and not my own actions. The latest event per blocker is the change.
    const myBlockers = new Map(allBlockers.filter((b) => b.project && mine.has(b.project.id)).map((b) => [b.id, b]));
    const events = await this.db.tx.blockerEvent.findMany({
      where: { blockerId: { in: [...myBlockers.keys()] }, createdAt: { gte: since }, actorId: { not: me } },
      orderBy: { createdAt: "desc" },
    });
    const seen = new Set<string>();
    for (const e of events) {
      if (seen.has(e.blockerId)) continue;
      seen.add(e.blockerId);
      const b = myBlockers.get(e.blockerId)!;
      const kind: ChangeKind = e.toState === "RESOLVED" ? "blocker_resolved" : !e.fromState ? "blocker_opened" : "blocker_changed";
      const detail =
        kind === "blocker_resolved" ? "Blocker resolved" : kind === "blocker_opened" ? `New ${b.severity.toLowerCase()}-severity blocker` : e.fromState !== e.toState ? `Blocker is now ${human(e.toState)}` : "Blocker owner changed";
      changes.push({ kind, type: "blocker", id: b.id, title: b.title, detail, at: iso(e.createdAt), href: `/blockers/${b.id}`, project: mine.get(b.project!.id)!, actor: null });
    }
    for (const d of decisions) {
      if (!d.projectId || !mine.has(d.projectId) || d.createdAt < since) continue;
      changes.push({ kind: "decision", type: "decision", id: d.id, title: d.title, detail: d.status === "DECIDED" ? "Decision recorded" : "Decision pending", at: iso(d.createdAt), href: "/decisions", project: mine.get(d.projectId)!, actor: null });
    }
    // Status, date and ownership changes on my projects, milestones and work items (by others).
    const activity = (await Promise.all(detailed.map((id) => this.projects.activity(id)))).flat().filter((c) => c.createdAt >= since && c.actorId !== me && FIELD_LABEL[c.field]);
    const titles = await this.titles(activity, detailed);
    for (const c of activity) {
      const type = c.entityType === "PROJECT" ? "project" : c.entityType === "MILESTONE" ? "milestone" : "work_item";
      const title = type === "project" ? (mine.get(c.projectId)?.name ?? "") : (titles.get(c.entityId) ?? "");
      if (!title) continue;
      const value = /Id$/.test(c.field) ? null : /Date$/.test(c.field) && c.toValue ? c.toValue.slice(0, 10) : human(c.toValue);
      changes.push({
        kind: "field_change",
        type,
        id: c.entityId,
        title,
        detail: value ? `${FIELD_LABEL[c.field]} changed to ${value}` : `${FIELD_LABEL[c.field]} changed`,
        at: iso(c.createdAt),
        href: type === "project" ? `/projects/${c.entityId}` : type === "milestone" ? `/milestones/${c.entityId}` : `/projects/${c.projectId}`,
        project: mine.get(c.projectId) ?? null,
        actor: c.actor ? { id: c.actor.id, name: c.actor.name } : null,
      });
    }
    changes.sort((a, b) => b.at.localeCompare(a.at));

    /* ------------------------------- What's blocking my work -------------------------------- */
    const waitingIds = new Set(waiting.items.map((i) => i.id));
    const blockingBlockers = allBlockers
      .filter((b) => b.state !== "RESOLVED" && b.project && mine.has(b.project.id) && !waitingIds.has(b.id) && b.owner?.id !== me && !(leads(b.project.id) && !b.owner))
      .slice(0, 30)
      .map((b) => ({ type: "blocker" as const, id: b.id, title: b.title, severity: b.severity, state: b.state, since: iso(b.createdAt), owner: b.owner ? { id: b.owner.id, name: b.owner.name } : null, project: mine.get(b.project!.id)!, href: `/blockers/${b.id}` }));
    const nodes = new Map(graph.nodes.map((p) => [p.id, ref(p)!]));
    const problemEdges = graph.edges.filter((e) => (e.state === "BLOCKED" || e.state === "AT_RISK") && mine.has(e.downstreamId));
    const confirmed = graph.impact.confirmed
      .filter((c) => mine.has(c.id))
      .map((c) => ({
        project: mine.get(c.id)!,
        reasons: c.reasons,
        dependencies: problemEdges
          .filter((e) => e.downstreamId === c.id)
          .map((e) => ({ type: "dependency" as const, id: e.id, title: e.description, state: e.state, isCritical: e.isCritical, needBy: e.needBy ? iso(e.needBy) : null, slackDays: e.slackDays, upstream: nodes.get(e.upstreamId) ?? null, href: `/dependencies?projectId=${c.id}` })),
      }));
    const confirmedIds = new Set(confirmed.map((c) => c.project.id));
    const potential = graph.impact.potential
      .filter((p) => mine.has(p.id) && !confirmedIds.has(p.id))
      .map((p) => ({ project: mine.get(p.id)!, distance: p.distance, viaCritical: p.viaCritical, sources: p.sources.map((s) => nodes.get(s)).filter((s): s is ProjectRef => !!s) }));

    /* -------------------------------------- Coming up --------------------------------------- */
    const horizon = now.getTime() + MEETINGS_AHEAD;
    const myMeetings = meetings
      .filter((m) => m.isMine && m.status !== "CANCELLED" && m.scheduledAt.getTime() <= horizon)
      .slice(0, 10)
      .map((m) => ({ type: "meeting" as const, id: m.id, title: m.title, scheduledAt: iso(m.scheduledAt), durationMinutes: m.durationMinutes, organizer: m.organizer ? { id: m.organizer.id, name: m.organizer.name } : null, href: `/meetings/${m.id}`, briefHref: `/meetings/${m.id}` }));
    const dated = now.getTime() + DATED_AHEAD;
    const today = new Date(now.getTime() - DAY);
    const milestones = await this.db.tx.milestone.findMany({
      where: { ownerId: me, projectId: { in: detailed }, status: { in: ["PLANNED", "IN_PROGRESS"] }, dueDate: { not: null, gte: today, lte: new Date(dated) } },
      orderBy: { dueDate: "asc" },
      take: 10,
    });
    const datedItems = [
      ...milestones.map((m) => ({ type: "milestone" as const, id: m.id, title: m.title, date: iso(m.dueDate!), project: mine.get(m.projectId) ?? null, href: `/milestones/${m.id}` })),
      ...actionItems
        .filter((a) => a.dueDate && a.dueDate >= today && a.dueDate.getTime() <= dated)
        .map((a) => ({ type: "action_item" as const, id: a.id, title: a.title, date: iso(a.dueDate!), project: a.projectId ? (mine.get(a.projectId) ?? null) : null, href: a.meeting ? `/meetings/${a.meeting.id}` : "/my-work" })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      generatedAt: now.toISOString(),
      since: since.toISOString(),
      firstVisit,
      waiting,
      changes: { items: changes.slice(0, MAX_CHANGES), total: changes.length },
      blocking: { blockers: blockingBlockers, dependencies: { confirmed, potential } },
      comingUp: { meetings: myMeetings, dated: datedItems },
    };
  }

  /** Titles of milestones and work items that sit in projects the member has details access to. */
  private async titles(changes: Array<{ entityType: string; entityId: string }>, projectIds: string[]) {
    const ids = (t: string) => [...new Set(changes.filter((c) => c.entityType === t).map((c) => c.entityId))];
    const [ms, ws] = await Promise.all([
      this.db.tx.milestone.findMany({ where: { id: { in: ids("MILESTONE") }, projectId: { in: projectIds } }, select: { id: true, title: true } }),
      this.db.tx.workItem.findMany({ where: { id: { in: ids("WORK_ITEM") }, projectId: { in: projectIds } }, select: { id: true, title: true } }),
    ]);
    return new Map([...ms, ...ws].map((r) => [r.id, r.title]));
  }
}
