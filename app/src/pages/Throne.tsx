import { useCallback, useEffect, useState } from "react";
import {
  CheckCircleIcon,
  CopySimpleIcon,
  CrownSimpleIcon,
  SkullIcon,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Spinner,
} from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { Stars } from "@/components/Stars";
import { api } from "@/lib/api";
import { rel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { KingJudgment, KingView } from "@/lib/types";

const VERDICT: Record<
  KingJudgment["verdict"],
  { label: string; icon: Icon; className: string }
> = {
  survive: {
    label: "Survive",
    icon: CheckCircleIcon,
    className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  leave: {
    label: "Leave",
    icon: SkullIcon,
    className: "bg-destructive/10 text-destructive",
  },
  duplicate: {
    label: "Duplicate",
    icon: CopySimpleIcon,
    className: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
  },
};

export function Throne() {
  const [king, setKing] = useState<KingView | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      setKing(await api.king());
    } catch {
      /* keep the old view */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (!loaded) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-xs text-muted-foreground">
        <Spinner /> Loading the throne…
      </div>
    );
  }

  if (!king) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="Throne" description="The King rules the colony." />
        <Card>
          <EmptyState
            icon={CrownSimpleIcon}
            title="The throne is empty"
            description="Finish setup. The first agent will be judged by the King at the close of its window."
          />
        </Card>
      </div>
    );
  }

  const total = king.verdicts.survive + king.verdicts.leave + king.verdicts.duplicate;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Throne"
        description="One King rules the automatons. He never works. He rates every agent and decides who survives, who leaves and who is copied."
        actions={
          <Badge variant="outline" className="h-6 gap-1.5 px-2">
            <CrownSimpleIcon size={12} />
            {king.judgedCount} judgment{king.judgedCount === 1 ? "" : "s"}
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
            <div className="grid size-14 shrink-0 place-items-center bg-yellow-500/15 text-yellow-600 dark:text-yellow-400">
              <CrownSimpleIcon size={30} weight="fill" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                King of the automatons
              </div>
              <div className="truncate font-heading text-xl font-semibold tracking-tight">{king.name}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <span>crowned {rel(king.crownedAt)}</span>
                {king.fromAgentId ? <span className="font-mono">from {king.fromAgentId}</span> : <span>the first King</span>}
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 sm:items-end">
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-3xl font-bold tabular-nums">{king.rating}</span>
                <span className="text-xs text-muted-foreground">/10</span>
              </div>
              <Stars rating={king.rating} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verdicts</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5">
            {(["survive", "leave", "duplicate"] as const).map((key) => {
              const v = VERDICT[key];
              const count = king.verdicts[key];
              const pct = total ? Math.round((count / total) * 100) : 0;
              return (
                <div key={key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <v.icon size={13} />
                      {v.label}
                    </span>
                    <span className="font-mono tabular-nums">
                      {count} · {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-muted">
                    <div className="h-full bg-foreground/50 transition-[width]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Judgments</CardTitle>
          <Badge variant="secondary">newest first</Badge>
        </CardHeader>
        {king.judgments.length === 0 ? (
          <EmptyState
            icon={CrownSimpleIcon}
            title="No judgment yet"
            description="The King speaks when a window closes. Work for a full window and his verdict lands here."
          />
        ) : (
          <div className="flex flex-col">
            {king.judgments.map((j, i) => {
              const v = VERDICT[j.verdict] || VERDICT.survive;
              return (
                <div
                  key={`${j.at}-${i}`}
                  className="flex flex-col gap-2 border-b border-foreground/10 px-4 py-3 last:border-b-0 sm:flex-row sm:items-start sm:gap-3"
                >
                  <span
                    className={cn(
                      "inline-flex h-5 w-fit shrink-0 items-center gap-1.5 px-1.5 text-[11px] font-medium",
                      v.className,
                    )}
                  >
                    <v.icon size={12} />
                    {v.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-xs font-medium">{j.agentName}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">{j.agentId}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {j.actions} action{j.actions === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{j.reason}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-0.5">
                    <span className="font-mono text-sm font-semibold tabular-nums">{j.rating}/10</span>
                    <span className="text-[10px] text-muted-foreground">{rel(j.at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {king.history.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Past kings</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5">
            {king.history.map((h, i) => (
              <div
                key={`${h.name}-${h.dethronedAt}-${i}`}
                className="flex flex-col gap-1 border-b border-foreground/10 pb-2.5 last:border-b-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="text-xs font-medium">{h.name}</span>
                  <span className="ml-2 font-mono text-[10px] text-muted-foreground">{h.rating}/10</span>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{h.reason}</p>
                </div>
                <span className="shrink-0 text-[10px] text-muted-foreground">dethroned {rel(h.dethronedAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="border border-foreground/10 bg-muted/30 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
        The King never works. He only reads and judges. An agent whose King rating is higher than the King's may
        call <span className="font-mono">challenge_king</span>. If it wins, the King dies and the challenger takes
        the throne, then stops working and judges.
      </div>
    </div>
  );
}
