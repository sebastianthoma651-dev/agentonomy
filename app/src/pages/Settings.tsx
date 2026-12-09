import { useEffect, useState } from "react";
import {
  CheckCircleIcon,
  CpuIcon,
  FloppyDiskIcon,
  FolderSimpleIcon,
  GearSixIcon,
  MonitorIcon,
  MoonIcon,
  PlugIcon,
  PlusIcon,
  SunIcon,
  TrashIcon,
  WalletIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Spinner,
  Switch,
  Textarea,
} from "@/components/ui";
import { PageHeader } from "@/components/PageHeader";
import { useStore } from "@/store";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { hostOf } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { TestResult, Theme } from "@/lib/types";

interface Form {
  baseUrl: string;
  apiKey: string;
  model: string;
  name: string;
  genesis: string;
  temperature: string;
  maxChildren: string;
  autoStart: boolean;
  windowMinutes: string;
  minRating: string;
  vaultDir: string;
}

const EMPTY: Form = {
  baseUrl: "",
  apiKey: "",
  model: "",
  name: "",
  genesis: "",
  temperature: "0.7",
  maxChildren: "4",
  autoStart: true,
  windowMinutes: "30",
  minRating: "4",
  vaultDir: "",
};

interface McpDraft {
  name: string;
  url: string;
  token: string;
  hasToken: boolean;
}

function McpCard() {
  const [servers, setServers] = useState<McpDraft[]>([]);
  const [connected, setConnected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .mcp()
      .then((r) => {
        setServers(r.servers.map((s) => ({ ...s, token: "" })));
        setConnected(r.connected);
      })
      .catch(() => {
        /* the runtime may still be starting */
      });
  }, []);

  const update = (i: number, patch: Partial<McpDraft>) =>
    setServers((list) => list.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  async function save() {
    setBusy(true);
    try {
      const res = await api.saveMcp(
        servers.map((s) => ({ name: s.name.trim(), url: s.url.trim(), token: s.token.trim() || undefined })),
      );
      setConnected(res.connected);
      setServers(res.servers.map((s) => ({ ...s, token: "" })));
      toast(`MCP saved. ${res.connected.length} connected.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>MCP servers</CardTitle>
        <Badge variant="secondary">{connected.length} connected</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Add remote MCP servers over https. Their tools become available to the agent as mcp__name__tool. Tokens stay on this machine.
        </p>
        {servers.map((s, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 border border-foreground/10 p-3 sm:grid-cols-[120px_1fr_160px_auto]">
            <Input placeholder="name" value={s.name} onChange={(e) => update(i, { name: e.target.value })} />
            <Input
              placeholder="https://mcp.example.com/mcp"
              spellCheck={false}
              value={s.url}
              onChange={(e) => update(i, { url: e.target.value })}
            />
            <Input
              type="password"
              autoComplete="off"
              placeholder={s.hasToken ? "saved (leave empty)" : "token (optional)"}
              value={s.token}
              onChange={(e) => update(i, { token: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => setServers((list) => list.filter((_, idx) => idx !== i))}
              aria-label="Remove server"
            >
              <TrashIcon size={14} />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setServers((list) => [...list, { name: "", url: "", token: "", hasToken: false }])}
          >
            <PlusIcon size={14} />
            Add server
          </Button>
          <Button type="button" onClick={save} disabled={busy}>
            {busy ? <Spinner /> : <FloppyDiskIcon size={14} />}
            Save MCP
          </Button>
        </div>
        {connected.length ? (
          <div className="text-[11px] text-muted-foreground">Connected: {connected.join(", ")}</div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function Settings() {
  const { config, overview, current, theme, setTheme, saveConfig, testConnection } = useStore();
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);

  useEffect(() => {
    if (!config) return;
    setForm({
      baseUrl: config.baseUrl,
      apiKey: "",
      model: config.model,
      name: config.name,
      genesis: config.genesis,
      temperature: String(config.temperature),
      maxChildren: String(config.maxChildren),
      autoStart: config.autoStart,
      windowMinutes: String(config.windowMinutes),
      minRating: String(config.minRating),
      vaultDir: config.vaultDir || "",
    });
  }, [config]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveConfig({
        baseUrl: form.baseUrl.trim(),
        apiKey: form.apiKey.trim() || undefined,
        model: form.model.trim(),
        name: form.name.trim(),
        genesis: form.genesis,
        temperature: Number(form.temperature),
        maxChildren: Number(form.maxChildren),
        autoStart: form.autoStart,
        windowMinutes: Number(form.windowMinutes),
        minRating: Number(form.minRating),
        vaultDir: form.vaultDir.trim(),
      });
      set("apiKey", "");
      toast("Settings saved.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    setTesting(true);
    setTest(null);
    try {
      setTest(await testConnection(form.baseUrl.trim(), form.apiKey.trim() || undefined));
    } catch (err) {
      setTest({ ok: false, message: err instanceof Error ? err.message : "Test failed." });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Settings"
        description="The model endpoint, the survival window, and where the files live."
        actions={
          <Badge variant="outline" className="h-6 gap-1.5 px-2">
            <PlugIcon size={12} />
            {form.baseUrl ? hostOf(form.baseUrl) : "not connected"}
          </Badge>
        }
      />

      <form onSubmit={save} className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Model endpoint</CardTitle>
              <Badge variant="secondary">OpenAI compatible</Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field label="Base URL" htmlFor="baseUrl" className="sm:col-span-2">
                <Input
                  id="baseUrl"
                  spellCheck={false}
                  placeholder="https://api.openai.com/v1"
                  value={form.baseUrl}
                  onChange={(e) => set("baseUrl", e.target.value)}
                />
              </Field>
              <Field
                label="API key"
                htmlFor="apiKey"
                hint={config?.hasApiKey ? `Saved: ${config.apiKeyMasked}. Leave empty to keep it.` : "No key saved yet."}
              >
                <Input
                  id="apiKey"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={config?.hasApiKey ? "••••••••" : "sk-…"}
                  value={form.apiKey}
                  onChange={(e) => set("apiKey", e.target.value)}
                />
              </Field>
              <Field label="Model" htmlFor="model">
                <Input id="model" spellCheck={false} value={form.model} onChange={(e) => set("model", e.target.value)} />
              </Field>
              <Field label="Agent name" htmlFor="agentName">
                <Input id="agentName" value={form.name} onChange={(e) => set("name", e.target.value)} />
              </Field>
              <Field label="Genesis" htmlFor="genesis" className="sm:col-span-2" hint="The seed purpose given to the root agent.">
                <Textarea id="genesis" rows={3} value={form.genesis} onChange={(e) => set("genesis", e.target.value)} />
              </Field>
            </CardContent>
            <CardFooter className="flex-wrap justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={runTest} disabled={testing}>
                  {testing ? <Spinner /> : <PlugIcon size={14} />}
                  Test connection
                </Button>
                {test ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 text-[11px]",
                      test.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                    )}
                  >
                    {test.ok ? <CheckCircleIcon size={14} /> : <WarningCircleIcon size={14} />}
                    {test.message}
                  </span>
                ) : null}
              </div>
              <Button type="submit" disabled={busy}>
                {busy ? <Spinner /> : <FloppyDiskIcon size={14} />}
                Save
              </Button>
            </CardFooter>
            {test?.models?.length ? (
              <div className="border-t border-foreground/10 px-4 py-2 text-[10px] leading-relaxed text-muted-foreground">
                Models: {test.models.slice(0, 12).join(", ")}
              </div>
            ) : null}
          </Card>

          <McpCard />

          <Card>
            <CardHeader>
              <CardTitle>Work and limits</CardTitle>
              <GearSixIcon size={15} className="text-muted-foreground" />
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
              <Field label="Temperature" htmlFor="temp">
                <Input
                  id="temp"
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={form.temperature}
                  onChange={(e) => set("temperature", e.target.value)}
                />
              </Field>
              <Field label="Max children" htmlFor="kids">
                <Input
                  id="kids"
                  type="number"
                  min={1}
                  max={20}
                  value={form.maxChildren}
                  onChange={(e) => set("maxChildren", e.target.value)}
                />
              </Field>
              <Field label="Survival window (min)" htmlFor="window">
                <Input
                  id="window"
                  type="number"
                  min={1}
                  max={720}
                  value={form.windowMinutes}
                  onChange={(e) => set("windowMinutes", e.target.value)}
                />
              </Field>
              <Field
                label="VAULT folder"
                htmlFor="vault"
                className="col-span-2"
                hint="Finished projects go here. Each gets its own folder and a README.md."
              >
                <Input
                  id="vault"
                  spellCheck={false}
                  value={form.vaultDir}
                  onChange={(e) => set("vaultDir", e.target.value)}
                />
              </Field>
              <Field label="Minimum King rating" htmlFor="rating">
                <Input
                  id="rating"
                  type="number"
                  min={1}
                  max={10}
                  value={form.minRating}
                  onChange={(e) => set("minRating", e.target.value)}
                />
              </Field>
              <label className="col-span-2 flex items-center gap-2.5 text-xs sm:col-span-4">
                <Switch checked={form.autoStart} onCheckedChange={(v) => set("autoStart", v)} label="Auto start" />
                Start the loop automatically when the app opens
              </label>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-1.5">
              {[
                { id: "light" as Theme, label: "Light", icon: SunIcon },
                { id: "dark" as Theme, label: "Dark", icon: MoonIcon },
                { id: "system" as Theme, label: "System", icon: MonitorIcon },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={cn(
                    "flex flex-col items-center gap-1.5 border px-2 py-3 text-[11px] transition-colors",
                    theme === t.id
                      ? "border-foreground/30 bg-muted text-foreground"
                      : "border-foreground/10 text-muted-foreground hover:bg-muted/60",
                  )}
                >
                  <t.icon size={16} />
                  {t.label}
                </button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Runtime</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-[11px]">
              {[
                { icon: FolderSimpleIcon, k: "Data folder", v: overview?.dataDir || "—" },
                { icon: FolderSimpleIcon, k: "Workspace", v: current?.workspace || "—" },
                { icon: CpuIcon, k: "Model", v: form.model || "—" },
              ].map((row) => (
                <div key={row.k} className="flex flex-col gap-1">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <row.icon size={13} />
                    {row.k}
                  </span>
                  <span className="break-all font-mono text-[10px] leading-relaxed">{row.v}</span>
                </div>
              ))}
              <div className="flex items-start gap-2 border border-foreground/10 bg-muted/40 px-2.5 py-2">
                <WalletIcon size={15} className="mt-px shrink-0 text-muted-foreground" />
                <p className="leading-relaxed text-muted-foreground">
                  No wallet. No credits. Nothing to fund. The agent lives on its energy, and the King decides how much it earns back.
                </p>
              </div>
            </CardContent>
            <CardFooter className="justify-between text-[10px] text-muted-foreground">
              <span>Agentonomy Desktop</span>
              <span className="font-mono">v0.2.0</span>
            </CardFooter>
          </Card>
        </div>
      </form>
    </div>
  );
}
