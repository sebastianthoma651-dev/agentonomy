import {
  ChatCircleDotsIcon,
  CrownSimpleIcon,
  GearSixIcon,
  LightbulbIcon,
  StorefrontIcon,
  PulseIcon,
  SparkleIcon,
  SquaresFourIcon,
  UsersThreeIcon,
  SidebarSimpleIcon,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import { StatusDot } from "@/components/ui";
import type { Page } from "@/lib/types";

const GROUPS: { label: string; items: { id: Page; label: string; icon: Icon }[] }[] = [
  {
    label: "Agent",
    items: [
      { id: "overview", label: "Overview", icon: SquaresFourIcon },
      { id: "activity", label: "Activity", icon: PulseIcon },
      { id: "chat", label: "Chat", icon: ChatCircleDotsIcon },
      { id: "ideas", label: "Idea Dropper", icon: LightbulbIcon },
      { id: "showroom", label: "Showroom", icon: StorefrontIcon },
    ],
  },
  {
    label: "Identity",
    items: [
      { id: "throne", label: "Throne", icon: CrownSimpleIcon },
      { id: "soul", label: "Soul", icon: SparkleIcon },
      { id: "colony", label: "Colony", icon: UsersThreeIcon },
    ],
  },
];

function NavButton({
  active,
  collapsed,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  collapsed: boolean;
  icon: Icon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={cn(
        "relative flex h-9 w-full items-center gap-2.5 px-2.5 text-left text-[13px] text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        collapsed && "justify-center px-0",
      )}
    >
      {active ? <span className="absolute inset-y-1.5 left-0 w-[3px] bg-foreground" /> : null}
      <Icon size={17} weight={active ? "fill" : "regular"} className="shrink-0" />
      {!collapsed ? <span className="truncate">{label}</span> : null}
    </button>
  );
}

export function Sidebar() {
  const { page, setPage, collapsed, setCollapsed, agents, currentId, selectAgent } = useStore();
  const alive = agents.filter((a) => a.status !== "paused" && a.status !== "dead" && !a.lastError).length;

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200",
        collapsed ? "w-[60px]" : "w-64",
      )}
    >
      <div className={cn("flex h-16 shrink-0 items-center gap-2.5 border-b border-sidebar-border", collapsed ? "justify-center px-2" : "px-4")}>
        <div className="grid size-8 shrink-0 place-items-center bg-primary text-primary-foreground">
          <SparkleIcon size={16} weight="fill" />
        </div>
        {!collapsed ? (
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight">Agentonomy</div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Desktop</div>
          </div>
        ) : null}
      </div>

      <nav className="flex flex-col gap-4 px-2 py-3">
        {GROUPS.map((group) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            {!collapsed ? (
              <div className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-[0.13em] text-muted-foreground">
                {group.label}
              </div>
            ) : null}
            {group.items.map((item) => (
              <NavButton
                key={item.id}
                active={page === item.id}
                collapsed={collapsed}
                icon={item.icon}
                label={item.label}
                onClick={() => setPage(item.id)}
              />
            ))}
          </div>
        ))}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-sidebar-border px-2 py-3">
        {!collapsed ? (
          <div className="flex items-center justify-between px-2.5 pb-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.13em] text-muted-foreground">Agents</span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {alive}/{agents.length}
            </span>
          </div>
        ) : null}
        <div className="flex flex-col gap-0.5">
          {agents.map((agent) => (
            <button
              key={agent.id}
              onClick={() => selectAgent(agent.id)}
              title={collapsed ? agent.name : undefined}
              className={cn(
                "flex h-8 w-full items-center gap-2 px-2.5 text-left text-xs transition-colors hover:bg-sidebar-accent",
                agent.id === currentId && "bg-sidebar-accent text-sidebar-accent-foreground",
                collapsed && "justify-center px-0",
              )}
            >
              <StatusDot status={agent.status} />
              {!collapsed ? <span className="min-w-0 flex-1 truncate">{agent.name}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-sidebar-border px-2 py-2">
        <NavButton
          active={page === "settings"}
          collapsed={collapsed}
          icon={GearSixIcon}
          label="Settings"
          onClick={() => setPage("settings")}
        />
        <button
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            "mt-0.5 flex h-8 w-full items-center gap-2.5 px-2.5 text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground",
            collapsed && "justify-center px-0",
          )}
          title="Toggle sidebar"
        >
          <SidebarSimpleIcon size={16} />
          {!collapsed ? <span>Collapse</span> : null}
        </button>
      </div>
    </aside>
  );
}
