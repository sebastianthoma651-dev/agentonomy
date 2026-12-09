import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpIcon,
  ArrowsDownUpIcon,
  CaretDownIcon,
  CaretUpIcon,
  FileIcon,
  LightbulbIcon,
  PaperclipIcon,
  TrashIcon,
  XIcon,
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
  Spinner,
  Textarea,
} from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { Stars } from "@/components/Stars";
import { useStore } from "@/store";
import { api } from "@/lib/api";
import { rel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";
import type { Drop, DropPriority } from "@/lib/types";

const PRIORITIES: DropPriority[] = ["urgent", "high", "normal", "low"];
const PRIORITY_LABEL: Record<DropPriority, string> = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
};

interface Picked {
  name: string;
  size: number;
  data: string;
}

const MAX_BYTES = 8 * 1024 * 1024;

function readFile(file: File): Promise<Picked> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_BYTES) {
      reject(new Error(`${file.name} is larger than 8 MB.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        name: file.name,
        size: file.size,
        data: String(reader.result || "").replace(/^data:[^;]+;base64,/, ""),
      });
    reader.onerror = () => reject(new Error(`Cannot read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function sizeLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function IdeaDropper() {
  const { config } = useStore();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Picked[]>([]);
  const [drops, setDrops] = useState<Drop[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [priority, setPriorityState] = useState<DropPriority>("normal");
  const [busyDrop, setBusyDrop] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.drops();
      setDrops(res.drops);
    } catch {
      /* list stays as it was */
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 6000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function addFiles(list: FileList | File[]) {
    const next: Picked[] = [];
    for (const file of Array.from(list)) {
      try {
        next.push(await readFile(file));
      } catch (err) {
        toast(err instanceof Error ? err.message : "Cannot read that file.", "error");
      }
    }
    if (next.length) setFiles((f) => [...f, ...next].slice(0, 8));
  }

  function priorityRank(d: Drop) {
    const i = PRIORITIES.indexOf(d.priority || "normal");
    return i === -1 ? 2 : i;
  }

  function isFinished(d: Drop) {
    return d.status === "done" || d.status === "dropped";
  }

  function stepPriority(d: Drop, dir: 1 | -1) {
    const i = Math.max(0, Math.min(PRIORITIES.length - 1, priorityRank(d) + dir));
    return PRIORITIES[i];
  }

  async function setPriority(d: Drop, next: DropPriority) {
    if (busyDrop || d.priority === next) return;
    setBusyDrop(d.id);
    try {
      const res = await api.setDropPriority(d.id, next);
      setDrops(res.drops);
      toast(`Priority set to ${PRIORITY_LABEL[next]}. The agent got the new work order.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Cannot set priority.", "error");
    } finally {
      setBusyDrop(null);
    }
  }

  async function submit() {
    if (busy || (!text.trim() && !files.length)) return;
    setBusy(true);
    try {
      const res = await api.drop({
        text: text.trim(),
        files: files.map((f) => ({ name: f.name, data: f.data })),
        priority,
      });
      setText("");
      setFiles([]);
      setDrops((d) => {
        const next = [res.drop, ...d];
        return next.sort((a, b) => priorityRank(a) - priorityRank(b) || String(a.at).localeCompare(String(b.at)));
      });
      toast("Dropped. The agent will look at it on its next step.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Drop failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Idea Dropper"
        description="Paste anything. A link, a file path, a repo, a picture or a thought. The agent reads it and decides what to build with it."
      />

      <Card>
        <CardHeader>
          <CardTitle>Drop something</CardTitle>
          <Badge variant="outline">{files.length}/8 files</Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
            }}
            className={cn(
              "flex flex-col gap-2 border border-dashed p-3 transition-colors",
              dragging ? "border-primary bg-primary/5" : "border-foreground/20",
            )}
          >
            <Textarea
              rows={7}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault();
                  addFiles(e.clipboardData.files);
                }
              }}
              placeholder={
                "Paste a link, a file path, a picture or a long note here.\n\nExample: https://github.com/someone/a-claude-skill — make a small demo that shows what this skill can do."
              }
              className="min-h-[160px] resize-none border-0 bg-transparent p-1 text-sm focus-visible:ring-0"
            />
            <div className="flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-2.5">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <PaperclipIcon size={14} />
                Drag files here, paste a picture, or pick files. Text, code, images and archives are fine.
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  Priority
                  <select
                    value={priority}
                    onChange={(e) => setPriorityState(e.target.value as DropPriority)}
                    className="h-7 border border-foreground/20 bg-background px-1.5 text-[11px] text-foreground"
                    aria-label="Priority for this drop"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {PRIORITY_LABEL[p]}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  ref={input}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
                  <PaperclipIcon size={14} />
                  Add files
                </Button>
                <Button type="button" onClick={submit} disabled={busy || (!text.trim() && !files.length)}>
                  {busy ? <Spinner /> : <ArrowUpIcon size={14} weight="bold" />}
                  Drop it
                </Button>
              </div>
            </div>
          </div>

          {files.length ? (
            <div className="flex flex-col gap-1.5">
              {files.map((f, i) => (
                <div
                  key={`${f.name}-${i}`}
                  className="flex items-center gap-2 border border-foreground/10 px-2.5 py-1.5 text-[11px]"
                >
                  <FileIcon size={14} className="shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="font-mono text-muted-foreground">{sizeLabel(f.size)}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => setFiles((list) => list.filter((_, index) => index !== i))}
                    className="grid size-5 shrink-0 place-items-center text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <XIcon size={12} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setFiles([])}
                className="inline-flex items-center gap-1 self-start text-[11px] text-muted-foreground hover:text-foreground"
              >
                <TrashIcon size={12} />
                Clear files
              </button>
            </div>
          ) : null}
        </CardContent>
        <CardFooter className="text-[11px] leading-relaxed text-muted-foreground">
          The drop lands in the agent's workspace. One agent reads it and decides what to do. If the agent is paused, it starts
          again. Work order: urgent first, then high, normal, low. You can change a priority at any time below.
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dropped ideas</CardTitle>
          <Badge variant="secondary">{drops.length}</Badge>
        </CardHeader>
        <CardContent className="p-0">
          {drops.length === 0 ? (
            <EmptyState
              icon={LightbulbIcon}
              title="Nothing dropped yet"
              description="Your first drop wakes the agent with a new direction."
            />
          ) : (
            <div className="flex flex-col divide-y divide-foreground/10">
              {drops.map((d, index) => (
                <div key={d.id} className="flex flex-col gap-1 px-4 py-3">
                  <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                    <span className="font-mono">
                      {!isFinished(d) ? `#${index + 1} · ` : null}
                      {d.id}
                    </span>
                    <span>{rel(d.at)}</span>
                  </div>
                  {d.text ? (
                    <p className="line-clamp-3 text-xs leading-relaxed">{d.text}</p>
                  ) : (
                    <p className="text-xs text-muted-foreground">Files only.</p>
                  )}
                  {d.files?.length ? (
                    <div className="mt-0.5 flex flex-wrap gap-1.5">
                      {d.files.map((f) => (
                        <span
                          key={f.name}
                          className="inline-flex items-center gap-1 border border-foreground/10 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                        >
                          <FileIcon size={11} />
                          {f.name} · {sizeLabel(f.size)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex h-5 items-center px-1.5 text-[10px] font-medium",
                        d.status === "done"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : d.status === "dropped"
                            ? "bg-destructive/10 text-destructive"
                            : d.status === "working"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                              : "bg-muted text-muted-foreground",
                      )}
                    >
                      {d.status === "done"
                        ? "Done"
                        : d.status === "dropped"
                          ? "Dropped"
                          : d.status === "working"
                            ? "Working"
                            : "Open"}
                    </span>
                    <span
                      className={cn(
                        "inline-flex h-5 items-center px-1.5 text-[10px] font-medium",
                        d.priority === "urgent"
                          ? "bg-destructive/15 text-destructive"
                          : d.priority === "high"
                            ? "bg-amber-500/20 text-amber-700 dark:text-amber-400"
                            : d.priority === "normal"
                              ? "bg-sky-500/15 text-sky-700 dark:text-sky-400"
                              : "bg-muted text-muted-foreground",
                      )}
                    >
                      {PRIORITY_LABEL[d.priority || "normal"]}
                    </span>
                    {!isFinished(d) ? (
                      <span className="ml-auto flex items-center gap-1">
                        <span className="hidden items-center gap-1 text-[10px] text-muted-foreground sm:inline-flex">
                          <ArrowsDownUpIcon size={11} />
                          Priority
                        </span>
                        <button
                          type="button"
                          aria-label={`Raise priority of ${d.id}`}
                          disabled={busyDrop === d.id || priorityRank(d) === 0}
                          onClick={() => setPriority(d, stepPriority(d, -1))}
                          className="grid size-6 place-items-center border border-foreground/15 hover:bg-muted disabled:opacity-30"
                        >
                          <CaretUpIcon size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Lower priority of ${d.id}`}
                          disabled={busyDrop === d.id || priorityRank(d) === PRIORITIES.length - 1}
                          onClick={() => setPriority(d, stepPriority(d, 1))}
                          className="grid size-6 place-items-center border border-foreground/15 hover:bg-muted disabled:opacity-30"
                        >
                          <CaretDownIcon size={13} />
                        </button>
                        <select
                          value={d.priority || "normal"}
                          onChange={(e) => setPriority(d, e.target.value as DropPriority)}
                          disabled={busyDrop === d.id}
                          aria-label={`Priority for ${d.id}`}
                          className="h-6 border border-foreground/15 bg-background px-1 text-[10px] disabled:opacity-50"
                        >
                          {PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {PRIORITY_LABEL[p]}
                            </option>
                          ))}
                        </select>
                        {busyDrop === d.id ? <Spinner /> : null}
                      </span>
                    ) : null}
                    <Stars rating={d.rating ?? null} />
                  </div>
                  {d.note ? <p className="text-[11px] leading-relaxed text-muted-foreground">{d.note}</p> : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>VAULT showroom</CardTitle>
          <Badge variant="outline">lifework</Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-1 text-[11px] leading-relaxed text-muted-foreground">
          <span>Every finished, usable project goes here in its own folder, with a README.md.</span>
          <span className="break-all font-mono text-[10px] text-foreground">{config?.vaultDir || "—"}</span>
        </CardContent>
      </Card>
    </div>
  );
}
