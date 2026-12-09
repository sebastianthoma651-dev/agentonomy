import { StarIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export function Stars({
  rating,
  className,
  onRate,
}: {
  rating: number | null;
  className?: string;
  onRate?: (value: number) => void;
}) {
  const value = Number.isFinite(Number(rating)) ? Math.max(0, Math.min(10, Math.round(Number(rating)))) : 0;
  const stars = Array.from({ length: 10 }).map((_, i) => {
    const filled = i < value;
    const icon = (
      <StarIcon
        size={onRate ? 16 : 11}
        weight={filled ? "fill" : "regular"}
        className={filled ? "text-amber-500" : "text-muted-foreground/40"}
      />
    );
    if (!onRate) return <span key={i}>{icon}</span>;
    return (
      <button
        key={i}
        type="button"
        aria-label={`Rate ${i + 1} of 10`}
        title={`${i + 1}/10`}
        onClick={() => onRate(i + 1)}
        className="transition-transform hover:scale-110"
      >
        {icon}
      </button>
    );
  });

  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} title={value ? `${value}/10` : "Not rated"}>
      {stars}
      <span className="ml-1 font-mono text-[10px] text-muted-foreground">{value ? `${value}/10` : "—"}</span>
    </span>
  );
}
