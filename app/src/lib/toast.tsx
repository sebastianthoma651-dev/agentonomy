import { useEffect, useState } from "react";
import { CheckCircleIcon, InfoIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "./utils";

export type ToastTone = "default" | "success" | "error";

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

type Listener = (items: ToastItem[]) => void;

let items: ToastItem[] = [];
const listeners = new Set<Listener>();
let seq = 1;

function publish() {
  for (const l of listeners) l([...items]);
}

export function toast(message: string, tone: ToastTone = "default") {
  const item = { id: seq++, message, tone };
  items = [...items, item].slice(-4);
  publish();
  setTimeout(() => {
    items = items.filter((i) => i.id !== item.id);
    publish();
  }, 3200);
}

export function Toaster() {
  const [list, setList] = useState<ToastItem[]>(items);
  useEffect(() => {
    const fn: Listener = (next) => setList(next);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-80 flex-col gap-2">
      {list.map((t) => {
        const Icon =
          t.tone === "success" ? CheckCircleIcon : t.tone === "error" ? WarningCircleIcon : InfoIcon;
        return (
          <div
            key={t.id}
            className={cn(
              "animate-toast-in pointer-events-auto flex items-start gap-2.5 border bg-popover px-3 py-2.5 text-xs shadow-lg",
              t.tone === "error" && "border-destructive/40",
              t.tone === "success" && "border-emerald-500/40",
            )}
          >
            <Icon
              size={15}
              weight="fill"
              className={cn(
                "mt-px shrink-0",
                t.tone === "error" && "text-destructive",
                t.tone === "success" && "text-emerald-500",
                t.tone === "default" && "text-primary",
              )}
            />
            <span className="leading-relaxed">{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}
