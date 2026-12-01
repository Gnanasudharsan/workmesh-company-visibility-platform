"use client";

import { label } from "@workmesh/core";
import { CalendarClock, FileText, GitBranch, Inbox, ListChecks, MessageSquarePlus, Milestone, OctagonAlert, RefreshCw, Waypoints } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, SeverityBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import type { MyDayBrief, MyDayChange, WaitingItem, WaitingOnMe } from "@/lib/types";
import { cn, dateTime, day, plural, relative } from "@/lib/utils";

const WAITING_ICON: Record<WaitingItem["type"], ReactNode> = {
  blocker: <OctagonAlert className="h-4 w-4" aria-hidden />,
  dependency: <GitBranch className="h-4 w-4" aria-hidden />,
  update_due: <MessageSquarePlus className="h-4 w-4" aria-hidden />,
  update_request: <MessageSquarePlus className="h-4 w-4" aria-hidden />,
};

const WAITING_LABEL: Record<WaitingItem["type"], string> = { blocker: "Blocker", dependency: "Dependency", update_due: "Update", update_request: "Update request" };

function Row({ href, icon, title, meta, aside, children }: { href: string; icon: ReactNode; title: string; meta?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <li className="group flex items-start gap-3 rounded-[10px] px-3 py-2.5 transition-colors hover:bg-subtle/70">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-subtle text-ink-soft">{icon}</span>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate text-[13.5px] font-medium hover:underline focus-visible:underline">{title}</Link>
        {meta && <div className="mt-0.5 text-[12px] text-muted">{meta}</div>}
        {children}
      </div>
      {aside && <div className="flex shrink-0 items-center gap-1.5">{aside}</div>}
    </li>
  );
}

/** Items that need the signed-in person's own action. Only server-listed actions are rendered. */
export function WaitingSection({ data, onShareUpdate }: { data: WaitingOnMe; onShareUpdate: (projectId?: string) => void }) {
  return (
    <Card>
      <CardHeader
        icon={<Inbox />}
        title={<span id="my-day-waiting">Waiting on me</span>}
        description="Things that need something from you"
        action={data.counts.total > 0 ? <Badge tone="teal">{data.counts.total}</Badge> : undefined}
      />
      <CardBody className="px-2 pb-2">
        {data.items.length === 0 ? (
          <EmptyState compact title="Nothing is waiting on you" description="Blockers you own, dependency problems on your work and update requests will show up here." />
        ) : (
          <ul aria-labelledby="my-day-waiting">
            {data.items.map((i) => (
              <Row
                key={`${i.type}:${i.id}`}
                href={i.href}
                icon={WAITING_ICON[i.type]}
                title={i.title}
                meta={
                  <>
                    <span className="sr-only">{WAITING_LABEL[i.type]}: </span>
                    {i.why}
                    {i.project && i.type !== "update_due" ? ` · ${i.project.name}` : ""}
                    {i.since ? ` · since ${day(i.since)}` : ""}
                  </>
                }
                aside={
                  <>
                    {i.blocker && <SeverityBadge severity={i.blocker.severity} />}
                    {i.dependency && <Badge tone={i.dependency.state === "BLOCKED" ? "blocked" : "waiting"}>{label(i.dependency.state)}</Badge>}
                    {i.actions.includes("share_update") && (
                      <Button size="xs" variant="soft" onClick={() => onShareUpdate(i.type === "update_due" ? i.id : undefined)} aria-label={`Share an update${i.type === "update_due" ? ` on ${i.title}` : ""}`}>
                        Share update
                      </Button>
                    )}
                  </>
                }
              >
                {i.request?.note && <p className="mt-1 line-clamp-2 rounded-[8px] bg-subtle/70 px-2 py-1 text-[12px] text-ink-soft">“{i.request.note}”</p>}
              </Row>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

const CHANGE_ICON: Record<MyDayChange["kind"], ReactNode> = {
  update: <FileText className="h-4 w-4" aria-hidden />,
  blocker_opened: <OctagonAlert className="h-4 w-4" aria-hidden />,
  blocker_resolved: <OctagonAlert className="h-4 w-4" aria-hidden />,
  blocker_changed: <OctagonAlert className="h-4 w-4" aria-hidden />,
  decision: <Waypoints className="h-4 w-4" aria-hidden />,
  field_change: <RefreshCw className="h-4 w-4" aria-hidden />,
};

export function ChangesSection({ changes, since, firstVisit }: { changes: MyDayBrief["changes"]; since: string; firstVisit: boolean }) {
  const window = firstVisit ? "in the last day" : `since your last visit, ${relative(since)}`;
  return (
    <Card>
      <CardHeader icon={<RefreshCw />} title={<span id="my-day-changes">What changed on my work</span>} description={`On your projects, ${window}`} />
      <CardBody className="px-2 pb-2">
        {changes.items.length === 0 ? (
          <EmptyState compact title="No changes on your projects" description={`Nothing new ${window}.`} />
        ) : (
          <>
            <ul aria-labelledby="my-day-changes">
              {changes.items.map((c) => (
                <Row
                  key={`${c.kind}:${c.id}:${c.at}`}
                  href={c.href}
                  icon={CHANGE_ICON[c.kind]}
                  title={c.title}
                  meta={[c.detail, c.project?.name, c.actor && c.kind === "field_change" ? `by ${c.actor.name}` : null, relative(c.at)].filter(Boolean).join(" · ")}
                  aside={c.kind === "blocker_resolved" ? <Badge tone="success">Resolved</Badge> : undefined}
                />
              ))}
            </ul>
            {changes.total > changes.items.length && <p className="px-3 pt-1 text-[12px] text-muted">Showing the latest {changes.items.length} of {changes.total} changes.</p>}
          </>
        )}
      </CardBody>
    </Card>
  );
}

/** Confirmed problems are kept apart from potential impact, as in the Dependency Impact view. */
export function BlockingSection({ blocking }: { blocking: MyDayBrief["blocking"] }) {
  const { blockers, dependencies } = blocking;
  const empty = blockers.length === 0 && dependencies.confirmed.length === 0 && dependencies.potential.length === 0;
  return (
    <Card>
      <CardHeader icon={<OctagonAlert />} title={<span id="my-day-blocking">What&apos;s blocking my work</span>} description="Blockers others own and dependency problems on your projects" />
      <CardBody className="space-y-4">
        {empty ? (
          <EmptyState compact title="Nothing is blocking your projects" description="Open blockers and dependency problems on your projects will show up here." />
        ) : (
          <>
            {blockers.length > 0 && (
              <section aria-labelledby="my-day-blockers">
                <h3 id="my-day-blockers" className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Open blockers</h3>
                <ul className="-mx-3">
                  {blockers.map((b) => (
                    <Row key={b.id} href={b.href} icon={<OctagonAlert className="h-4 w-4" aria-hidden />} title={b.title} meta={`${b.project.name} · ${b.owner ? `owned by ${b.owner.name}` : "no owner yet"} · open since ${day(b.since)}`} aside={<SeverityBadge severity={b.severity} />} />
                  ))}
                </ul>
              </section>
            )}
            {dependencies.confirmed.length > 0 && (
              <section aria-labelledby="my-day-confirmed">
                <h3 id="my-day-confirmed" className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Confirmed problems</h3>
                <ul className="space-y-2">
                  {dependencies.confirmed.map((c) => (
                    <li key={c.project.id} className="rounded-[12px] border border-danger/20 bg-danger-soft/40 px-3 py-2.5">
                      <Link href={`/projects/${c.project.id}`} className="text-[13.5px] font-medium hover:underline">{c.project.name}</Link>
                      <p className="mt-0.5 text-[12px] text-ink-soft">{c.reasons.join(" · ")}</p>
                      {c.dependencies.length > 0 && (
                        <ul className="mt-1.5 space-y-1">
                          {c.dependencies.map((d) => (
                            <li key={d.id} className="flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                              <GitBranch className="h-3.5 w-3.5" aria-hidden />
                              <Link href={d.href} className="font-medium text-ink-soft hover:underline">{d.upstream?.name ?? "Upstream project"}</Link>
                              <Badge tone={d.state === "BLOCKED" ? "blocked" : "waiting"}>{label(d.state)}</Badge>
                              {d.isCritical && <Badge tone="navy">Critical</Badge>}
                              {d.needBy && <span>needed by {day(d.needBy)}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {dependencies.potential.length > 0 && (
              <section aria-labelledby="my-day-potential">
                <h3 id="my-day-potential" className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Potential impact</h3>
                <p className="mb-1.5 text-[12px] text-muted">Problems further upstream that could reach these projects. Not confirmed.</p>
                <ul className="space-y-1">
                  {dependencies.potential.map((p) => (
                    <li key={p.project.id} className="flex flex-wrap items-center gap-1.5 rounded-[10px] border border-dashed border-line px-3 py-2 text-[12.5px]">
                      <Link href={`/projects/${p.project.id}`} className="font-medium hover:underline">{p.project.name}</Link>
                      <span className="text-muted">
                        {plural(p.distance, "step")} from {p.sources.map((s) => s.name).join(", ") || "an upstream problem"}
                      </span>
                      {p.viaCritical && <Badge tone="navy">Critical path</Badge>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}

export function ComingUpSection({ comingUp }: { comingUp: MyDayBrief["comingUp"] }) {
  const empty = comingUp.meetings.length === 0 && comingUp.dated.length === 0;
  return (
    <Card>
      <CardHeader icon={<CalendarClock />} title={<span id="my-day-coming-up">Coming up</span>} description="Your meetings this week and dates on your work" />
      <CardBody className="px-2 pb-2">
        {empty ? (
          <EmptyState compact title="Nothing scheduled" description="Your meetings in the next 7 days and items you own with a date will show up here." />
        ) : (
          <ul aria-labelledby="my-day-coming-up">
            {comingUp.meetings.map((m) => (
              <Row
                key={m.id}
                href={m.href}
                icon={<CalendarClock className="h-4 w-4" aria-hidden />}
                title={m.title}
                meta={`${dateTime(m.scheduledAt)} · ${m.durationMinutes} min`}
                aside={
                  <Link href={m.briefHref} className="text-[12px] font-medium text-teal-ink hover:underline" aria-label={`Open the brief for ${m.title}`}>
                    Brief
                  </Link>
                }
              />
            ))}
            {comingUp.dated.map((d) => (
              <Row
                key={`${d.type}:${d.id}`}
                href={d.href}
                icon={d.type === "milestone" ? <Milestone className="h-4 w-4" aria-hidden /> : <ListChecks className="h-4 w-4" aria-hidden />}
                title={d.title}
                meta={[d.type === "milestone" ? "Milestone you own" : "Your action item", d.project?.name].filter(Boolean).join(" · ")}
                aside={<span className={cn("text-[12px] tabular-nums text-muted")}>{day(d.date)}</span>}
              />
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
