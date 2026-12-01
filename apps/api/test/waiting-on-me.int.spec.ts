import type { INestApplication } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import { C, FORBIDDEN, plantCanaries, type CopilotPersona } from "./copilot-fixtures";
import { bootstrap, EMAIL, login, waitFor, type Client, type Seed } from "./helpers";

/**
 * GET /api/me/waiting-on-me. Every item must be something the member can already see and act on
 * through the existing API, computed for the member's own work only.
 */

const PERSONAS: CopilotPersona[] = ["maya", "daniel", "priya", "elena", "sam", "noah"];
const DAY = 86_400_000;
const ACTIVE = ["IN_PROGRESS", "IN_REVIEW", "BLOCKED"];

interface Item {
  type: "blocker" | "dependency" | "update_due" | "update_request";
  id: string;
  title: string;
  why: string;
  since: string | null;
  href: string;
  project: { id: string; name: string; key: string } | null;
  actions: string[];
  blocker?: { severity: string; state: string; version: number };
  dependency?: { state: string; isCritical: boolean; upstream: { id: string } | null; downstream: { id: string } | null };
  request?: { note: string | null };
}
interface Body {
  items: Item[];
  counts: Record<string, number>;
  staleAfterDays: number;
  generatedAt: string;
}

const ids = (items: Item[], type: Item["type"]) => items.filter((i) => i.type === type).map((i) => i.id).sort();

describe("Waiting on me", () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let seed: Seed;
  const c: Partial<Record<CopilotPersona, Client>> = {};
  const me: Partial<Record<CopilotPersona, string>> = {};

  const inbox = async (p: CopilotPersona) => (await c[p]!.get("/api/me/waiting-on-me").expect(200)).body as Body;

  beforeAll(async () => {
    ({ app, prisma, seed } = await bootstrap());
    await plantCanaries(prisma, seed);
    for (const p of PERSONAS) {
      c[p] = await login(app, EMAIL[p]);
      me[p] = (await c[p]!.get("/api/auth/me").expect(200)).body.active.membershipId as string;
    }
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it("requires a session", async () => {
    const { default: request } = await import("supertest");
    await request(app.getHttpServer()).get("/api/me/waiting-on-me").expect(401);
  });

  describe.each(PERSONAS)("%s", (p) => {
    it("matches the existing blockers, dependencies, projects and updates APIs exactly", async () => {
      const body = await inbox(p);
      const client = c[p]!;
      const mine = me[p]!;
      const projects = (await client.get("/api/projects?mine=true").expect(200)).body as Array<{ id: string; status: string; access: string; myRole: string | null }>;
      const leads = new Set(projects.filter((x) => x.myRole === "LEAD").map((x) => x.id));

      // Blockers: open, owned by me, or unowned on a project I lead.
      const blockers = (await client.get("/api/blockers?open=true").expect(200)).body as Array<{ id: string; owner: { id: string } | null; project: { id: string } | null; canManage: boolean; allowedTransitions: string[] }>;
      const expectedBlockers = blockers.filter((b) => b.owner?.id === mine || (!b.owner && b.project && leads.has(b.project.id)));
      expect(ids(body.items, "blocker")).toEqual(expectedBlockers.map((b) => b.id).sort());
      for (const b of expectedBlockers) {
        const item = body.items.find((i) => i.id === b.id)!;
        expect(item.actions.includes("resolve_blocker")).toBe(b.canManage && b.allowedTransitions.includes("RESOLVED"));
        expect(item.actions.includes("assign_blocker")).toBe(b.canManage);
        await client.get(`/api/blockers/${b.id}`).expect(200);
      }

      // Dependencies: blocked or at risk, I own the edge or lead the upstream project.
      const graph = (await client.get("/api/dependencies").expect(200)).body as { edges: Array<{ id: string; state: string; owner: { id: string } | null; upstreamId: string; canEdit: boolean }> };
      const expectedDeps = graph.edges.filter((e) => ["BLOCKED", "AT_RISK"].includes(e.state) && (e.owner?.id === mine || leads.has(e.upstreamId)));
      expect(ids(body.items, "dependency")).toEqual(expectedDeps.map((e) => e.id).sort());
      for (const e of expectedDeps) expect(body.items.find((i) => i.id === e.id)!.actions).toEqual(e.canEdit ? ["update_dependency"] : []);

      // Updates due: my active projects with no published update from me inside the threshold.
      const updates = (await client.get(`/api/updates?authorId=${mine}&limit=100`).expect(200)).body as Array<{ project: { id: string } | null; publishedAt: string }>;
      const now = Date.parse(body.generatedAt);
      const fresh = new Set(updates.filter((u) => u.project && now - Date.parse(u.publishedAt) <= body.staleAfterDays * DAY).map((u) => u.project!.id));
      const expectedDue = projects.filter((x) => ACTIVE.includes(x.status) && x.access === "details" && x.myRole && x.myRole !== "VIEWER" && !fresh.has(x.id));
      expect(ids(body.items, "update_due")).toEqual(expectedDue.map((x) => x.id).sort());
      for (const i of body.items.filter((x) => x.type === "update_due")) expect(i.actions).toEqual(["share_update"]);

      // Counts are derived from the items only.
      expect(body.counts.total).toBe(body.items.length);
      for (const t of ["blocker", "dependency", "update_due", "update_request"] as const) expect(body.counts[t]).toBe(body.items.filter((i) => i.type === t).length);
    });

    it("never carries restricted content", async () => {
      const text = JSON.stringify(await inbox(p));
      for (const canary of FORBIDDEN[p]) expect(text).not.toContain(canary);
    });

    it("only describes my own work, in neutral language", async () => {
      const body = await inbox(p);
      const mine = me[p]!;
      const roles = new Map(((await c[p]!.get("/api/projects?mine=true").expect(200)).body as Array<{ id: string; myRole: string | null }>).map((x) => [x.id, x.myRole]));
      for (const i of body.items) {
        expect(i.since === null || !Number.isNaN(Date.parse(i.since))).toBe(true);
        expect(i.why).not.toMatch(/hasn't|has not|late|overdue|response time|inactive|productiv|score/i);
        if (i.type === "update_due") expect(roles.get(i.id)).toBeTruthy();
      }
      // A manager's inbox never lists reports' posting: no item is about another person's updates.
      expect(body.items.every((i) => i.type !== "update_due" || roles.has(i.id))).toBe(true);
      expect(JSON.stringify(body)).not.toContain(`"authorId"`);
      expect(mine).toBeTruthy();
    });
  });

  it("has real items in the seeded data, so the parity checks aren't vacuous", async () => {
    expect((await inbox("daniel")).counts.dependency).toBeGreaterThan(0);
    expect((await inbox("elena")).counts.blocker).toBeGreaterThan(0);
    expect((await inbox("noah")).counts.blocker).toBeGreaterThan(0);
    for (const p of ["maya", "daniel", "elena", "sam", "noah"] as const) expect((await inbox(p)).counts.update_due).toBeGreaterThan(0);
  });

  it("includes Atlas work for Elena, who leads it, and for nobody else", async () => {
    const elena = await inbox("elena");
    expect(JSON.stringify(elena)).toContain(C.atlasBlocker);
    expect(JSON.stringify(elena)).toContain(C.atlasDep);
    for (const p of ["maya", "daniel", "priya", "sam", "noah"] as const) {
      const text = JSON.stringify(await inbox(p));
      expect(text).not.toContain(seed.work.projects.ATL!);
      expect(text).not.toContain("Atlas");
    }
  });

  it("treats a restricted blocker assigned elsewhere the same as one that doesn't exist", async () => {
    const before = await inbox("maya");
    const hidden = await prisma.blocker.create({
      data: { organizationId: seed.northstar.orgId, title: "Restricted vendor review", projectId: seed.work.projects.ATL!, reporterId: seed.northstar.people.elena!, ownerId: seed.northstar.people.elena!, severity: "CRITICAL", state: "ASSIGNED", visibility: "PROJECT" },
    });
    try {
      const after = await inbox("maya");
      expect(after.items.map((i) => i.id)).toEqual(before.items.map((i) => i.id));
      expect(after.counts).toEqual(before.counts);
      expect(ids((await inbox("elena")).items, "blocker")).toContain(hidden.id);
    } finally {
      await prisma.blocker.delete({ where: { id: hidden.id } });
    }
  });

  it("lists a dependency I own without an action when I can't edit either project", async () => {
    const projects = (await c.maya!.get("/api/projects").expect(200)).body as Array<{ id: string; canEdit: boolean }>;
    const existing = await prisma.dependency.findMany({ select: { upstreamProjectId: true, downstreamProjectId: true } });
    const taken = new Set(existing.flatMap((d) => [`${d.upstreamProjectId}:${d.downstreamProjectId}`, `${d.downstreamProjectId}:${d.upstreamProjectId}`]));
    const readOnly = projects.filter((x) => !x.canEdit);
    let pair: [string, string] | null = null;
    for (const a of readOnly) for (const b of readOnly) if (!pair && a.id !== b.id && !taken.has(`${a.id}:${b.id}`)) pair = [a.id, b.id];
    expect(pair).not.toBeNull();
    const dep = await prisma.dependency.create({
      data: { organizationId: seed.northstar.orgId, upstreamProjectId: pair![0], downstreamProjectId: pair![1], description: "Shared review slot", ownerId: me.maya!, state: "BLOCKED", createdById: seed.northstar.people.elena! },
    });
    try {
      const item = (await inbox("maya")).items.find((i) => i.id === dep.id)!;
      expect(item).toBeDefined();
      expect(item.type).toBe("dependency");
      expect(item.actions).toEqual([]);
      await c.maya!.patch(`/api/dependencies/${dep.id}`, { state: "RESOLVED" }).expect(403);
    } finally {
      await prisma.dependency.delete({ where: { id: dep.id } });
    }
  });

  describe("one-click actions go through the existing write endpoints", () => {
    it("resolves a listed blocker only with a resolution note, and it leaves the inbox", async () => {
      const blocker = await prisma.blocker.create({
        data: { organizationId: seed.northstar.orgId, title: "One-click resolve test", projectId: seed.work.projects.ATL!, reporterId: seed.northstar.people.elena!, severity: "LOW", state: "OPEN", visibility: "PROJECT" },
      });
      const item = (await inbox("elena")).items.find((i) => i.id === blocker.id)!;
      expect(item.actions).toContain("resolve_blocker");
      const res = await c.elena!.post(`/api/blockers/${blocker.id}/transition`, { state: "RESOLVED", version: item.blocker!.version }).expect(422);
      expect(res.body.code).toBe("RESOLUTION_REQUIRED");
      await c.elena!.post(`/api/blockers/${blocker.id}/transition`, { state: "RESOLVED", version: item.blocker!.version, resolutionNotes: "Data room opened" }).expect(200);
      expect(ids((await inbox("elena")).items, "blocker")).not.toContain(blocker.id);
      // A stale version is a conflict, so the UI can roll back.
      await c.elena!.post(`/api/blockers/${blocker.id}/transition`, { state: "REOPENED", version: item.blocker!.version }).expect(409);
      // The audit log records it; nobody without access sees the blocker at all.
      expect(await prisma.auditEvent.count({ where: { action: "blocker.resolved", resourceId: blocker.id } })).toBe(1);
      await c.maya!.post(`/api/blockers/${blocker.id}/transition`, { state: "REOPENED", version: item.blocker!.version + 1 }).expect(404);
    });

    it("changes a listed dependency's state, and a resolved one leaves the inbox", async () => {
      const item = (await inbox("daniel")).items.find((i) => i.type === "dependency" && i.actions.includes("update_dependency"))!;
      expect(item).toBeDefined();
      const before = item.dependency!.state;
      try {
        await c.daniel!.patch(`/api/dependencies/${item.id}`, { state: "BLOCKED" }).expect(200);
        expect((await inbox("daniel")).items.find((i) => i.id === item.id)?.dependency?.state).toBe("BLOCKED");
        await c.daniel!.patch(`/api/dependencies/${item.id}`, { state: "RESOLVED" }).expect(200);
        expect(ids((await inbox("daniel")).items, "dependency")).not.toContain(item.id);
        await c.daniel!.patch(`/api/dependencies/${item.id}`, { state: "NOT_A_STATE" }).expect(400);
      } finally {
        await c.daniel!.patch(`/api/dependencies/${item.id}`, { state: before }).expect(200);
      }
    });

    it("clears an update that was due once I share a quick update", async () => {
      const due = (await inbox("sam")).items.find((i) => i.type === "update_due")!;
      expect(due.actions).toEqual(["share_update"]);
      await c.sam!.post("/api/updates", { publish: true, projectId: due.id, currentFocus: "Quick update from My Day", stage: "DEVELOPMENT", visibility: "PROJECT" }).expect(201);
      expect(ids((await inbox("sam")).items, "update_due")).not.toContain(due.id);
    });
  });

  describe("update requests", () => {
    let requester: CopilotPersona;

    beforeAll(async () => {
      const line = await prisma.reportingLine.findFirstOrThrow({ where: { reportId: me.maya!, type: "PRIMARY", endedAt: null } });
      const found = (Object.keys(me) as CopilotPersona[]).find((p) => me[p] === line.managerId);
      if (!found) throw new Error("Maya's manager isn't one of the test personas");
      requester = found;
      await prisma.notification.deleteMany({ where: { recipientId: me.maya!, type: "UPDATE_REQUESTED" } });
    });

    it("shows a manager's request until I publish an update", async () => {
      await c[requester]!.post(`/api/people/${me.maya}/request-update`, { note: "Quick check-in on checkout" }).expect(200);
      const found = await waitFor(async () => (await inbox("maya")).items.find((i) => i.type === "update_request"));
      expect(found.request?.note).toBe("Quick check-in on checkout");
      expect(found.actions).toEqual(["share_update"]);
      expect(found.why).toBe("Asked for a progress update");

      // The requester's own inbox has nothing about Maya.
      expect(JSON.stringify(await inbox(requester))).not.toContain(me.maya!);

      await c.maya!.post("/api/updates", { publish: true, stage: "DEVELOPMENT", currentFocus: "Checkout polish", visibility: "TEAM" }).expect(201);
      expect(ids((await inbox("maya")).items, "update_request")).toEqual([]);
    });

    it("ignores requests older than 14 days", async () => {
      const old = await prisma.notification.create({
        data: { organizationId: seed.northstar.orgId, recipientId: me.maya!, type: "UPDATE_REQUESTED", title: "Old request", dedupeKey: `test-old-${Date.now()}`, createdAt: new Date(Date.now() - 20 * DAY) },
      });
      try {
        expect(ids((await inbox("maya")).items, "update_request")).not.toContain(old.id);
      } finally {
        await prisma.notification.delete({ where: { id: old.id } });
      }
    });

    it("never shows another tenant's notification, even one aimed at my membership id", async () => {
      const foreign = await prisma.notification.create({
        data: { organizationId: seed.meridian.orgId, recipientId: me.maya!, type: "UPDATE_REQUESTED", title: "Cross-tenant request", dedupeKey: `test-x-${Date.now()}` },
      });
      try {
        const text = JSON.stringify(await inbox("maya"));
        expect(text).not.toContain(foreign.id);
        expect(text).not.toContain("Cross-tenant request");
      } finally {
        await prisma.notification.delete({ where: { id: foreign.id } });
      }
    });
  });

  it("keeps Noah inside Meridian", async () => {
    const body = await inbox("noah");
    const northstarProjects = await prisma.project.findMany({ where: { organizationId: seed.northstar.orgId }, select: { id: true } });
    const northstarIds = new Set([...northstarProjects.map((x) => x.id), ...(Object.values(seed.northstar.people) as string[])]);
    for (const i of body.items) {
      expect(northstarIds.has(i.id)).toBe(false);
      if (i.project) expect(northstarIds.has(i.project.id)).toBe(false);
    }
  });
});
