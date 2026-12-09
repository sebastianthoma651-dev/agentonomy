/**
 * Minimal client for remote MCP servers over Streamable HTTP (JSON-RPC 2.0 over HTTPS POST).
 * Each configured server's tools are offered to the agent as `mcp__<server>__<tool>`.
 */

const PROTOCOL_VERSION = "2025-03-26";
const TIMEOUT_MS = 30000;

function headersFor(server, session) {
  const headers = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "mcp-protocol-version": PROTOCOL_VERSION,
  };
  if (server.token) headers.authorization = `Bearer ${server.token}`;
  if (session) headers["mcp-session-id"] = session;
  return headers;
}

// Servers may answer with plain JSON or a server-sent event stream. Take the JSON-RPC reply with our id.
function parseReply(raw, contentType, id) {
  if (/text\/event-stream/i.test(contentType)) {
    for (const line of raw.split("\n")) {
      if (!line.startsWith("data:")) continue;
      try {
        const msg = JSON.parse(line.slice(5).trim());
        if (msg.id === id) return msg;
      } catch {
        /* skip a non-JSON event */
      }
    }
    throw new Error("The MCP server sent no reply for this request.");
  }
  return JSON.parse(raw);
}

export class McpServer {
  constructor(server) {
    this.name = server.name;
    this.url = server.url;
    this.token = server.token || "";
    this.session = null;
    this.nextId = 1;
    this.tools = [];
  }

  async rpc(method, params, { notify = false } = {}) {
    const id = notify ? undefined : this.nextId++;
    const body = { jsonrpc: "2.0", method, params };
    if (id !== undefined) body.id = id;
    const res = await fetch(this.url, {
      method: "POST",
      headers: headersFor(this, this.session),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const session = res.headers.get("mcp-session-id");
    if (session) this.session = session;
    if (notify) {
      await res.text().catch(() => "");
      return null;
    }
    const raw = await res.text();
    if (!res.ok) throw new Error(`${this.name} returned HTTP ${res.status}: ${raw.slice(0, 200)}`);
    const msg = parseReply(raw, res.headers.get("content-type") || "", id);
    if (msg.error) throw new Error(`${this.name}: ${msg.error.message || "request failed"}`);
    return msg.result;
  }

  async connect() {
    await this.rpc("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "agentonomy", version: "1.0.0" },
    });
    await this.rpc("notifications/initialized", {}, { notify: true });
    const listed = await this.rpc("tools/list", {});
    this.tools = Array.isArray(listed?.tools) ? listed.tools : [];
    return this.tools;
  }

  async callTool(tool, args) {
    const result = await this.rpc("tools/call", { name: tool, arguments: args || {} });
    const parts = Array.isArray(result?.content) ? result.content : [];
    const text = parts
      .map((p) => (p.type === "text" ? p.text : `[${p.type} content]`))
      .join("\n")
      .trim();
    if (result?.isError) return `Error: ${text || "the MCP tool failed"}`;
    return text || "(the tool returned no text)";
  }
}

// Server names are letters, digits and hyphens only, so "__" can separate server from tool.
export function cleanServerName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

// Tool name the agent sees: one prefix per server, so two servers can share a tool name.
export function mcpToolName(serverName, tool) {
  return `mcp__${serverName}__${tool}`;
}

export function parseMcpToolName(name) {
  const m = /^mcp__([a-z0-9-]+)__(.+)$/.exec(name);
  return m ? { server: m[1], tool: m[2] } : null;
}
