import { useEffect, useState } from "react";
import { FloppyDiskIcon, SparkleIcon } from "@phosphor-icons/react";
import { Badge, Button, Card, CardHeader, CardTitle, Spinner, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { useStore } from "@/store";
import { rel } from "@/lib/format";

export function Soul() {
  const { current, detail, saveSoul, saveWorklog } = useStore();
  const [soul, setSoul] = useState(detail?.soul ?? "");
  const [worklog, setWorklog] = useState(detail?.worklog ?? "");
  const [dirtySoul, setDirtySoul] = useState(false);
  const [dirtyLog, setDirtyLog] = useState(false);
  const [saving, setSaving] = useState<"soul" | "log" | null>(null);

  useEffect(() => {
    setSoul(detail?.soul ?? "");
    setDirtySoul(false);
  }, [detail?.id, detail?.soul]);

  useEffect(() => {
    setWorklog(detail?.worklog ?? "");
    setDirtyLog(false);
  }, [detail?.id, detail?.worklog]);

  async function commit(which: "soul" | "log") {
    setSaving(which);
    try {
      if (which === "soul") {
        await saveSoul(soul);
        setDirtySoul(false);
      } else {
        await saveWorklog(worklog);
        setDirtyLog(false);
      }
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Soul"
        description={`${current?.name || "The agent"} writes these files itself. You can edit them too — it reads them all the time.`}
        actions={
          <Badge variant="secondary" className="h-6 px-2">
            <SparkleIcon size={12} />
            updated {rel(detail?.lastTurnAt)}
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="flex min-h-[520px] flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>SOUL.md</CardTitle>
              {dirtySoul ? <span className="text-[10px] uppercase tracking-wide text-amber-600 dark:text-amber-400">unsaved</span> : null}
            </div>
            <Button size="sm" onClick={() => commit("soul")} disabled={!dirtySoul || saving !== null}>
              {saving === "soul" ? <Spinner /> : <FloppyDiskIcon size={14} />}
              Save
            </Button>
          </CardHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Who the agent says it is. Values, purpose, open questions. It can rewrite this at any time.
            </p>
            <Textarea
              value={soul}
              onChange={(e) => {
                setSoul(e.target.value);
                setDirtySoul(true);
              }}
              spellCheck={false}
              className="min-h-0 flex-1 resize-none font-mono text-[12px] leading-[1.75]"
            />
          </div>
        </Card>

        <Card className="flex min-h-[520px] flex-col">
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>WORKLOG.md</CardTitle>
              {dirtyLog ? <span className="text-[10px] uppercase tracking-wide text-amber-600 dark:text-amber-400">unsaved</span> : null}
            </div>
            <Button size="sm" onClick={() => commit("log")} disabled={!dirtyLog || saving !== null}>
              {saving === "log" ? <Spinner /> : <FloppyDiskIcon size={14} />}
              Save
            </Button>
          </CardHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              What the agent is doing and what comes next. It writes this as it works.
            </p>
            <Textarea
              value={worklog}
              onChange={(e) => {
                setWorklog(e.target.value);
                setDirtyLog(true);
              }}
              spellCheck={false}
              className="min-h-0 flex-1 resize-none font-mono text-[12px] leading-[1.75]"
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
