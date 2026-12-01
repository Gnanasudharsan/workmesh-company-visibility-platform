import { digestKey, localParts, render, zoneOf } from "./digest.service";

const at = (iso: string) => new Date(iso);

describe("digest time zones", () => {
  it("reads the local date and hour in a member's zone", () => {
    expect(localParts("Asia/Tokyo", at("2026-12-02T13:30:00Z"))).toEqual({ date: "2026-12-02", hour: 22 });
    expect(localParts("Asia/Kolkata", at("2026-12-02T02:30:00Z"))).toEqual({ date: "2026-12-02", hour: 8 });
    // Auckland is already on the next day.
    expect(localParts("Pacific/Auckland", at("2026-12-01T19:30:00Z"))).toEqual({ date: "2026-12-02", hour: 8 });
    expect(localParts("UTC", at("2026-12-02T00:05:00Z"))).toEqual({ date: "2026-12-02", hour: 0 });
  });

  it("follows daylight saving time", () => {
    // US clocks go forward on 2026-03-08: the same UTC time is an hour later in local time.
    expect(localParts("America/New_York", at("2026-03-07T12:30:00Z")).hour).toBe(7);
    expect(localParts("America/New_York", at("2026-03-08T12:30:00Z")).hour).toBe(8);
    // And back on 2026-11-01.
    expect(localParts("America/New_York", at("2026-10-31T12:30:00Z")).hour).toBe(8);
    expect(localParts("America/New_York", at("2026-11-01T12:30:00Z")).hour).toBe(7);
  });

  it("falls back to the default zone for a missing or invalid one", () => {
    expect(zoneOf("Europe/Berlin")).toBe("Europe/Berlin");
    expect(zoneOf(null)).toBe("UTC");
    expect(zoneOf("Mars/Olympus_Mons")).toBe("UTC");
    expect(zoneOf("")).toBe("UTC");
  });

  it("keys one digest per member per local day", () => {
    expect(digestKey("m1", "2026-12-02")).toBe("MY_DAY_DIGEST:m1:2026-12-02");
  });
});

describe("digest content", () => {
  const brief = (over: Partial<{ waiting: number; changes: number; blockers: number; meetingToday: boolean }> = {}) =>
    ({
      generatedAt: "2026-12-02T13:00:00.000Z",
      waiting: {
        counts: { total: over.waiting ?? 0 },
        items: Array.from({ length: over.waiting ?? 0 }, (_, i) => ({ title: `Item ${i + 1}` })),
      },
      changes: { total: over.changes ?? 0, items: [] },
      blocking: { blockers: Array.from({ length: over.blockers ?? 0 }, () => ({})), dependencies: { confirmed: [], potential: [] } },
      comingUp: { meetings: over.meetingToday ? [{ scheduledAt: "2026-12-02T15:00:00.000Z" }] : [], dated: [] },
    }) as unknown as Parameters<typeof render>[0];
  const today = (s: string) => s.startsWith("2026-12-02");

  it("says nothing when there is nothing to say", () => {
    expect(render(brief(), today)).toBeNull();
  });

  it("gives counts and up to three of the member's own titles", () => {
    expect(render(brief({ waiting: 4, changes: 1, blockers: 2, meetingToday: true }), today)).toEqual({
      title: "My Day: 4 items waiting on you",
      body: "Item 1 · Item 2 · Item 3 — 1 change on your projects, 2 problems blocking your work, 1 meeting today",
    });
    expect(render(brief({ changes: 3 }), today)).toEqual({ title: "My Day: nothing waiting on you", body: "3 changes on your projects" });
  });

  it("never forecasts or grades", () => {
    const out = JSON.stringify(render(brief({ waiting: 2, changes: 2, blockers: 1, meetingToday: true }), today));
    expect(out).not.toMatch(/late|overdue|on track|likely|will|score|behind/i);
  });
});
