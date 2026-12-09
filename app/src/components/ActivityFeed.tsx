import { useEffect, useRef } from "react";
import { PulseIcon } from "@phosphor-icons/react";
import { EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils";
import { fmtTime } from "@/lib/format";
import type { Event } from "@/lib/types";

// Older journals used "turn". Show them as summaries so the label is gone.
function kindLabel(kind: string) {
  return kind === "turn" ? "summary" : kind;
}

const KIND_CLASS: Record<string, string> = {
  thought: "text-muted-foreground",
  tool: "text-primary",
  result: "text-sky-600 dark:text-sky-400",
  progress: "text-amber-600 dark:text-amber-400",
  review: "text-amber-500",
  message: "text-violet-600 dark:text-violet-400",
  goal: "text-orange-600 dark:text-orange-400",
  spawn: "text-orange-600 dark:text-orange-400",
  soul: "text-orange-600 dark:text-orange-400",
  worklog: "text-orange-600 dark:text-orange-400",
  error: "text-destructive",
  checkpoint: "text-sky-500",
  survive: "text-emerald-500",
  death: "text-red-500",
  system: "text-muted-foreground",
  boot: "text-muted-foreground",
};

const KIND_FILTERS: Record<string, string[]> = {
  thought: ["thought"],
  tool: ["tool", "result"],
  progress: ["progress", "turn"],
  message: ["message"],
  error: ["error"],
};

export function ActivityFeed({
  events,
  follow = true,
  className,
  emptyTitle = "No activity yet",
  emptyDescription = "Start the loop and every thought, tool call and result appears here.",
  filter,
}: {
  events: Event[];
  follow?: boolean;
  className?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  filter?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const shown = filter && filter !== "all" ? events.filter((e) => KIND_FILTERS[filter]?.includes(e.kind)) : events;

  useEffect(() => {
    const el = scroller.current;
    if (follow && el) el.scrollTop = el.scrollHeight;
  }, [shown.length, follow]);

  return (
    <div ref={scroller} className={cn("relative min-h-0 overflow-y-auto", className)}>
      {shown.length === 0 ? (
        <EmptyState icon={PulseIcon} title={emptyTitle} description={emptyDescription} />
      ) : (
        <>
          {shown.map((evt, i) => (
            <div key={`${evt.t}-${i}`} className="feed-row">
              <span className="pt-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
                {fmtTime(evt.t).slice(0, 8)}
              </span>
              <span
                className={cn(
                  "pt-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em]",
                  KIND_CLASS[evt.kind] || (evt.kind === "turn" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"),
                )}
              >
                {kindLabel(evt.kind)}
              </span>
              <div
                className={cn(
                  "feed-text",
                  evt.kind === "progress" || evt.kind === "message" ? "text-foreground" : "text-foreground/80",
                  evt.kind === "error" && "text-destructive",
                  evt.kind === "system" && "text-muted-foreground",
                )}
              >
                {evt.text}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
