import {
  BrainIcon,
  ChatCircleDotsIcon,
  ClockIcon,
  CoinsIcon,
  CpuIcon,
  FolderSimpleIcon,
  GaugeIcon,
  RepeatIcon,
  TargetIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { Badge, Button, Card, CardContent, CardFooter, CardHeader, CardTitle, EmptyState } from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { AgentActions } from "@/components/AgentActions";
import { StatCard } from "@/components/StatCard";
import { HourBars } from "@/components/HourBars";
import { ActivityFeed } from "@/components/ActivityFeed";
import { useStore } from "@/store";
import { fmtNum, hostOf, rel, shortText, uptime } from "@/lib/format";

export function Overview() {
  const { current, currentId, detail, events, setPage, overview, config } = useStore();

  if (!current) {
    return <div className="py-20 text-center text-sm text-muted-foreground">No agent yet.</div>;
  }

  const live = currentId === (detail?.id ?? currentId) ? events : [];
  const secondsLeft = current.secondsLeft ?? 0;
  const windowTotal = Math.max(1, (current.windowMinutes || 30) * 60);
  const lifePct = Math.min(100, Math.max(0, 100 * (1 - secondsLeft / windowTotal)));
  const energyPct = Math.min(100, Math.max(0, (100 * current.energy) / Math.max(1, current.maxEnergy)));
  const lowEnergy = energyPct < 30;
  const leftLabel =
    secondsLeft >= 3600
      ? `${Math.floor(secondsLeft / 3600)}h ${Math.floor((secondsLeft % 3600) / 60)}m`
      : secondsLeft >= 60
        ? `${Math.floor(secondsLeft / 60)}m`
        : `${secondsLeft}s`;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Overview"
        description={
          <span>
            {current.name} is{" "}
            <span className={current.status === "thinking" ? "text-amber-600 dark:text-amber-400" : ""}>
              {current.status === "thinking" ? "thinking" : current.status}
            </span>{" "}
            · up {uptime(current.createdAt)} · {current.windowActions} actions this window
          </span>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setPage("chat")}>
              <ChatCircleDotsIcon size={14} />
              Message
            </Button>
            <AgentActions />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Children"
          value={fmtNum(current.childrenCount)}
          icon={UsersThreeIcon}
          sub={config ? `${config.maxChildren} allowed` : "agents spawned"}
        />
        <StatCard
          label="Memory"
          value={fmtNum(current.memoryCount)}
          icon={BrainIcon}
          sub="durable notes saved"
        />
        <StatCard
          label="Model"
          value={current.model.split("/").pop() || current.model}
          icon={CpuIcon}
          sub={config ? hostOf(config.baseUrl) : ""}
          valueClassName="truncate text-2xl"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
              <Badge variant="secondary">last 24h</Badge>
            </CardHeader>
            <CardContent className="py-3">
              <HourBars events={live} />
            </CardContent>
          </Card>

          <Card className="min-h-0">
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <Button variant="ghost" size="xs" onClick={() => setPage("activity")}>
                View all
              </Button>
            </CardHeader>
            <ActivityFeed
              events={live.slice(-40)}
              className="h-[300px]"
              emptyTitle="Quiet for now"
              emptyDescription="Start the loop. Every thought and tool call lands here."
            />
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card className={current.status === "dead" ? "border-destructive/50" : undefined}>
            <CardHeader>
              <CardTitle>Life</CardTitle>
              <Badge variant="outline">{current.status === "dead" ? "Dead" : `${current.windowMinutes}m window`}</Badge>
            </CardHeader>
            {current.status === "dead" ? (
              <CardContent className="flex flex-col gap-3">
                <p className="text-xs leading-relaxed text-destructive">
                  {current.ratingNote || "It stopped. No progress was worth another window."}
                </p>
                <div className="flex gap-2">
                  <AgentActions compact />
                </div>
              </CardContent>
            ) : (
              <>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-2xl font-bold tabular-nums">{leftLabel}</span>
                    <span className="text-[11px] text-muted-foreground">left in this window</span>
                  </div>
                  <div className="h-1.5 w-full bg-muted">
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${lifePct}%` }} />
                  </div>
                  <div className="flex items-baseline justify-between gap-2 pt-1">
                    <span className={`font-mono text-lg font-bold tabular-nums ${lowEnergy ? "text-destructive" : ""}`}>
                      {fmtNum(current.energy)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">about {fmtNum(current.callsLeft)} calls left</span>
                  </div>
                  <div className="h-1.5 w-full bg-muted">
                    <div
                      className={`h-full transition-[width] ${lowEnergy ? "bg-destructive" : "bg-emerald-500"}`}
                      style={{ width: `${energyPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{current.windowActions} meaningful actions</span>
                    <span>
                      {current.rating ? `King rating ${current.rating}/10` : `minimum ${current.minRating}/10`}
                    </span>
                  </div>
                  {current.ratingNote ? (
                    <p className="text-[11px] leading-relaxed text-muted-foreground">{current.ratingNote}</p>
                  ) : null}
                </CardContent>
                <CardFooter className="text-[11px] leading-relaxed text-muted-foreground">
                  {current.status === "paused"
                    ? "Clock paused. The time left is kept until you start it again."
                    : "The King judges every window. Zero actions or a low rating ends it."}
                </CardFooter>
              </>
            )}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Goal</CardTitle>
              <TargetIcon size={15} className="text-muted-foreground" />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {current.goal ? (
                <>
                  <p className="text-sm leading-relaxed">{current.goal}</p>
                  {current.steps?.length ? (
                    <ul className="flex flex-col gap-1.5">
                      {current.steps.map((s, i) => (
                        <li key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                          <span className="mt-0.5 size-3 shrink-0 border border-border" />
                          {s.text}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  No goal set. The agent chooses its next move from its genesis and its own ideas.
                </p>
              )}
            </CardContent>
            <CardFooter className="justify-between text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <GaugeIcon size={13} />
                {current.status === "thinking" ? "working now" : current.status === "dead" ? "stopped" : "waiting"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ClockIcon size={13} />
                works without a break
              </span>
            </CardFooter>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Worklog</CardTitle>
              <Button variant="ghost" size="xs" onClick={() => setPage("soul")}>
                Edit
              </Button>
            </CardHeader>
            <CardContent>
              {detail?.worklog?.trim() ? (
                <pre className="max-h-40 overflow-hidden whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-muted-foreground">
                  {shortText(detail.worklog, 420)}
                </pre>
              ) : (
                <p className="text-xs text-muted-foreground">Nothing written yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Session</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-[11px]">
              {[
                { icon: CpuIcon, k: "Endpoint", v: config ? hostOf(config.baseUrl) : "—" },
                { icon: CoinsIcon, k: "Cost", v: "No wallet, no credits" },
                { icon: FolderSimpleIcon, k: "Workspace", v: current.workspace },
                { icon: ClockIcon, k: "Created", v: rel(current.createdAt) },
              ].map((row) => (
                <div key={row.k} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <row.icon size={13} />
                    {row.k}
                  </span>
                  <span className="truncate text-right font-mono text-[10px]" title={row.v}>
                    {row.v}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      {current.lastError ? (
        <Card className="border-destructive/40">
          <CardContent className="p-3 text-xs text-destructive">
            Last error: {current.lastError}
          </CardContent>
        </Card>
      ) : null}

      {live.length === 0 ? (
        <Card>
          <EmptyState
            icon={RepeatIcon}
            title="The loop is ready"
            description="Press Start at the top right. The agent will pick a step, use its tools, and write down what changed."
          />
        </Card>
      ) : null}
    </div>
  );
}
