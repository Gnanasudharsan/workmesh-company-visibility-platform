import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import MyDayPage from "@/app/(app)/my-day/page";
import type { CopilotStatus, MyDayBrief, WaitingOnMe } from "@/lib/types";
import { mockFetch, renderWithData } from "@/test/render";
import { BlockingSection, ChangesSection, ComingUpSection, WaitingSection } from "./sections";

const P1 = { id: "11111111-1111-4111-8111-111111111111", name: "Checkout Launch", key: "CHK" };
const P2 = { id: "22222222-2222-4222-8222-222222222222", name: "Sandbox Credentials & Vault", key: "SCV" };
const now = new Date().toISOString();

const waiting: WaitingOnMe = {
  items: [
    { type: "update_request", id: "n1", title: "Daniel Okafor asked for a progress update", why: "Asked for a progress update", since: now, href: "/my-work?tab=updates", project: null, actions: ["share_update"], request: { note: "Quick check-in" } },
    { type: "blocker", id: "b1", title: "Webhook signatures rejected", why: "Assigned to you", since: now, href: "/blockers/b1", project: P1, actions: [], blocker: { severity: "HIGH", state: "ASSIGNED", version: 1, reporter: null } },
    { type: "update_due", id: P1.id, title: P1.name, why: "No update from you on this project yet", since: null, href: `/projects/${P1.id}`, project: P1, actions: ["share_update"] },
  ],
  counts: { total: 3, blocker: 1, dependency: 0, update_due: 1, update_request: 1 },
  staleAfterDays: 7,
  generatedAt: now,
};

const empty: MyDayBrief = {
  generatedAt: now,
  since: now,
  firstVisit: false,
  waiting: { items: [], counts: { total: 0, blocker: 0, dependency: 0, update_due: 0, update_request: 0 }, staleAfterDays: 7, generatedAt: now },
  changes: { items: [], total: 0 },
  blocking: { blockers: [], dependencies: { confirmed: [], potential: [] } },
  comingUp: { meetings: [], dated: [] },
};

const me = {
  user: { id: "u", email: "maya@example.com", name: "Maya Chen" },
  organizations: [],
  active: { organization: { id: "o", name: "Northstar Labs", slug: "n", isDemo: true }, membershipId: "m", role: "MEMBER", onboardedAt: "2026-01-01", profile: { displayName: "Maya Chen" }, workspaces: ["employee"], relationships: {} },
  csrfToken: "c",
  demoMode: true,
};

const status: CopilotStatus = { enabled: true, model: "fake", maxQuestionLength: 500, suggestions: {} };

describe("Waiting on me", () => {
  it("lists items with their neutral reason and only the actions the server allowed", async () => {
    const share = vi.fn();
    renderWithData(<WaitingSection data={waiting} onShareUpdate={share} />);
    const list = screen.getByRole("list", { name: "Waiting on me" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText(/No update from you on this project yet/)).toBeInTheDocument();
    expect(screen.getByText("“Quick check-in”")).toBeInTheDocument();
    // The blocker has no server-listed actions, so nothing is rendered for it.
    const blocker = within(list).getAllByRole("listitem")[1]!;
    expect(within(blocker).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Quick update/ })).toHaveLength(2);

    // "More detail" hands over to the full composer, on the item's project.
    await userEvent.click(screen.getByRole("button", { name: "Quick update on Checkout Launch" }));
    await userEvent.click(screen.getByRole("button", { name: "More detail" }));
    expect(share).toHaveBeenCalledWith(P1.id);
    await userEvent.click(screen.getByRole("button", { name: "Quick update" }));
    await userEvent.click(screen.getByRole("button", { name: "More detail" }));
    expect(share).toHaveBeenLastCalledWith(undefined);
  });

  it("has an empty state", () => {
    renderWithData(<WaitingSection data={empty.waiting} onShareUpdate={() => undefined} />);
    expect(screen.getByText("Nothing is waiting on you")).toBeInTheDocument();
  });
});

describe("My Day sections", () => {
  it("keeps confirmed problems apart from potential impact", () => {
    renderWithData(
      <BlockingSection
        blocking={{
          blockers: [],
          dependencies: {
            confirmed: [{ project: P1, reasons: ["Waiting on a blocked dependency"], dependencies: [{ type: "dependency", id: "d1", title: "Live payments", state: "BLOCKED", isCritical: true, needBy: null, slackDays: null, upstream: P2, href: "/dependencies" }] }],
            potential: [{ project: P2, distance: 2, viaCritical: false, sources: [P1] }],
          },
        }}
      />,
    );
    const confirmed = screen.getByRole("region", { name: "Confirmed problems" });
    const potential = screen.getByRole("region", { name: "Potential impact" });
    expect(within(confirmed).getByText("Checkout Launch")).toBeInTheDocument();
    expect(within(confirmed).queryByText(/steps? from/)).not.toBeInTheDocument();
    expect(within(potential).getByText(/2 steps from Checkout Launch/)).toBeInTheDocument();
    expect(within(potential).getByText(/Not confirmed/)).toBeInTheDocument();
  });

  it("explains the window for a first visit and a return visit", () => {
    const { unmount } = renderWithData(<ChangesSection changes={empty.changes} since={now} firstVisit />);
    expect(screen.getByText("Nothing new in the last day.")).toBeInTheDocument();
    unmount();
    renderWithData(<ChangesSection changes={empty.changes} since={now} firstVisit={false} />);
    expect(screen.getAllByText(/since your last visit, .+ ago/).length).toBeGreaterThan(0);
  });

  it("links each meeting to its brief", () => {
    renderWithData(<ComingUpSection comingUp={{ meetings: [{ type: "meeting", id: "m1", title: "Payments weekly sync", scheduledAt: now, durationMinutes: 30, organizer: null, href: "/meetings/m1", briefHref: "/meetings/m1" }], dated: [] }} />);
    expect(screen.getByRole("link", { name: "Open the brief for Payments weekly sync" })).toHaveAttribute("href", "/meetings/m1");
  });
});

describe("My Day page", () => {
  it("renders every section without the copilot, and records the visit once", async () => {
    const calls = mockFetch({ "/copilot/status": {} });
    renderWithData(<MyDayPage />, { "/auth/me": me, "/me/my-day": empty });
    expect(screen.getByRole("heading", { level: 1, name: "My Day, Maya" })).toBeInTheDocument();
    for (const name of ["Waiting on me", "What changed on my work", "What's blocking my work", "Coming up"]) expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(screen.queryByText("Summarize my day")).not.toBeInTheDocument();
    await waitFor(() => expect(calls.filter((x) => x.url === "/me/my-day/visit" && x.method === "POST")).toHaveLength(1));
  });

  it("offers the optional summary only when Ask the Mesh is on", () => {
    mockFetch();
    renderWithData(<MyDayPage />, { "/auth/me": me, "/me/my-day": empty, "/copilot/status": status });
    expect(screen.getByRole("heading", { name: /Summarize my day/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Summarize" })).toBeInTheDocument();
  });

  it("shows a loading state, then the server's error", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ code: "INTERNAL", message: "Database unavailable" }), { status: 500, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;
    renderWithData(<MyDayPage />, { "/auth/me": me });
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable");
  });
});
