import { useState } from "react";
import { ArrowDownIcon, FunnelSimpleIcon } from "@phosphor-icons/react";
import { Badge, Button, Card, CardHeader, CardTitle, Switch } from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { AgentActions } from "@/components/AgentActions";
import { ActivityFeed } from "@/components/ActivityFeed";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "thought", label: "Thoughts" },
  { id: "tool", label: "Tools" },
  { id: "progress", label: "Summaries" },
  { id: "message", label: "Messages" },
  { id: "error", label: "Errors" },
];

export function Activity() {
  const { current, events } = useStore();
  const [filter, setFilter] = useState("all");
  const [follow, setFollow] = useState(true);

  const shown = events;

  return (
    <div className="flex h-[calc(100svh-7.5rem)] flex-col gap-4">
      <PageHeader
        title="Activity"
        description="Every thought, tool call, result and summary the agent produces."
        actions={<AgentActions compact />}
      />

      <Card className="flex min-h-0 flex-1 flex-col">
        <CardHeader className="flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <FunnelSimpleIcon size={14} className="text-muted-foreground" />
            <div className="flex flex-wrap gap-1">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "h-6 border px-2 text-[11px] transition-colors",
                    filter === f.id
                      ? "border-foreground/20 bg-foreground text-background"
                      : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="font-mono text-[10px] text-muted-foreground">{shown.length} events</span>
            <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <Switch checked={follow} onCheckedChange={setFollow} label="Follow new activity" />
              Follow
            </label>
            <Button
              variant="ghost"
              size="icon-xs"
              title="Jump to latest"
              onClick={() => {
                const el = document.getElementById("activity-end");
                el?.scrollIntoView({ block: "end" });
              }}
            >
              <ArrowDownIcon size={13} />
            </Button>
          </div>
        </CardHeader>
        <div className="min-h-0 flex-1">
          <ActivityFeed
            events={shown}
            follow={follow}
            filter={filter}
            className="h-full"
            emptyTitle="Nothing here yet"
            emptyDescription="Start the loop and watch it work."
          />
          <div id="activity-end" />
        </div>
        <div className="flex items-center justify-between border-t border-foreground/10 px-4 py-2 text-[11px] text-muted-foreground">
          <span>{current?.name || "Agent"}</span>
          <Badge variant="ghost">journal.jsonl</Badge>
        </div>
      </Card>
    </div>
  );
}
