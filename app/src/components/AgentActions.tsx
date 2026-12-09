import { ArrowClockwiseIcon, PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui";
import { useStore } from "@/store";

export function AgentActions({ compact = false }: { compact?: boolean }) {
  const { current, act } = useStore();
  if (!current) return null;
  const dead = current.status === "dead";
  const paused = current.status === "paused" || current.status === "error" || dead;

  if (dead) {
    return (
      <Button onClick={() => act("start")} size={compact ? "sm" : "default"} title="Give it another window">
        <ArrowClockwiseIcon size={14} />
        Revive
      </Button>
    );
  }

  return paused ? (
    <Button onClick={() => act("start")} size={compact ? "sm" : "default"}>
      <PlayIcon size={14} weight="fill" />
      Start
    </Button>
  ) : (
    <Button variant="outline" onClick={() => act("pause")} size={compact ? "sm" : "default"}>
      <PauseIcon size={14} weight="fill" />
      Pause
    </Button>
  );
}
