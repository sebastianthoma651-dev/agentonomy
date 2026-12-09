import { useState } from "react";
import {
  ArrowRightIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RobotIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  Modal,
  Spinner,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { useStore } from "@/store";
import { fmtNum, rel, shortText } from "@/lib/format";

export function Colony() {
  const { agents, currentId, selectAgent, setPage, spawn, actOn, overview, config } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [genesis, setGenesis] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await spawn(name.trim(), genesis.trim());
      setOpen(false);
      setName("");
      setGenesis("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot create the child.");
    } finally {
      setBusy(false);
    }
  }

  const canSpawn = agents.length < (config?.maxChildren ?? 4) + 1;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Colony"
        description={`${agents.length} agent${agents.length === 1 ? "" : "s"}. Each has its own workspace, soul, memory and goal.`}
        actions={
          <Button onClick={() => setOpen(true)} disabled={!canSpawn}>
            <PlusIcon size={14} />
            New agent
          </Button>
        }
      />

      {agents.length === 0 ? (
        <Card>
          <EmptyState icon={UsersThreeIcon} title="No agents" description="Finish setup to create the first agent." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {agents.map((agent) => (
            <Card key={agent.id} className={agent.id === currentId ? "border-foreground/25" : undefined}>
              <CardHeader>
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="grid size-8 shrink-0 place-items-center border border-border bg-muted">
                    <RobotIcon size={16} weight="duotone" />
                  </div>
                  <div className="min-w-0">
                    <CardTitle className="truncate text-[13px]">{agent.name}</CardTitle>
                    <div className="text-[10px] text-muted-foreground">
                      {agent.depth === 0 ? "Root agent" : `Child · level ${agent.depth}`}
                    </div>
                  </div>
                </div>
                <StatusBadge status={agent.status} />
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                <p className="min-h-[34px] text-xs leading-relaxed text-muted-foreground">
                  {agent.goal ? shortText(agent.goal, 110) : "No goal set."}
                </p>
                <div className="grid grid-cols-2 gap-2 border-t border-foreground/10 pt-3 text-center">
                  <div>
                    <div className="font-mono text-sm font-semibold tabular-nums">{fmtNum(agent.memoryCount)}</div>
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">memory</div>
                  </div>
                  <div>
                    <div className="font-mono text-sm font-semibold tabular-nums">{fmtNum(agent.childrenCount)}</div>
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">children</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <Badge variant="ghost" className="px-0 font-mono">
                    {agent.model}
                  </Badge>
                  <span>updated {rel(agent.lastTurnAt)}</span>
                </div>
                {agent.lastError ? (
                  <div className="border border-destructive/30 bg-destructive/5 px-2 py-1.5 text-[10px] text-destructive">
                    {shortText(agent.lastError, 120)}
                  </div>
                ) : null}
              </CardContent>
              <CardFooter className="justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    selectAgent(agent.id);
                    setPage("overview");
                  }}
                >
                  Open
                  <ArrowRightIcon size={13} />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    actOn(
                      agent.id,
                      agent.status === "paused" || agent.status === "error" || agent.status === "dead" ? "start" : "pause",
                    )
                  }
                >
                  {agent.status === "paused" || agent.status === "error" || agent.status === "dead" ? (
                    <>
                      <PlayIcon size={13} weight="fill" /> {agent.status === "dead" ? "Revive" : "Start"}
                    </>
                  ) : (
                    <>
                      <PauseIcon size={13} weight="fill" /> Pause
                    </>
                  )}
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Limit {config?.maxChildren ?? 4} children, set in Settings. Children can create their own children until the limit.
        {overview ? ` Data folder: ${overview.dataDir}` : ""}
      </p>

      <Modal open={open} onClose={() => setOpen(false)} title="Create an agent" description="It starts its own loop as soon as it is born.">
        <form onSubmit={create} className="flex flex-col gap-3.5">
          <Field label="Name" htmlFor="child-name">
            <Input
              id="child-name"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Scout"
            />
          </Field>
          <Field label="Genesis" htmlFor="child-genesis" hint="The seed purpose it will pursue on its own.">
            <Textarea
              id="child-genesis"
              required
              rows={4}
              value={genesis}
              onChange={(e) => setGenesis(e.target.value)}
              placeholder="Research small, useful developer tools and write one."
            />
          </Field>
          {error ? (
            <div className="border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">{error}</div>
          ) : null}
          <div className="flex justify-end gap-2 border-t border-foreground/10 pt-3">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || !genesis.trim()}>
              {busy ? <Spinner /> : <PlusIcon size={14} />}
              Birth
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
