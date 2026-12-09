import type { Icon } from "@phosphor-icons/react";
import { Card, CardContent } from "@/components/ui";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  icon: Icon,
  sub,
  badge,
  className,
  valueClassName,
}: {
  label: string;
  value: string;
  icon: Icon;
  sub?: string;
  badge?: string;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 shrink-0 place-items-center border border-border bg-muted text-foreground">
              <Icon size={19} weight="duotone" />
            </div>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
          {badge ? (
            <span className="border border-transparent bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
              {badge}
            </span>
          ) : null}
        </div>
        <p title={value} className={cn("text-3xl font-bold tracking-tight tabular-nums", valueClassName)}>
          {value}
        </p>
        {sub ? <p className="text-[11px] leading-relaxed text-muted-foreground">{sub}</p> : null}
      </CardContent>
    </Card>
  );
}
