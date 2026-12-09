import {
  MagnifyingGlassIcon,
  MoonIcon,
  SidebarSimpleIcon,
  SunIcon,
} from "@phosphor-icons/react";
import { Button, Kbd, Separator } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import { initials } from "@/lib/format";

export function Header({ onSearch }: { onSearch: () => void }) {
  const { collapsed, setCollapsed, theme, setTheme, current, connection } = useStore();

  return (
    <header className="z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-background/80 px-4 backdrop-blur-md">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar">
          <SidebarSimpleIcon size={17} />
        </Button>
        <Separator />
        <button
          onClick={onSearch}
          className="flex h-8 w-full max-w-sm items-center gap-2.5 border border-border bg-transparent px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted/60"
        >
          <MagnifyingGlassIcon size={15} />
          <span className="flex-1 text-left">Search</span>
          <Kbd>{navigator.platform.toLowerCase().includes("mac") ? "⌘K" : "Ctrl K"}</Kbd>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
          <span
            className={cn(
              "size-1.5 rounded-full",
              connection === "live" && "bg-emerald-500",
              connection === "connecting" && "status-pulse bg-amber-500",
              connection === "offline" && "bg-red-500",
            )}
          />
          {connection === "live" ? "Live" : connection === "connecting" ? "Connecting" : "Offline"}
        </span>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label="Toggle theme"
          title="Toggle theme"
        >
          {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
        </Button>
        <div
          className="grid size-8 place-items-center border border-border bg-muted text-[11px] font-semibold"
          title={current?.name || "Agent"}
        >
          {initials(current?.name || "Agentonomy")}
        </div>
      </div>
    </header>
  );
}
