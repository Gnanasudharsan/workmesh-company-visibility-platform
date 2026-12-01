"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "./api";
import { useInvalidate } from "./hooks";
import { toast } from "./toast";
import type { MyDayBrief, WaitingItem, WaitingOnMe } from "./types";

/**
 * One-click actions on Waiting on me. Each one calls an existing write endpoint, which checks
 * authorization, CSRF, validation and concurrency again and writes the audit log. The inbox is
 * updated optimistically and restored if the server says no.
 */

type Edit = (items: WaitingItem[]) => WaitingItem[];

export function applyEdit(data: WaitingOnMe, edit: Edit): WaitingOnMe {
  const items = edit(data.items);
  const count = (t: WaitingItem["type"]) => items.filter((i) => i.type === t).length;
  return { ...data, items, counts: { total: items.length, blocker: count("blocker"), dependency: count("dependency"), update_due: count("update_due"), update_request: count("update_request") } };
}

export const removeItem = (type: WaitingItem["type"], id: string): Edit => (items) => items.filter((i) => !(i.type === type && i.id === id));

/** A published update answers every open request, and the project's "update due" if it had one. */
export const afterUpdate = (projectId: string | null): Edit => (items) => items.filter((i) => i.type !== "update_request" && !(i.type === "update_due" && i.id === projectId));

/** A dependency that is no longer blocked or at risk isn't waiting on anyone. */
export const withDependencyState = (id: string, state: string): Edit => (items) =>
  state === "BLOCKED" || state === "AT_RISK"
    ? items.map((i) => (i.type === "dependency" && i.id === id && i.dependency ? { ...i, dependency: { ...i.dependency, state } } : i))
    : items.filter((i) => !(i.type === "dependency" && i.id === id));

const BRIEF = ["/me/my-day"];
const INBOX = ["/me/waiting-on-me"];
type Snapshot = { brief?: MyDayBrief; inbox?: WaitingOnMe };

function useOptimistic<TVars>(request: (v: TVars) => Promise<unknown>, edit: (v: TVars) => Edit, success: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidate();
  return useMutation<unknown, ApiError, TVars, Snapshot>({
    mutationFn: request,
    onMutate: async (vars) => {
      await Promise.all([qc.cancelQueries({ queryKey: BRIEF }), qc.cancelQueries({ queryKey: INBOX })]);
      const snapshot: Snapshot = { brief: qc.getQueryData<MyDayBrief>(BRIEF), inbox: qc.getQueryData<WaitingOnMe>(INBOX) };
      const e = edit(vars);
      if (snapshot.brief) qc.setQueryData<MyDayBrief>(BRIEF, { ...snapshot.brief, waiting: applyEdit(snapshot.brief.waiting, e) });
      if (snapshot.inbox) qc.setQueryData<WaitingOnMe>(INBOX, applyEdit(snapshot.inbox, e));
      return snapshot;
    },
    onError: (err, _vars, snapshot) => {
      if (snapshot?.brief) qc.setQueryData(BRIEF, snapshot.brief);
      if (snapshot?.inbox) qc.setQueryData(INBOX, snapshot.inbox);
      toast.error(err.code === "VERSION_CONFLICT" ? "Someone else changed this" : err.message || "Something went wrong", err.code === "VERSION_CONFLICT" ? "We refreshed the latest version — please try again." : undefined);
      if (err.code === "VERSION_CONFLICT") void invalidate(INBOX[0]!);
    },
    onSuccess: () => {
      toast.success(success);
      // Refresh the related views; the inbox itself is refetched once this settles.
      void invalidate("/blockers", "/dependencies", "/updates", "/dashboard", "/projects", "/notifications");
    },
    // Only the inbox is refetched: reloading the brief would move its "since my last visit" window.
    onSettled: () => void invalidate(INBOX[0]!),
  });
}

export function useResolveBlocker() {
  return useOptimistic(
    (v: { id: string; version: number; resolutionNotes: string }) => api.post(`/blockers/${v.id}/transition`, { state: "RESOLVED", version: v.version, resolutionNotes: v.resolutionNotes }),
    (v) => removeItem("blocker", v.id),
    "Blocker resolved",
  );
}

export function useQuickUpdate() {
  return useOptimistic(
    (v: { projectId: string | null; currentFocus: string }) =>
      api.post("/updates", { publish: true, projectId: v.projectId, currentFocus: v.currentFocus, stage: "DEVELOPMENT", visibility: v.projectId ? "PROJECT" : "MANAGER" }),
    (v) => afterUpdate(v.projectId),
    "Update shared",
  );
}

export function useDependencyState() {
  return useOptimistic(
    (v: { id: string; state: "OPEN" | "AT_RISK" | "BLOCKED" | "RESOLVED" }) => api.patch(`/dependencies/${v.id}`, { state: v.state }),
    (v) => withDependencyState(v.id, v.state),
    "Dependency updated",
  );
}
