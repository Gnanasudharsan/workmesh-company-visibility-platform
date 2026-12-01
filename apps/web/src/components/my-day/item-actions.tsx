"use client";

import { label } from "@workmesh/core";
import { Check, MessageSquarePlus } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from "@/components/ui/overlay";
import { useDependencyState, useQuickUpdate, useResolveBlocker } from "@/lib/my-day-actions";
import type { WaitingItem } from "@/lib/types";

type Open = null | "resolve" | "update";
const DEP_STATES = ["OPEN", "AT_RISK", "BLOCKED"] as const;

/**
 * The one-click actions for an item. Only actions the server listed for this item are rendered;
 * the write endpoint authorizes each one again.
 */
export function ItemActions({ item, onMoreDetail }: { item: WaitingItem; onMoreDetail: (projectId?: string) => void }) {
  const [open, setOpen] = useState<Open>(null);
  const resolve = useResolveBlocker();
  const update = useQuickUpdate();
  const dependency = useDependencyState();
  const can = (a: WaitingItem["actions"][number]) => item.actions.includes(a);
  const projectId = item.type === "update_due" ? item.id : (item.project?.id ?? null);

  const canResolve = can("resolve_blocker") && !!item.blocker;
  const canUpdate = can("share_update");
  const canEditDep = can("update_dependency") && !!item.dependency;
  if (!canResolve && !canUpdate && !canEditDep) return null;

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {canResolve && (
          <Button size="xs" variant="soft" aria-expanded={open === "resolve"} onClick={() => setOpen(open === "resolve" ? null : "resolve")} aria-label={`Resolve blocker: ${item.title}`}>
            <Check className="h-3.5 w-3.5" aria-hidden /> Resolve
          </Button>
        )}
        {canUpdate && (
          <Button size="xs" variant="soft" aria-expanded={open === "update"} onClick={() => setOpen(open === "update" ? null : "update")} aria-label={`Quick update${item.type === "update_due" ? ` on ${item.title}` : ""}`}>
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden /> Quick update
          </Button>
        )}
        {canEditDep && (
          <>
            <Button size="xs" variant="soft" loading={dependency.isPending} onClick={() => dependency.mutate({ id: item.id, state: "RESOLVED" })} aria-label={`Mark dependency resolved: ${item.title}`}>
              <Check className="h-3.5 w-3.5" aria-hidden /> Mark resolved
            </Button>
            <DropdownMenu>
              <DropdownTrigger className="inline-flex h-7 items-center rounded-[var(--radius-control)] px-2 text-xs text-muted hover:bg-subtle hover:text-ink" aria-label={`Change dependency state: ${item.title}`}>
                Change state
              </DropdownTrigger>
              <DropdownContent align="end">
                {DEP_STATES.filter((s) => s !== item.dependency!.state).map((s) => (
                  <DropdownItem key={s} onSelect={() => dependency.mutate({ id: item.id, state: s })}>
                    {label(s)}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </DropdownMenu>
          </>
        )}
      </div>
      {open === "resolve" && canResolve && (
        <InlineForm
          label="How was it resolved?"
          multiline
          submit="Resolve blocker"
          busy={resolve.isPending}
          onCancel={() => setOpen(null)}
          onSubmit={(text) => {
            resolve.mutate({ id: item.id, version: item.blocker!.version, resolutionNotes: text });
            setOpen(null);
          }}
        />
      )}
      {open === "update" && canUpdate && (
        <InlineForm
          label="What are you focused on?"
          submit="Share update"
          busy={update.isPending}
          onCancel={() => setOpen(null)}
          extra={
            <Button size="xs" variant="ghost" onClick={() => { setOpen(null); onMoreDetail(projectId ?? undefined); }}>
              More detail
            </Button>
          }
          onSubmit={(text) => {
            update.mutate({ projectId, currentFocus: text });
            setOpen(null);
          }}
        />
      )}
    </div>
  );
}

/** A labelled one-field form. The text is required; Escape cancels. */
function InlineForm({ label: text, submit, multiline, busy, extra, onSubmit, onCancel }: { label: string; submit: string; multiline?: boolean; busy?: boolean; extra?: React.ReactNode; onSubmit: (text: string) => void; onCancel: () => void }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const min = multiline ? 3 : 2;
  const send = (e: FormEvent) => {
    e.preventDefault();
    const t = value.trim();
    if (t.length < min) return setError(multiline ? "Describe how the blocker was resolved." : "Add a short note about what you're focused on.");
    onSubmit(t);
  };
  const keys = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
  const field = { id, ref, value, onKeyDown: keys, "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : undefined, onChange: (e: { target: { value: string } }) => { setValue(e.target.value); setError(null); } };
  return (
    <form onSubmit={send} className="mt-2 space-y-2 rounded-[10px] border border-line bg-subtle/50 p-2.5" noValidate>
      <label htmlFor={id} className="block text-[12px] font-medium">
        {text} <span className="text-danger">*</span>
      </label>
      {multiline ? <Textarea rows={2} maxLength={2000} {...field} /> : <Input maxLength={500} {...field} />}
      {error && <p id={`${id}-error`} role="alert" className="text-[12px] text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="submit" size="xs" variant="primary" loading={busy}>{submit}</Button>
        <Button size="xs" variant="ghost" onClick={onCancel}>Cancel</Button>
        {extra}
      </div>
    </form>
  );
}
