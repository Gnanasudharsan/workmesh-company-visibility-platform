import type { INestApplication } from "@nestjs/common";
import type { PrismaClient } from "@prisma/client";
import { resetConfigCache } from "../src/config";
import { DIGEST_EVENT, DIGEST_TYPE, digestKey, MyDayDigestService } from "../src/modules/me/digest.service";
import { DeliveryService } from "../src/modules/notifications/delivery.service";
import { C, FORBIDDEN, plantCanaries, type CopilotPersona } from "./copilot-fixtures";
import { bootstrap, EMAIL, login, type Client, type Seed } from "./helpers";

/**
 * The morning My Day digest: scheduled per member's local morning, delivered through the outbox
 * and rebuilt with the recipient's own AuthContext, one per member per local day.
 */

const PERSONAS: CopilotPersona[] = ["maya", "daniel", "priya", "elena", "sam", "noah"];
const ZONES: Record<CopilotPersona, string | null> = {
  maya: "America/New_York", // 07:30 at 12:30Z, 08:30 at 13:30Z
  daniel: "Asia/Tokyo", // 21:30 at 12:30Z
  priya: "Not/AZone", // invalid → default UTC
  elena: "Asia/Kolkata",
  sam: "Europe/London",
  noah: "Pacific/Auckland", // 01:30 on 2026-12-03 at 12:30Z; 08:30 at 19:30Z
};
const EARLY = new Date("2026-12-02T12:30:00Z");
const LATER = new Date("2026-12-02T13:30:00Z");

describe("My Day morning digest", () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let seed: Seed;
  let digest: MyDayDigestService;
  let delivery: DeliveryService;
  const c: Partial<Record<CopilotPersona, Client>> = {};
  const me: Partial<Record<CopilotPersona, string>> = {};

  const events = (memberId: string) => prisma.outboxEvent.findMany({ where: { type: DIGEST_EVENT, payload: { path: ["memberId"], equals: memberId } } });
  const digests = (memberId: string) => prisma.notification.findMany({ where: { recipientId: memberId, type: DIGEST_TYPE } });
  /** Delivers every pending digest event (the inline worker may get there first; delivery is idempotent). */
  const deliverAll = async () => {
    for (const e of await prisma.outboxEvent.findMany({ where: { type: DIGEST_EVENT, processedAt: null } })) await delivery.deliver(e.id);
  };
  const reset = async () => {
    await prisma.notification.deleteMany({ where: { type: DIGEST_TYPE } });
    await prisma.outboxEvent.deleteMany({ where: { type: DIGEST_EVENT } });
  };

  beforeAll(async () => {
    ({ app, prisma, seed } = await bootstrap());
    await plantCanaries(prisma, seed);
    digest = app.get(MyDayDigestService);
    delivery = app.get(DeliveryService);
    for (const p of PERSONAS) {
      c[p] = await login(app, EMAIL[p]);
      me[p] = (await c[p]!.get("/api/auth/me").expect(200)).body.active.membershipId as string;
      await prisma.employeeProfile.update({ where: { membershipId: me[p]! }, data: { timezone: ZONES[p] } });
    }
    await reset();
  });

  afterAll(async () => {
    await reset();
    await app.close();
    await prisma.$disconnect();
  });

  it("is due at 08:00 in each member's own time zone, falling back to UTC for an invalid zone", async () => {
    await digest.tick(EARLY);
    expect(await events(me.maya!)).toHaveLength(0); // 07:30 in New York
    expect((await events(me.daniel!)).map((e) => (e.payload as { localDate: string }).localDate)).toEqual(["2026-12-02"]);
    expect((await events(me.priya!)).map((e) => (e.payload as { localDate: string }).localDate)).toEqual(["2026-12-02"]); // 12:30 UTC
    expect(await events(me.noah!)).toHaveLength(0); // 01:30 the next morning in Auckland

    await digest.tick(LATER);
    expect((await events(me.maya!)).map((e) => (e.payload as { localDate: string }).localDate)).toEqual(["2026-12-02"]);
    // Later ticks the same day don't emit again.
    expect(await events(me.daniel!)).toHaveLength(1);
    expect(await digest.tick(new Date("2026-12-02T14:30:00Z"))).toBe(0);

    // 08:30 on 2026-12-03 in Auckland: Noah's digest is for his own local date.
    await digest.tick(new Date("2026-12-02T19:30:00Z"));
    expect((await events(me.noah!)).map((e) => (e.payload as { localDate: string }).localDate)).toEqual(["2026-12-03"]);
  });

  it("delivers one notification per member per local day, even if delivery runs twice", async () => {
    await deliverAll();
    for (const p of ["maya", "daniel", "priya", "noah"] as const) {
      const rows = await digests(me[p]!);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.link).toBe("/my-day");
    }
    const [event] = await events(me.maya!);
    await prisma.outboxEvent.update({ where: { id: event!.id }, data: { processedAt: null } });
    await delivery.deliver(event!.id);
    // A duplicate event for the same member and day can't create a second digest either.
    const dup = await prisma.outboxEvent.create({ data: { organizationId: seed.northstar.orgId, type: DIGEST_EVENT, payload: { memberId: me.maya!, localDate: "2026-12-02" } } });
    await delivery.deliver(dup.id);
    const rows = await digests(me.maya!);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dedupeKey).toBe(digestKey(me.maya!, "2026-12-02"));
  });

  it("only mentions what the recipient can open, with counts from their own inbox", async () => {
    for (const p of PERSONAS) {
      const rows = await digests(me[p]!);
      const text = rows.map((r) => `${r.title}\n${r.body ?? ""}`).join("\n");
      for (const canary of FORBIDDEN[p]) expect(text).not.toContain(canary);
      if (p !== "elena") expect(text).not.toContain("Atlas");
      const inbox = (await c[p]!.get("/api/me/waiting-on-me").expect(200)).body as { counts: { total: number } };
      for (const r of rows) {
        expect(r.title).toBe(inbox.counts.total ? `My Day: ${inbox.counts.total} ${inbox.counts.total === 1 ? "item" : "items"} waiting on you` : "My Day: nothing waiting on you");
        expect(r.organizationId).toBe(p === "noah" ? seed.meridian.orgId : seed.northstar.orgId);
      }
    }
  });

  it("can include Atlas for Elena, who leads it", async () => {
    await prisma.outboxEvent.create({ data: { organizationId: seed.northstar.orgId, type: DIGEST_EVENT, payload: { memberId: me.elena!, localDate: "2026-12-04" } } });
    await deliverAll();
    const text = (await digests(me.elena!)).map((r) => r.body ?? "").join("\n");
    expect(text).toContain(C.atlasBlocker);
  });

  it("is opt-out through the existing notification settings, checked again at delivery", async () => {
    await c.sam!.put("/api/notifications/preferences", { preferences: [{ type: DIGEST_TYPE, inApp: false }] }).expect(200);
    const prefs = (await c.sam!.get("/api/notifications/preferences").expect(200)).body as Array<{ type: string; inApp: boolean }>;
    expect(prefs.find((x) => x.type === DIGEST_TYPE)).toEqual({ type: DIGEST_TYPE, inApp: false });
    await prisma.outboxEvent.deleteMany({ where: { type: DIGEST_EVENT, payload: { path: ["memberId"], equals: me.sam! } } });
    await prisma.notification.deleteMany({ where: { recipientId: me.sam!, type: DIGEST_TYPE } });

    await digest.tick(LATER);
    expect(await events(me.sam!)).toHaveLength(0);
    // An event queued before opting out is dropped at delivery.
    await prisma.outboxEvent.create({ data: { organizationId: seed.northstar.orgId, type: DIGEST_EVENT, payload: { memberId: me.sam!, localDate: "2026-12-02" } } });
    await deliverAll();
    expect(await digests(me.sam!)).toHaveLength(0);
    await c.sam!.put("/api/notifications/preferences", { preferences: [{ type: DIGEST_TYPE, inApp: true }] }).expect(200);
  });

  it("skips members who were deactivated before delivery", async () => {
    const leo = seed.northstar.people.leo!;
    await prisma.notification.deleteMany({ where: { recipientId: leo, type: DIGEST_TYPE } });
    const ev = await prisma.outboxEvent.create({ data: { organizationId: seed.northstar.orgId, type: DIGEST_EVENT, payload: { memberId: leo, localDate: "2026-12-05" } } });
    await prisma.membership.update({ where: { id: leo }, data: { status: "DEACTIVATED" } });
    try {
      await delivery.deliver(ev.id);
      expect(await digests(leo)).toHaveLength(0);
      expect((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: ev.id } })).processedAt).not.toBeNull();
    } finally {
      await prisma.membership.update({ where: { id: leo }, data: { status: "ACTIVE" } });
    }
  });

  it("can't be delivered into another tenant: a member id from another org gets nothing", async () => {
    const ev = await prisma.outboxEvent.create({ data: { organizationId: seed.meridian.orgId, type: DIGEST_EVENT, payload: { memberId: me.maya!, localDate: "2026-12-06" } } });
    await delivery.deliver(ev.id);
    expect((await digests(me.maya!)).filter((r) => r.dedupeKey.endsWith("2026-12-06"))).toHaveLength(0);
  });

  describe("DEMO_MODE trigger", () => {
    const withEnv = async (env: Record<string, string>, fn: () => Promise<void>) => {
      const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
      Object.assign(process.env, env);
      resetConfigCache();
      try {
        await fn();
      } finally {
        for (const [k, v] of Object.entries(saved)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
        resetConfigCache();
      }
    };

    it("queues today's digest for the signed-in member once, through the outbox", async () => {
      await prisma.outboxEvent.deleteMany({ where: { type: DIGEST_EVENT, payload: { path: ["memberId"], equals: me.priya! } } });
      const first = await c.priya!.post("/api/me/my-day/dev/digest", {}).expect(200);
      expect(first.body.queued).toBe(true);
      expect((await c.priya!.post("/api/me/my-day/dev/digest", {}).expect(200)).body).toEqual({ queued: false, localDate: first.body.localDate });
      expect(await events(me.priya!)).toHaveLength(1);
      await c.priya!.agent.post("/api/me/my-day/dev/digest").set("Origin", "http://localhost:3002").send({}).expect(403); // CSRF
      await c.priya!.post("/api/me/my-day/dev/digest", { memberId: me.maya }).expect(400); // no other member
    });

    it("is 404 outside DEMO_MODE", async () => {
      await withEnv({ DEMO_MODE: "false" }, async () => {
        await c.priya!.post("/api/me/my-day/dev/digest", {}).expect(404);
      });
    });
  });
});
