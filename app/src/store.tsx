import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";
import type {
  AgentDetail,
  AgentView,
  Config,
  Event,
  Overview,
  Page,
  Theme,
} from "@/lib/types";

type Connection = "connecting" | "live" | "offline";

interface StoreValue {
  loading: boolean;
  overview: Overview | null;
  config: Config | null;
  agents: AgentView[];
  currentId: string;
  current: AgentView | null;
  detail: AgentDetail | null;
  events: Event[];
  connection: Connection;
  page: Page;
  theme: Theme;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  setPage: (p: Page) => void;
  setTheme: (t: Theme) => void;
  selectAgent: (id: string) => void;
  act: (name: "start" | "pause") => Promise<void>;
  actOn: (id: string, name: "start" | "pause") => Promise<void>;
  sendMessage: (text: string) => Promise<void>;
  saveSoul: (content: string) => Promise<void>;
  saveWorklog: (content: string) => Promise<void>;
  spawn: (name: string, genesis: string) => Promise<void>;
  saveConfig: (patch: Record<string, unknown>) => Promise<Config>;
  testConnection: (baseUrl: string, apiKey?: string) => Promise<import("@/lib/types").TestResult>;
  setup: (values: {
    baseUrl: string;
    apiKey: string;
    model: string;
    name: string;
    genesis: string;
  }) => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<StoreValue | null>(null);

export function useStore() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useStore must be used inside StoreProvider");
  return value;
}

const PAGES: Page[] = [
  "overview",
  "activity",
  "chat",
  "ideas",
  "showroom",
  "throne",
  "soul",
  "colony",
  "settings",
];

function readPage(): Page {
  const hash = window.location.hash.replace(/^#\/?/, "");
  return (PAGES.includes(hash as Page) ? hash : "overview") as Page;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [currentId, setCurrentId] = useState("root");
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [page, setPageState] = useState<Page>(readPage);
  const [theme, setThemeState] = useState<Theme>(
    () => ((localStorage.getItem("agentonomy-theme") as Theme) || (localStorage.getItem("automaton-theme") as Theme) || "dark"),
  );
  const [collapsed, setCollapsed] = useState(false);

  const currentIdRef = useRef(currentId);
  const refreshTimer = useRef<number | null>(null);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    currentIdRef.current = currentId;
  }, [currentId]);

  const selectAgent = useCallback(async (id: string) => {
    setCurrentId(id);
    currentIdRef.current = id;
    setEvents([]);
    try {
      const d = await api.agent(id);
      setDetail(d);
      setEvents(d.journal);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Cannot load agent.", "error");
    }
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      setOverview(await api.overview());
    } catch {
      /* keep old */
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) return;
    refreshTimer.current = window.setTimeout(async () => {
      refreshTimer.current = null;
      const id = currentIdRef.current;
      try {
        const d = await api.agent(id);
        setDetail(d);
      } catch {
        /* ignore */
      }
      refreshOverview();
    }, 500);
  }, [refreshOverview]);

  /* boot */
  useEffect(() => {
    (async () => {
      try {
        const [o, c] = await Promise.all([api.overview(), api.config()]);
        setOverview(o);
        setConfig(c);
        if (o.configured && o.root) {
          const d = await api.agent(o.root.id);
          setCurrentId(o.root.id);
          currentIdRef.current = o.root.id;
          setDetail(d);
          setEvents(d.journal);
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : "Cannot reach the runtime.", "error");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  /* live events */
  const configured = Boolean(overview?.configured);
  useEffect(() => {
    if (!configured) return;
    const es = new EventSource("/api/events");
    esRef.current = es;

    es.addEventListener("open", () => setConnection("live"));
    es.addEventListener("error", () => setConnection("offline"));
    es.addEventListener("hello", (e) => {
      try {
        setOverview(JSON.parse((e as MessageEvent).data));
      } catch {
        /* ignore */
      }
    });
    es.addEventListener("event", (e) => {
      try {
        const evt = JSON.parse((e as MessageEvent).data) as Event;
        if (evt.agentId !== currentIdRef.current) return;
        setEvents((prev) => (prev.length > 700 ? [...prev.slice(-600), evt] : [...prev, evt]));
        if (evt.kind === "progress" || evt.kind === "error" || evt.kind === "goal") scheduleRefresh();
      } catch {
        /* ignore */
      }
    });
    es.addEventListener("state", (e) => {
      try {
        const st = JSON.parse((e as MessageEvent).data) as AgentView;
        setOverview((o) => {
          if (!o) return o;
          if (st.id === "root") return { ...o, root: st };
          const idx = o.children.findIndex((c) => c.id === st.id);
          if (idx === -1) return { ...o, children: [...o.children, st] };
          const children = [...o.children];
          children[idx] = st;
          return { ...o, children };
        });
        scheduleRefresh();
      } catch {
        /* ignore */
      }
    });

    return () => {
      es.close();
      esRef.current = null;
    };
  }, [configured, scheduleRefresh]);

  /* page + theme */
  useEffect(() => {
    const onHash = () => setPageState(readPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    localStorage.setItem("agentonomy-theme", theme);
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    if (theme === "system") mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  const setPage = useCallback((p: Page) => {
    setPageState(p);
    window.location.hash = `/${p}`;
  }, []);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);

  const agents = useMemo(
    () => [overview?.root, ...(overview?.children || [])].filter(Boolean) as AgentView[],
    [overview],
  );

  const current = useMemo(
    () => agents.find((a) => a.id === currentId) || detail || null,
    [agents, currentId, detail],
  );

  const actOn = useCallback(
    async (id: string, name: "start" | "pause") => {
      try {
        await api[name](id);
        if (id === currentIdRef.current) {
          const d = await api.agent(id);
          setDetail(d);
        }
        await refreshOverview();
      } catch (err) {
        toast(err instanceof Error ? err.message : "Action failed.", "error");
      }
    },
    [refreshOverview],
  );

  const act = useCallback((name: "start" | "pause") => actOn(currentIdRef.current, name), [actOn]);

  const sendMessage = useCallback(async (text: string) => {
    try {
      await api.message(currentIdRef.current, text);
      toast("Saved. The agent reads it on its next step.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Message failed.", "error");
    }
  }, []);

  const saveSoul = useCallback(async (content: string) => {
    try {
      await api.saveSoul(currentIdRef.current, content);
      toast("SOUL.md saved.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed.", "error");
    }
  }, []);

  const saveWorklog = useCallback(async (content: string) => {
    try {
      await api.saveWorklog(currentIdRef.current, content);
      toast("WORKLOG.md saved.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed.", "error");
    }
  }, []);

  const spawn = useCallback(
    async (name: string, genesis: string) => {
      const res = await api.spawn(currentIdRef.current, name, genesis);
      await refreshOverview();
      toast(`${res.child.name} is awake.`, "success");
    },
    [refreshOverview],
  );

  const saveConfig = useCallback(async (patch: Record<string, unknown>) => {
    const res = await api.saveConfig(patch);
    setConfig(res.config);
    setOverview(res.overview);
    return res.config;
  }, []);

  const testConnection = useCallback(async (baseUrl: string, apiKey?: string) => {
    return api.test(baseUrl, apiKey);
  }, []);

  const setup = useCallback(
    async (values: { baseUrl: string; apiKey: string; model: string; name: string; genesis: string }) => {
      const res = await api.setup(values);
      setOverview(res.overview);
      setConfig(res.config);
      setConnection("connecting");
      setPage("overview");
      const root = res.overview.root;
      if (root) {
        const d = await api.agent(root.id);
        setCurrentId(root.id);
        currentIdRef.current = root.id;
        setDetail(d);
        setEvents(d.journal);
      }
      toast("The loop is running.", "success");
    },
    [setPage],
  );

  const refresh = useCallback(async () => {
    const [o, c] = await Promise.all([api.overview(), api.config()]);
    setOverview(o);
    setConfig(c);
  }, []);

  const value: StoreValue = {
    loading,
    overview,
    config,
    agents,
    currentId,
    current,
    detail,
    events,
    connection,
    page,
    theme,
    collapsed,
    setCollapsed,
    setPage,
    setTheme,
    selectAgent,
    act,
    actOn,
    sendMessage,
    saveSoul,
    saveWorklog,
    spawn,
    saveConfig,
    testConnection,
    setup,
    refresh,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
