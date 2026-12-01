import { z } from "zod";
import type { ReadApi } from "../facade";
import { defineTool, NOT_FOUND, person, ref, resolvePerson, RISKY_HEALTH, trunc } from "./common";

export const personWork = defineTool({
  name: "person_work",
  description:
    "What a person is working on: their role, teams and manager, the projects they're on, open work items assigned to them, and their recent published progress updates. Describes work only.",
  input: z.strictObject({ person: z.string().trim().min(1).max(120).describe("Person name or id, or 'me' for the signed-in user") }),
  async run(api: ReadApi, input) {
    const id = await resolvePerson(api, input.person);
    if (!id) return NOT_FOUND;
    const p = await api.person(id);
    return {
      found: true,
      person: {
        ...ref("person", p),
        jobTitle: p.title,
        location: p.location,
        responsibilities: p.responsibilities.slice(0, 10),
        teams: p.teams.map((t) => ref("team", t)),
        manager: person(p.manager),
        projects: p.projects.slice(0, 15).map((pr) => ({ ...ref("project", pr), status: pr.status, health: pr.health, role: pr.role })),
        assignments: p.assignments.slice(0, 20).map((a) => ({
          ...ref("work_item", a),
          status: a.status,
          dueDate: a.dueDate,
          project: ref("project", a.project),
          milestone: ref("milestone", a.milestone),
        })),
        recentUpdates: p.recentUpdates.map((u) => ({
          type: "update" as const,
          id: u.id,
          title: trunc(u.currentFocus, 160)!,
          stage: u.stage,
          completed: trunc(u.completed),
          nextSteps: trunc(u.nextSteps),
          helpNeeded: trunc(u.helpNeeded),
          publishedAt: u.publishedAt,
          project: ref("project", u.project),
        })),
      },
    };
  },
});

/** Drops empty lists (and a dependency section with nothing in it) so the model reads only evidence. */
function compact<T extends Record<string, unknown>>(o: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (Array.isArray(v) && !v.length) continue;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const inner = compact(v as Record<string, unknown>);
      if (!Object.keys(inner).length) continue;
      out[k] = inner;
    } else out[k] = v;
  }
  return out as Partial<T>;
}

/** An open blocker this old is "aging" evidence for its goal. */
export const AGING_BLOCKER_DAYS = 7;
const MAX_ITEMS = 6;

/**
 * Evidence for "which goals are at risk and why": every visible goal with its health roll-up and,
 * for each one, the unhealthy projects under it with WorkMesh's computed reasons, aging open
 * blockers on its projects, and dependency problems on its projects, with confirmed problems kept
 * apart from potential impact. Every item is a record with its id. It states evidence only: no
 * forecast of whether a goal will be met.
 */
export const goalsAtRisk = defineTool({
  name: "goals_at_risk",
  description:
    "Which company goals are at risk and why: each goal's progress and project health, the unhealthy projects under it with their computed health reasons, open blockers older than a week on its projects, and dependency problems on its projects (confirmed problems separate from potential impact). Goals with evidence come first.",
  input: z.strictObject({}),
  async run(api: ReadApi) {
    const tree = await api.goalTree();
    if (!tree.goals.length) return NOT_FOUND;
    // Two more reads, both the viewer's own authorized lists: open blockers and the dependency graph.
    const [blockers, deps] = await Promise.all([api.blockers({ open: true }), api.dependencies()]);
    const nodes = new Map(deps.nodes.map((n) => [n.id, n]));
    const confirmed = new Map(deps.impact.confirmed.map((c) => [c.id, c.reasons]));
    const projectRef = (id: string) => ref("project", nodes.get(id) ?? null);

    const goals = tree.goals.map((g) => {
      const projects = g.initiatives.flatMap((i) => i.projects.map((p) => ({ p, initiative: i })));
      const ids = new Set(projects.map(({ p }) => p.id));
      const unhealthy = projects.filter(({ p }) => RISKY_HEALTH.includes(p.health));
      const aging = blockers
        .filter((b) => b.project && ids.has(b.project.id) && b.ageDays >= AGING_BLOCKER_DAYS)
        .sort((a, b) => b.ageDays - a.ageDays);
      const problemEdges = deps.edges.filter((e) => ids.has(e.downstreamId) && (e.state === "BLOCKED" || e.state === "AT_RISK"));
      const confirmedHere = [...ids].filter((id) => confirmed.has(id));
      const potentialHere = deps.impact.potential.filter((x) => ids.has(x.id) && !confirmed.has(x.id));
      const evidence = unhealthy.length + aging.length + problemEdges.length + confirmedHere.length;
      const base = {
        ...ref("goal", g),
        status: g.status,
        period: g.period,
        targetDate: g.targetDate,
        owner: person(g.owner),
        health: { progress: g.progress, projects: g.projectCount, unhealthyProjects: g.atRisk, blockedProjects: g.blocked },
      };
      if (!evidence) return { atRisk: false as const, goal: base };
      const detail = {
        unhealthyProjects: unhealthy.slice(0, MAX_ITEMS).map(({ p, initiative }) => ({
          ...ref("project", p),
          health: p.health,
          healthReasons: p.healthReasons,
          targetDate: p.targetDate,
          initiative: ref("initiative", initiative),
        })),
        agingBlockers: aging.slice(0, MAX_ITEMS).map((b) => ({
          ...ref("blocker", b),
          severity: b.severity,
          state: b.state,
          ageDays: b.ageDays,
          owner: person(b.owner),
          project: ref("project", b.project),
        })),
        dependencyProblems: {
          confirmed: confirmedHere.slice(0, MAX_ITEMS).map((id) => ({
            project: projectRef(id),
            reasons: confirmed.get(id)!,
            dependencies: problemEdges
              .filter((e) => e.downstreamId === id)
              .slice(0, MAX_ITEMS)
              .map((e) => ({
                type: "dependency" as const,
                id: e.id,
                title: trunc(e.description, 200)!,
                state: e.state,
                isCritical: e.isCritical,
                needBy: e.needBy,
                // Evidence, not a prediction: days between the upstream target date and the need-by date.
                slackDays: e.slackDays,
                upstream: projectRef(e.upstreamId),
              })),
          })),
          potential: potentialHere.slice(0, MAX_ITEMS).map((x) => ({
            project: projectRef(x.id),
            distance: x.distance,
            viaCritical: x.viaCritical,
            sources: x.sources.map(projectRef).filter(Boolean),
          })),
        },
      };
      return { atRisk: true as const, goal: { ...base, ...compact(detail) } };
    });
    // Shaped around the question: goals with risk evidence first and in full, the others in brief.
    // Small models otherwise read a long list of goals without an "at risk" field as "nothing found".
    const atRisk = goals.filter((g) => g.atRisk).map((g) => g.goal).sort((a, b) => b.health.unhealthyProjects - a.health.unhealthyProjects);
    const others = goals.filter((g) => !g.atRisk).map(({ goal: g }) => ({ type: g.type, id: g.id, title: g.title, status: g.status, progress: g.health.progress, projects: g.health.projects }));
    return { found: true, agingAfterDays: AGING_BLOCKER_DAYS, goalsAtRisk: atRisk, goalsWithoutRiskEvidence: others };
  },
});
