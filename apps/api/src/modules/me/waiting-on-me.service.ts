import { Injectable } from "@nestjs/common";
import type { AuthContext } from "@workmesh/core";
import { Db } from "../../common/db.service";
import { DependenciesService } from "../graph/dependencies.service";
import { BlockersService } from "../updates/blockers.service";
import { UpdatesService } from "../updates/updates.service";
import { ProjectsService } from "../work/projects.service";

const DAY = 86_400_000;
/** Update requests older than this, or older than my latest published update, are no longer waiting. */
export const UPDATE_REQUEST_WINDOW_DAYS = 14;
const MAX_PER_TYPE = 50;
/** Project statuses where progress updates are expected. */
const ACTIVE = new Set(["IN_PROGRESS", "IN_REVIEW", "BLOCKED"]);
const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export type WaitingType = "blocker" | "dependency" | "update_due" | "update_request";
/** UI actions, each backed by an existing write endpoint that re-checks authorization. */
export type WaitingAction = "resolve_blocker" | "assign_blocker" | "update_dependency" | "share_update";

export interface ProjectRef {
  id: string;
  name: string;
  key: string;
}

export interface WaitingItem {
  type: WaitingType;
  id: string;
  title: string;
  why: string;
  since: string | null;
  href: string;
  project: ProjectRef | null;
  actions: WaitingAction[];
  blocker?: { severity: string; state: string; version: number; reporter: { id: string; name: string } | null };
  dependency?: { state: string; isCritical: boolean; needBy: string | null; upstream: ProjectRef | null; downstream: ProjectRef | null };
  request?: { note: string | null };
}

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

/**
 * "Waiting on me": things that need the signed-in member's own action. Every list comes from the
 * existing services with the request's AuthContext inside the tenant transaction, so a record the
 * member can't see never reaches this inbox (and isn't counted). Items are about the member's own
 * work only: nothing here describes another person's posting or activity.
 */
@Injectable()
export class WaitingOnMeService {
  constructor(
    private readonly db: Db,
    private readonly blockers: BlockersService,
    private readonly dependencies: DependenciesService,
    private readonly projects: ProjectsService,
    private readonly updates: UpdatesService,
  ) {}

  async list(ctx: AuthContext, now = new Date()) {
    const me = ctx.membershipId;
    const [openBlockers, graph, myProjects, myUpdates, org] = await Promise.all([
      this.blockers.list(ctx, { scope: "all", open: true }),
      this.dependencies.explorer(ctx),
      this.projects.list(ctx, { mine: true }),
      this.updates.list(ctx, { authorId: me, limit: 100 }),
      this.db.tx.organization.findUnique({ where: { id: ctx.orgId }, select: { staleAfterDays: true } }),
    ]);
    const leads = (projectId: string | null | undefined) => !!projectId && ctx.projectRoles.get(projectId) === "LEAD";

    // 1. Open blockers I own, and open blockers with no owner on projects I lead.
    const blockerItems: WaitingItem[] = openBlockers
      .filter((b) => b.owner?.id === me || (!b.owner && leads(b.project?.id)))
      .sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) || a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, MAX_PER_TYPE)
      .map((b) => ({
        type: "blocker",
        id: b.id,
        title: b.title,
        why: b.owner?.id === me ? "Assigned to you" : "No owner yet, on a project you lead",
        since: iso(b.createdAt),
        href: `/blockers/${b.id}`,
        project: b.project,
        actions: [
          ...(b.canManage && b.allowedTransitions.includes("RESOLVED") ? (["resolve_blocker"] as const) : []),
          ...(b.canManage ? (["assign_blocker"] as const) : []),
        ],
        blocker: { severity: b.severity, state: b.state, version: b.version, reporter: b.reporter ? { id: b.reporter.id, name: b.reporter.name } : null },
      }));

    // 2. Dependency problems where others wait on work I own: I own the edge or lead the upstream project.
    const nodes = new Map(graph.nodes.map((p) => [p.id, { id: p.id, name: p.name, key: p.key }]));
    const dependencyItems: WaitingItem[] = graph.edges
      .filter((e) => (e.state === "BLOCKED" || e.state === "AT_RISK") && (e.owner?.id === me || leads(e.upstreamId)))
      .sort((a, b) => (a.state === "BLOCKED" ? 0 : 1) - (b.state === "BLOCKED" ? 0 : 1) || Number(b.isCritical) - Number(a.isCritical))
      .slice(0, MAX_PER_TYPE)
      .map((e) => {
        const upstream = nodes.get(e.upstreamId) ?? null;
        const downstream = nodes.get(e.downstreamId) ?? null;
        const state = e.state === "BLOCKED" ? "Blocked" : "At risk";
        return {
          type: "dependency",
          id: e.id,
          title: e.description,
          why:
            e.owner?.id === me
              ? `${state}: ${downstream?.name ?? "A project"} is waiting on this, and you own it`
              : `${state}: ${downstream?.name ?? "A project"} is waiting on ${upstream?.name ?? "a project"}, which you lead`,
          since: iso(e.updatedAt),
          href: `/dependencies?projectId=${e.downstreamId}`,
          project: upstream,
          actions: e.canEdit ? ["update_dependency"] : [],
          dependency: { state: e.state, isCritical: e.isCritical, needBy: iso(e.needBy), upstream, downstream },
        };
      });

    // 3. My active projects with no published update from me within the org's freshness threshold.
    const staleDays = org?.staleAfterDays ?? 7;
    const lastByProject = new Map<string, Date>();
    for (const u of myUpdates) {
      if (!u.project || !u.publishedAt) continue;
      const prev = lastByProject.get(u.project.id);
      if (!prev || u.publishedAt > prev) lastByProject.set(u.project.id, u.publishedAt);
    }
    const dueItems: WaitingItem[] = myProjects
      .filter((p) => ACTIVE.has(p.status) && p.access === "details" && p.myRole && p.myRole !== "VIEWER")
      .map((p) => ({ p, last: lastByProject.get(p.id) ?? null }))
      .filter(({ last }) => !last || now.getTime() - last.getTime() > staleDays * DAY)
      .sort((a, b) => (a.last?.getTime() ?? 0) - (b.last?.getTime() ?? 0))
      .slice(0, MAX_PER_TYPE)
      .map(({ p, last }) => ({
        type: "update_due",
        id: p.id,
        title: p.name,
        why: last ? "No recent update from you on this project" : "No update from you on this project yet",
        since: iso(last),
        href: `/projects/${p.id}`,
        project: { id: p.id, name: p.name, key: p.key },
        actions: ["share_update"],
      }));

    // 4. Update requests addressed to me: my own UPDATE_REQUESTED notifications (already
    //    re-authorized at delivery), recent, and newer than my latest published update.
    const latestPublished = myUpdates.reduce<Date | null>((m, u) => (u.publishedAt && (!m || u.publishedAt > m) ? u.publishedAt : m), null);
    const windowStart = new Date(now.getTime() - UPDATE_REQUEST_WINDOW_DAYS * DAY);
    const after = latestPublished && latestPublished > windowStart ? latestPublished : windowStart;
    const requests = await this.db.tx.notification.findMany({
      where: { recipientId: me, type: "UPDATE_REQUESTED", createdAt: { gt: after } },
      orderBy: { createdAt: "desc" },
      take: MAX_PER_TYPE,
    });
    const requestItems: WaitingItem[] = requests.map((n) => ({
      type: "update_request",
      id: n.id,
      title: n.title,
      why: "Asked for a progress update",
      since: iso(n.createdAt),
      href: "/my-work?tab=updates",
      project: null,
      actions: ["share_update"],
      request: { note: n.body ?? null },
    }));

    const items = [...requestItems, ...blockerItems, ...dependencyItems, ...dueItems];
    return {
      items,
      counts: {
        total: items.length,
        blocker: blockerItems.length,
        dependency: dependencyItems.length,
        update_due: dueItems.length,
        update_request: requestItems.length,
      },
      staleAfterDays: staleDays,
      generatedAt: now.toISOString(),
    };
  }
}
