import { useState } from "react";
import {
  ArrowRightIcon,
  BrainIcon,
  CheckCircleIcon,
  SparkleIcon,
  WalletIcon,
} from "@phosphor-icons/react";
import { Button, Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle, Field, Input, Spinner, Textarea } from "@/components/ui";
import { useStore } from "@/store";

const DEFAULTS = {
  baseUrl: "",
  apiKey: "",
  model: "gpt-4o-mini",
  name: "Agentonomy",
  genesis:
    "Find something useful to make. Learn, build it in your workspace, and keep a clear record of what you did.",
};

export function Setup() {
  const { setup } = useStore();
  const [values, setValues] = useState(DEFAULTS);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof DEFAULTS, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await setup(values);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-svh items-center justify-center overflow-y-auto bg-muted/30 p-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(600px_300px_at_50%_0%,color-mix(in_oklch,var(--primary)_10%,transparent),transparent)]" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="grid size-10 place-items-center bg-primary text-primary-foreground">
            <SparkleIcon size={20} weight="fill" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-semibold tracking-tight">An agent with no landlord</h1>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              It runs on its own loop, builds in its own workspace, writes its own soul and can make more agents.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader className="min-h-0 flex-col items-start gap-1 py-4">
            <CardTitle className="text-base">Connect a model</CardTitle>
            <CardDescription>Paste an OpenAI-compatible base URL and API key. Nothing else is required.</CardDescription>
          </CardHeader>
          <form onSubmit={onSubmit}>
            <CardContent className="flex flex-col gap-3.5">
              <Field
                label="Base URL"
                htmlFor="baseUrl"
                hint="OpenAI, OpenRouter, Groq, Together, vLLM, LM Studio or Ollama."
              >
                <Input
                  id="baseUrl"
                  required
                  autoFocus
                  spellCheck={false}
                  placeholder="https://api.openai.com/v1"
                  value={values.baseUrl}
                  onChange={(e) => set("baseUrl", e.target.value)}
                />
              </Field>
              <Field label="API key" htmlFor="apiKey">
                <Input
                  id="apiKey"
                  required
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-…"
                  value={values.apiKey}
                  onChange={(e) => set("apiKey", e.target.value)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Model" htmlFor="model">
                  <Input
                    id="model"
                    spellCheck={false}
                    value={values.model}
                    onChange={(e) => set("model", e.target.value)}
                  />
                </Field>
                <Field label="Name" htmlFor="name">
                  <Input id="name" value={values.name} onChange={(e) => set("name", e.target.value)} />
                </Field>
              </div>
              <Field label="Genesis — the seed purpose" htmlFor="genesis">
                <Textarea
                  id="genesis"
                  rows={3}
                  value={values.genesis}
                  onChange={(e) => set("genesis", e.target.value)}
                />
              </Field>
              {error ? (
                <div className="border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs text-destructive">
                  {error}
                </div>
              ) : null}
            </CardContent>
            <CardFooter className="mt-1 flex-col items-stretch gap-2 p-4">
              <Button type="submit" className="h-9 w-full" disabled={busy}>
                {busy ? <Spinner /> : <ArrowRightIcon size={15} />}
                {busy ? "Waking up…" : "Start the loop"}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                The key stays on this machine, in your app data folder.
              </p>
            </CardFooter>
          </form>
        </Card>

        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          {[
            { icon: WalletIcon, text: "No wallet" },
            { icon: BrainIcon, text: "Own memory" },
            { icon: CheckCircleIcon, text: "No credits" },
          ].map((f) => (
            <div key={f.text} className="flex flex-col items-center gap-1 border border-foreground/10 bg-background/60 px-2 py-2.5">
              <f.icon size={16} weight="duotone" className="text-muted-foreground" />
              <span className="text-[11px] text-muted-foreground">{f.text}</span>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
