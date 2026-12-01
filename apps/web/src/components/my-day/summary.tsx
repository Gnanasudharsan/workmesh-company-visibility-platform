"use client";

import { useMutation } from "@tanstack/react-query";
import { AlertCircle, RefreshCw, Sparkles } from "lucide-react";
import { useId } from "react";
import { AnswerText, CitationChips } from "@/components/copilot/answer";
import { errorMessage } from "@/components/copilot/ask-mesh";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/feedback";
import { api, type ApiError } from "@/lib/api";
import type { CopilotAnswer } from "@/lib/types";

/**
 * Optional "Summarize my day", shown only when Ask the Mesh is on. The server asks a fixed question
 * with the copilot's read-only tools; the deterministic sections never depend on it.
 */
export function DaySummary() {
  const prefix = useId().replace(/:/g, "");
  const run = useMutation<CopilotAnswer, ApiError>({ mutationFn: () => api.post<CopilotAnswer>("/me/my-day/summary", {}) });

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${prefix}-title`} className="flex items-center gap-1.5 text-[14.5px] font-semibold">
            <Sparkles className="h-4 w-4 text-violet" aria-hidden /> Summarize my day
          </h2>
          <p className="mt-0.5 text-[12.5px] text-muted">An optional AI summary from records you can see, with a link to every source.</p>
        </div>
        <Button size="sm" variant="soft" onClick={() => run.mutate()} loading={run.isPending} disabled={run.isPending}>
          {run.data ? <><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Summarize again</> : "Summarize"}
        </Button>
      </div>
      <div aria-live="polite" aria-busy={run.isPending}>
        {run.isPending && (
          <div className="mt-3" role="status" aria-label="Summarizing">
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="mt-2 h-3 w-2/3" />
          </div>
        )}
        {run.isError && (
          <div role="alert" className="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-danger/25 bg-danger-soft p-3 text-[13px] text-danger-ink">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p>{errorMessage(run.error)}</p>
          </div>
        )}
        {run.data && !run.isPending && (
          <div className="mt-3">
            {run.data.citations.length === 0 ? <p className="text-[13.5px] text-ink-soft">{run.data.answer}</p> : <AnswerText text={run.data.answer} citations={run.data.citations} idPrefix={prefix} />}
            <CitationChips citations={run.data.citations} idPrefix={prefix} />
          </div>
        )}
      </div>
    </Card>
  );
}
