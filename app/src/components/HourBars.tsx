import type { Event } from "@/lib/types";

function bucket(events: Event[], hours = 24) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const buckets: { label: string; count: number }[] = [];
  for (let i = hours - 1; i >= 0; i--) {
    const start = new Date(now.getTime() - i * 3_600_000);
    const end = new Date(start.getTime() + 3_600_000);
    const count = events.filter((e) => {
      const t = new Date(e.t).getTime();
      return t >= start.getTime() && t < end.getTime();
    }).length;
    buckets.push({
      label: start.toLocaleTimeString([], { hour: "2-digit", hour12: false }),
      count,
    });
  }
  return buckets;
}

export function HourBars({ events }: { events: Event[] }) {
  const data = bucket(events);
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((n, d) => n + d.count, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums">{total}</span>
        <span className="text-[11px] text-muted-foreground">events in the last 24 hours</span>
      </div>
      <div className="flex h-[92px] items-end gap-[3px] border-b border-border">
        {data.map((d, i) => (
          <div
            key={i}
            title={`${d.label}:00 — ${d.count} events`}
            className="group relative flex h-full flex-1 items-end"
          >
            <div
              className={
                d.count === 0
                  ? "w-full bg-transparent"
                  : "w-full bg-primary/75 transition-colors group-hover:bg-primary"
              }
              style={{ height: `${d.count === 0 ? 0 : Math.max(4, (d.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{data[0]?.label}:00</span>
        <span>now</span>
      </div>
    </div>
  );
}
