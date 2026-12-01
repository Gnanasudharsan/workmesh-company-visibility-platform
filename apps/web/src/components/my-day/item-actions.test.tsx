import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useApi } from "@/lib/hooks";
import { afterUpdate, applyEdit, removeItem, withDependencyState } from "@/lib/my-day-actions";
import { useToasts } from "@/lib/toast";
import type { WaitingItem, WaitingOnMe } from "@/lib/types";
import { renderWithData } from "@/test/render";
import { WaitingSection } from "./sections";

const P1 = { id: "11111111-1111-4111-8111-111111111111", name: "Checkout Launch", key: "CHK" };
const P2 = { id: "22222222-2222-4222-8222-222222222222", name: "Payment Gateway Integration", key: "PGW" };
const now = new Date().toISOString();

const blocker = (id: string, actions: WaitingItem["actions"]): WaitingItem => ({ type: "blocker", id, title: `Blocker ${id}`, why: "Assigned to you", since: now, href: `/blockers/${id}`, project: P1, actions, blocker: { severity: "HIGH", state: "ASSIGNED", version: 3, reporter: null } });
const dependency: WaitingItem = { type: "dependency", id: "d1", title: "Live payments", why: "At risk: Checkout Launch is waiting on this, and you own it", since: now, href: "/dependencies", project: P2, actions: ["update_dependency"], dependency: { state: "AT_RISK", isCritical: true, needBy: null, upstream: P2, downstream: P1 } };
const due: WaitingItem = { type: "update_due", id: P1.id, title: P1.name, why: "No update from you on this project yet", since: null, href: `/projects/${P1.id}`, project: P1, actions: ["share_update"] };
const request: WaitingItem = { type: "update_request", id: "n1", title: "Daniel asked for a progress update", why: "Asked for a progress update", since: now, href: "/my-work", project: null, actions: ["share_update"], request: { note: null } };

const inbox = (items: WaitingItem[]): WaitingOnMe => applyEdit({ items: [], counts: { total: 0, blocker: 0, dependency: 0, update_due: 0, update_request: 0 }, staleAfterDays: 7, generatedAt: now }, () => items);

/** Renders the inbox from the query cache, as the page does, so optimistic edits are visible. */
function Inbox() {
  const { data } = useApi<WaitingOnMe>("/me/waiting-on-me");
  return data ? <WaitingSection data={data} onShareUpdate={() => undefined} /> : null;
}

type Reply = { status: number; body: unknown };
/** Routes fetch by method and path; the inbox is `before` until a write succeeds, then `after`. */
function server(write: Reply, before: WaitingOnMe, after: WaitingOnMe) {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  let wrote = false;
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const path = url.replace(/^.*\/api/, "");
    calls.push({ method, url: path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const reply: Reply = method === "GET" ? { status: 200, body: path.startsWith("/me/waiting-on-me") ? (wrote ? after : before) : [] } : write;
    if (method !== "GET" && write.status < 400) wrote = true;
    return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return calls;
}

beforeEach(() => useToasts.setState({ toasts: [] }));

describe("optimistic edits", () => {
  it("recounts after every edit", () => {
    const data = inbox([blocker("b1", ["resolve_blocker"]), dependency, due, request]);
    expect(applyEdit(data, removeItem("blocker", "b1")).counts).toMatchObject({ total: 3, blocker: 0 });
    // Publishing answers every request, and clears only that project's update due.
    expect(applyEdit(data, afterUpdate(P1.id)).items.map((i) => i.type)).toEqual(["blocker", "dependency"]);
    expect(applyEdit(data, afterUpdate(null)).items.map((i) => i.type)).toEqual(["blocker", "dependency", "update_due"]);
    expect(applyEdit(data, withDependencyState("d1", "BLOCKED")).items[1]!.dependency!.state).toBe("BLOCKED");
    expect(applyEdit(data, withDependencyState("d1", "RESOLVED")).counts.dependency).toBe(0);
    expect(applyEdit(data, withDependencyState("d1", "OPEN")).counts.dependency).toBe(0);
  });
});

describe("one-click actions", () => {
  it("never shows an action the server didn't list", () => {
    renderWithData(<Inbox />, { "/me/waiting-on-me": inbox([blocker("b1", []), blocker("b2", ["assign_blocker"]), { ...dependency, actions: [] }]) });
    expect(screen.queryByRole("button", { name: /Resolve/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mark dependency resolved|Change dependency state/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quick update/ })).not.toBeInTheDocument();
  });

  it("requires a resolution note, then resolves through the transition endpoint and removes the item", async () => {
    const start = inbox([blocker("b1", ["resolve_blocker"]), due]);
    const calls = server({ status: 200, body: { ok: true, state: "RESOLVED" } }, start, inbox([due]));
    renderWithData(<Inbox />, { "/me/waiting-on-me": start });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Resolve blocker: Blocker b1" }));
    const note = screen.getByLabelText(/How was it resolved\?/);
    expect(note).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Resolve blocker" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Describe how the blocker was resolved.");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);

    await user.type(note, "Vendor sent the credentials");
    await user.click(screen.getByRole("button", { name: "Resolve blocker" }));
    expect(screen.queryByText("Blocker b1")).not.toBeInTheDocument(); // optimistic
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")).toEqual({ method: "POST", url: "/blockers/b1/transition", body: { state: "RESOLVED", version: 3, resolutionNotes: "Vendor sent the credentials" } });
    await waitFor(() => expect(useToasts.getState().toasts.map((t) => t.title)).toContain("Blocker resolved"));
    expect(screen.queryByText("Blocker b1")).not.toBeInTheDocument();
  });

  it("rolls back and shows the server's message when the write is refused", async () => {
    const before = inbox([blocker("b1", ["resolve_blocker"])]);
    server({ status: 409, body: { code: "VERSION_CONFLICT", message: "This record changed" } }, before, before);
    renderWithData(<Inbox />, { "/me/waiting-on-me": before });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Resolve blocker: Blocker b1" }));
    await user.type(screen.getByLabelText(/How was it resolved\?/), "Fixed upstream");
    await user.click(screen.getByRole("button", { name: "Resolve blocker" }));
    await waitFor(() => expect(useToasts.getState().toasts.map((t) => t.title)).toContain("Someone else changed this"));
    expect(screen.getByText("Blocker b1")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Waiting on me" }).querySelectorAll("li")).toHaveLength(1);
  });

  it("publishes a quick update on the item's project and clears it with the open requests", async () => {
    const start = inbox([due, request]);
    const calls = server({ status: 201, body: { update: { id: "u1" }, blocker: null } }, start, inbox([]));
    renderWithData(<Inbox />, { "/me/waiting-on-me": start });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Quick update on Checkout Launch" }));
    await user.type(screen.getByLabelText(/What are you focused on\?/), "Copy review{Enter}");
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")).toEqual({ method: "POST", url: "/updates", body: { publish: true, projectId: P1.id, currentFocus: "Copy review", stage: "DEVELOPMENT", visibility: "PROJECT" } });
    await waitFor(() => expect(screen.getByText("Nothing is waiting on you")).toBeInTheDocument());
  });

  it("marks a dependency resolved through the existing PATCH, and Escape closes an open form", async () => {
    const start = inbox([dependency, due]);
    const calls = server({ status: 200, body: {} }, start, inbox([due]));
    renderWithData(<Inbox />, { "/me/waiting-on-me": start });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Quick update on Checkout Launch" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText(/What are you focused on\?/)).not.toBeInTheDocument();

    const list = screen.getByRole("list", { name: "Waiting on me" });
    await user.click(within(list).getByRole("button", { name: "Mark dependency resolved: Live payments" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PATCH")).toEqual({ method: "PATCH", url: "/dependencies/d1", body: { state: "RESOLVED" } }));
    await waitFor(() => expect(screen.queryByText("Live payments")).not.toBeInTheDocument());
  });
});
