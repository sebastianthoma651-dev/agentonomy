import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChatCircleDotsIcon,
  GearSixIcon,
  MagnifyingGlassIcon,
  PulseIcon,
  SparkleIcon,
  SquaresFourIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/ui";
import type { Page } from "@/lib/types";

const PAGES: { id: Page; label: string; icon: Icon }[] = [
  { id: "overview", label: "Overview", icon: SquaresFourIcon },
  { id: "activity", label: "Activity", icon: PulseIcon },
  { id: "chat", label: "Chat", icon: ChatCircleDotsIcon },
  { id: "soul", label: "Soul", icon: SparkleIcon },
  { id: "colony", label: "Colony", icon: UsersThreeIcon },
  { id: "settings", label: "Settings", icon: GearSixIcon },
];

type Item =
  | { kind: "page"; id: Page; label: string; icon: Icon; hint: string }
  | { kind: "agent"; id: string; label: string; status: string; hint: string };

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setPage, agents, selectAgent } = useStore();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const pages: Item[] = PAGES.map((p) => ({
      kind: "page",
      id: p.id,
      label: p.label,
      icon: p.icon,
      hint: "Page",
    }));
    const agentItems: Item[] = agents.map((a) => ({
      kind: "agent",
      id: a.id,
      label: a.name,
      status: a.status,
      hint: a.depth > 0 ? `Child · ${a.model}` : "Root agent",
    }));
    const all = [...pages, ...agentItems];
    const q = query.trim().toLowerCase();
    return q ? all.filter((i) => i.label.toLowerCase().includes(q)) : all;
  }, [agents, query]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  if (!open) return null;

  const choose = (item: Item) => {
    if (item.kind === "page") setPage(item.id);
    else {
      selectAgent(item.id);
      setPage("overview");
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        className="animate-fade-in relative w-full max-w-lg border border-foreground/10 bg-popover shadow-2xl"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => Math.min(items.length - 1, i + 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          }
          if (e.key === "Enter" && items[active]) {
            e.preventDefault();
            choose(items[active]);
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-foreground/10 px-3">
          <MagnifyingGlassIcon size={16} className="text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages and agents…"
            className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="border border-border px-1.5 font-mono text-[10px] text-muted-foreground">esc</kbd>
        </div>
        <div className="max-h-[340px] overflow-y-auto py-1">
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">No matches.</p>
          ) : (
            items.map((item, index) => (
              <button
                key={`${item.kind}-${item.id}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(item)}
                className={cn(
                  "flex h-9 w-full items-center gap-2.5 px-3 text-left text-[13px]",
                  index === active ? "bg-muted text-foreground" : "text-foreground/85",
                )}
              >
                {item.kind === "page" ? (
                  <item.icon size={16} className="text-muted-foreground" />
                ) : (
                  <StatusDot status={item.status as never} />
                )}
                <span className="flex-1 truncate">{item.label}</span>
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{item.hint}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
