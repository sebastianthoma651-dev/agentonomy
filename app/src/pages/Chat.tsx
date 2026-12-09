import { useEffect, useMemo, useRef, useState } from "react";
import { ChatCircleDotsIcon, PaperPlaneTiltIcon } from "@phosphor-icons/react";
import { Button, Card, CardContent, CardFooter, CardHeader, CardTitle, EmptyState, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/ui";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";
import { fmtTime } from "@/lib/format";

const QUICK = [
  "Give me a short status report.",
  "Pick one small step you can finish right now.",
  "Write down what you learned in your worklog.",
  "Explain why you chose your current goal.",
];

export function Chat() {
  const { current, events, sendMessage } = useStore();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const messages = useMemo(
    () => events.filter((e) => e.kind === "message" || e.kind === "progress"),
    [events],
  );

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function submit(value?: string) {
    const message = (value ?? text).trim();
    if (!message || sending) return;
    setText("");
    setSending(true);
    try {
      await sendMessage(message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-[calc(100svh-7.5rem)] flex-col gap-4">
      <PageHeader
        title="Chat"
        description={
          <span className="inline-flex items-center gap-2">
            Your notes reach {current?.name || "the agent"} while it works.
            {current ? <StatusBadge status={current.status} /> : null}
          </span>
        }
      />

      <Card className="flex min-h-0 flex-1 flex-col">
        <CardHeader>
          <CardTitle>Conversation</CardTitle>
          <span className="text-[11px] text-muted-foreground">guidance + progress summaries</span>
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
          {messages.length === 0 ? (
            <EmptyState
              icon={ChatCircleDotsIcon}
              title="No messages yet"
              description="The agent works on its own. Write here to guide it, or use a quick prompt."
            />
          ) : (
            <div className="flex flex-col">
              {messages.map((m, i) => {
                const creator = m.kind === "message" && m.from === "creator";
                return (
                  <div key={`${m.t}-${i}`} className={cn("chat-bubble", creator ? "creator" : "agent")}>
                    <div className="mb-1 flex items-center justify-between gap-4 text-[10px] uppercase tracking-[0.09em] text-muted-foreground">
                      <span>{creator ? "You" : m.kind === "progress" ? `${m.agentName} · summary` : m.agentName}</span>
                      <span className="font-mono normal-case tracking-normal tabular-nums">{fmtTime(m.t, false)}</span>
                    </div>
                    {m.text}
                  </div>
                );
              })}
              <div ref={bottom} />
            </div>
          )}
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2 p-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <button
                key={q}
                onClick={() => submit(q)}
                className="border border-border px-2 py-1 text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {q}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Tell it what matters. Enter to send, Shift+Enter for a new line."
              className="min-h-[54px] resize-none"
            />
            <Button className="h-[54px] px-3" onClick={() => submit()} disabled={!text.trim() || sending}>
              <PaperPlaneTiltIcon size={15} />
              Send
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
