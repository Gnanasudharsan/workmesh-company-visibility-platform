"use client";

import { MessageSquarePlus } from "lucide-react";
import { useEffect, useRef } from "react";
import { BlockingSection, ChangesSection, ComingUpSection, WaitingSection } from "@/components/my-day/sections";
import { DaySummary } from "@/components/my-day/summary";
import { Reveal } from "@/components/motion/primitives";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { ErrorState, LoadingCards } from "@/components/ui/feedback";
import { api, useApi, useMe } from "@/lib/hooks";
import { useUi } from "@/lib/store";
import type { CopilotStatus, MyDayBrief, WaitingOnMe } from "@/lib/types";

/**
 * My Day: a personal brief for the signed-in person, about their own work. Every section is
 * computed by the server from records they can already see; the AI summary is optional.
 */
export default function MyDayPage() {
  const { data: me } = useMe();
  const { data, error, isLoading, refetch } = useApi<MyDayBrief>("/me/my-day", { refetchOnWindowFocus: false });
  const { data: copilot } = useApi<CopilotStatus>(me?.active ? "/copilot/status" : null, { retry: false, staleTime: 300_000 });
  // Waiting on me has its own query, seeded from the brief, so one-click actions refresh just the
  // inbox and the brief keeps its "since my last visit" window until the page is reloaded.
  const { data: inbox } = useApi<WaitingOnMe>(data ? "/me/waiting-on-me" : null, { initialData: data?.waiting, staleTime: 60_000, refetchOnWindowFocus: false });
  const openComposer = useUi((s) => s.openComposer);
  const visited = useRef(false);

  // Record the visit once the brief has loaded, so the next visit shows changes since now.
  // The brief on screen keeps its own "since" until it's reloaded.
  useEffect(() => {
    if (!data || visited.current) return;
    visited.current = true;
    void api.post("/me/my-day/visit", {}).catch(() => undefined);
  }, [data]);

  const firstName = me?.active?.profile?.displayName.split(" ")[0] ?? "";
  const share = (projectId?: string) => openComposer(projectId ? { projectId } : undefined);

  return (
    <>
      <PageHeader
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
        title={firstName ? `My Day, ${firstName}` : "My Day"}
        description="What needs you, what changed on your work, what's in the way, and what's coming up."
        actions={
          <Button variant="primary" onClick={() => share()}>
            <MessageSquarePlus className="h-4 w-4" /> Share an update
          </Button>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : isLoading || !data ? (
        <LoadingCards count={4} className="lg:grid-cols-2" />
      ) : (
        <Reveal className="space-y-5">
          {copilot?.enabled && <Reveal.Item><DaySummary /></Reveal.Item>}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="min-w-0 space-y-5">
              <Reveal.Item><WaitingSection data={inbox ?? data.waiting} onShareUpdate={share} /></Reveal.Item>
              <Reveal.Item><ChangesSection changes={data.changes} since={data.since} firstVisit={data.firstVisit} /></Reveal.Item>
            </div>
            <div className="min-w-0 space-y-5">
              <Reveal.Item><BlockingSection blocking={data.blocking} /></Reveal.Item>
              <Reveal.Item><ComingUpSection comingUp={data.comingUp} /></Reveal.Item>
            </div>
          </div>
        </Reveal>
      )}
    </>
  );
}
