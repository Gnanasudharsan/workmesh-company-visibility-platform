import { Injectable, Logger } from "@nestjs/common";
import type { OutboxEvent } from "@prisma/client";
import { Db } from "../../common/db.service";
import { EventsService } from "../../common/events.service";
import { config } from "../../config";
import { RealtimePublisher } from "../notifications/realtime.publisher";
import { AuthzService } from "../policy/authz.service";
import { MyDayService } from "./my-day.service";

export const DIGEST_TYPE = "MY_DAY_DIGEST";
export const DIGEST_EVENT = "my_day.digest";

/** IANA zone, falling back to the configured default (then UTC) when missing or invalid. */
export function zoneOf(tz: string | null | undefined): string {
  for (const z of [tz, config().DIGEST_DEFAULT_TIMEZONE, "UTC"]) {
    if (!z) continue;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: z });
      return z;
    } catch {
      // not a zone the runtime knows; try the next one
    }
  }
  return "UTC";
}

/** Local calendar date (YYYY-MM-DD) and hour in a zone. DST is handled by the runtime's tz data. */
export function localParts(zone: string, now: Date): { date: string; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export const digestKey = (memberId: string, localDate: string) => `${DIGEST_TYPE}:${memberId}:${localDate}`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The morning My Day digest. A scheduled tick emits one outbox event per member per local day;
 * delivery rebuilds that member's brief with their own AuthContext, so the digest can only mention
 * what they can open. Only counts and their own item titles are included.
 */
@Injectable()
export class MyDayDigestService {
  private readonly logger = new Logger("MyDayDigest");

  constructor(
    private readonly db: Db,
    private readonly events: EventsService,
    private readonly authz: AuthzService,
    private readonly myDay: MyDayService,
    private readonly realtime: RealtimePublisher,
  ) {}

  /**
   * Finds members whose local time is past the digest hour and who haven't had today's digest,
   * and emits an outbox event for each. Catching up later the same local day covers downtime.
   */
  async tick(now = new Date()) {
    const hour = config().MY_DAY_DIGEST_HOUR;
    const orgs = await this.db.system.organization.findMany({ select: { id: true } });
    let emitted = 0;
    for (const org of orgs) {
      emitted += await this.db.runAsTenant(org.id, async () => {
        const [members, muted, recent] = await Promise.all([
          this.db.tx.membership.findMany({ where: { status: "ACTIVE" }, select: { id: true, profile: { select: { timezone: true } } } }),
          this.db.tx.notificationPreference.findMany({ where: { type: DIGEST_TYPE, inApp: false }, select: { membershipId: true } }),
          this.db.tx.outboxEvent.findMany({ where: { type: DIGEST_EVENT, createdAt: { gte: new Date(now.getTime() - 3 * 86_400_000) } }, select: { payload: true } }),
        ]);
        const off = new Set(muted.map((m) => m.membershipId));
        const done = new Set(recent.map((e) => digestKey(String((e.payload as Record<string, unknown>).memberId), String((e.payload as Record<string, unknown>).localDate))));
        let n = 0;
        for (const m of members) {
          if (off.has(m.id)) continue;
          const local = localParts(zoneOf(m.profile?.timezone), now);
          if (local.hour < hour || done.has(digestKey(m.id, local.date))) continue;
          await this.events.emit(DIGEST_EVENT, { memberId: m.id, localDate: local.date });
          n++;
        }
        return n;
      });
    }
    if (emitted) this.logger.log({ event: "my_day.digest.tick", emitted });
    return emitted;
  }

  /**
   * DEMO_MODE trigger for one member: today's digest through the same outbox path, regardless of
   * the hour. Still one per member per local day.
   */
  async trigger(memberId: string, now = new Date()) {
    const profile = await this.db.tx.employeeProfile.findUnique({ where: { membershipId: memberId }, select: { timezone: true } });
    const localDate = localParts(zoneOf(profile?.timezone), now).date;
    const existing = await this.db.tx.outboxEvent.findFirst({ where: { type: DIGEST_EVENT, AND: [{ payload: { path: ["memberId"], equals: memberId } }, { payload: { path: ["localDate"], equals: localDate } }] } });
    if (existing) return { queued: false, localDate };
    await this.events.emit(DIGEST_EVENT, { memberId, localDate });
    return { queued: true, localDate };
  }

  /** Delivery of one digest event, re-authorized for its recipient. Idempotent per member and day. */
  async deliver(event: OutboxEvent): Promise<"delivered" | "skipped"> {
    const { memberId, localDate } = event.payload as { memberId: string; localDate: string };
    // 1. Who is the recipient now? Inactive members and members who turned the digest off get nothing.
    const loaded = await this.db.runAsTenant(event.organizationId, async () => {
      const m = await this.db.tx.membership.findUnique({ where: { id: memberId }, select: { status: true, userId: true, profile: { select: { timezone: true } } } });
      if (!m || m.status !== "ACTIVE") return null;
      const pref = await this.db.tx.notificationPreference.findUnique({ where: { membershipId_type: { membershipId: memberId, type: DIGEST_TYPE } } });
      if (pref && !pref.inApp) return null;
      const auth = await this.authz.load(event.organizationId, memberId, m.userId);
      return auth ? { ...auth, zone: zoneOf(m.profile?.timezone) } : null;
    });
    let created = 0;
    if (loaded) {
      // 2. Build their brief with their own AuthContext, in its own tenant transaction.
      created = await this.db.runAsTenant(
        event.organizationId,
        async () => {
          const brief = await this.myDay.brief(loaded.ctx);
          const content = render(brief, (at) => localParts(loaded.zone, new Date(at)).date === localDate);
          if (!content) return 0;
          const res = await this.db.tx.notification.createMany({
            data: [{ organizationId: event.organizationId, recipientId: memberId, type: DIGEST_TYPE, title: content.title.slice(0, 200), body: content.body?.slice(0, 500) ?? null, link: "/my-day", entityType: "my_day", entityId: memberId, actorId: null, dedupeKey: digestKey(memberId, localDate) }],
            skipDuplicates: true,
          });
          return res.count;
        },
        { auth: loaded.ctx, scope: loaded.scope, requestId: event.correlationId ?? undefined },
      );
    }
    await this.db.system.outboxEvent.update({ where: { id: event.id }, data: { processedAt: new Date(), attempts: { increment: 1 }, lastError: null } });
    if (created) await this.realtime.publish(event.organizationId, [memberId], { type: DIGEST_EVENT, entityIds: {}, notifications: true, correlationId: event.correlationId });
    // Metadata only: never the digest's text.
    this.logger.log({ event: "my_day.digest.delivered", memberId, created });
    return created ? "delivered" : "skipped";
  }
}

type Brief = Awaited<ReturnType<MyDayService["brief"]>>;

/** Counts and the member's own Waiting on me titles. Nothing to say → no notification. */
export function render(brief: Brief, isToday: (at: string) => boolean): { title: string; body: string | null } | null {
  const waiting = brief.waiting.counts.total;
  const changes = brief.changes.total;
  const blocking = brief.blocking.blockers.length + brief.blocking.dependencies.confirmed.length;
  const today = brief.comingUp.meetings.filter((m) => isToday(m.scheduledAt)).length;
  if (!waiting && !changes && !blocking && !today) return null;
  const title = waiting ? `My Day: ${plural(waiting, "item")} waiting on you` : "My Day: nothing waiting on you";
  const facts = [
    changes ? `${plural(changes, "change")} on your projects` : null,
    blocking ? `${plural(blocking, "problem")} blocking your work` : null,
    today ? `${plural(today, "meeting")} today` : null,
  ].filter(Boolean);
  const titles = brief.waiting.items.slice(0, 3).map((i) => i.title);
  // One line: notification bodies are shown inline, so a line break would run the parts together.
  const body = [titles.length ? titles.join(" · ") : null, facts.length ? facts.join(", ") : null].filter(Boolean).join(" — ");
  return { title, body: body || null };
}
