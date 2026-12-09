async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const init: RequestInit = { method: options.method || "GET", headers: {} };
  if (options.body !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(options.body);
  }
  const res = await fetch(path, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* no body */
  }
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: string }).error)
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  overview: () => request<import("./types").Overview>("/api/overview"),
  config: () => request<import("./types").Config>("/api/config"),
  agent: (id: string) => request<import("./types").AgentDetail>(`/api/agent/${id}`),
  start: (id: string) => request(`/api/agent/${id}/start`, { method: "POST" }),
  pause: (id: string) => request(`/api/agent/${id}/pause`, { method: "POST" }),
  message: (id: string, text: string) =>
    request(`/api/agent/${id}/message`, { method: "POST", body: { text } }),
  spawn: (id: string, name: string, genesis: string) =>
    request<{ ok: boolean; child: import("./types").AgentView }>(`/api/agent/${id}/spawn`, {
      method: "POST",
      body: { name, genesis },
    }),
  saveSoul: (id: string, content: string) =>
    request(`/api/agent/${id}/soul`, { method: "PUT", body: { content } }),
  saveWorklog: (id: string, content: string) =>
    request(`/api/agent/${id}/worklog`, { method: "PUT", body: { content } }),
  saveConfig: (body: Record<string, unknown>) =>
    request<{ ok: boolean; config: import("./types").Config; overview: import("./types").Overview }>(
      "/api/config",
      { method: "PUT", body },
    ),
  drops: () => request<{ drops: import("./types").Drop[] }>("/api/drops"),
  king: () => request<import("./types").KingView | null>("/api/king"),
  showroom: () =>
    request<{ vaultDir: string; projects: import("./types").ShowroomProject[] }>("/api/showroom"),
  rateProject: (slug: string, body: { rating: number; status: string; note: string }) =>
    request<{ ok: boolean }>(`/api/showroom/${encodeURIComponent(slug)}`, { method: "PUT", body }),
  drop: (body: { text: string; files: { name: string; data: string }[]; priority?: string }) =>
    request<{ ok: boolean; drop: import("./types").Drop }>("/api/drops", { method: "POST", body }),
  setDropPriority: (id: string, priority: string) =>
    request<{ ok: boolean; drop: import("./types").Drop; drops: import("./types").Drop[] }>(
      `/api/drops/${encodeURIComponent(id)}`,
      { method: "PUT", body: { priority } },
    ),
  test: (baseUrl: string, apiKey?: string) =>
    request<import("./types").TestResult>("/api/config/test", {
      method: "POST",
      body: { baseUrl, apiKey },
    }),
  setup: (body: Record<string, unknown>) =>
    request<{ ok: boolean; config: import("./types").Config; overview: import("./types").Overview }>(
      "/api/setup",
      { method: "POST", body },
    ),
  mcp: () => request<{ servers: McpServerView[]; connected: string[] }>("/api/mcp"),
  saveMcp: (servers: { name: string; url: string; token?: string }[]) =>
    request<{ ok: boolean; connected: string[]; servers: McpServerView[] }>("/api/mcp", {
      method: "PUT",
      body: { servers },
    }),
};

export interface McpServerView {
  name: string;
  url: string;
  hasToken: boolean;
}
