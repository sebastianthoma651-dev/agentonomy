import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { Colony } from "./colony.js";
import { DATA_DIR, loadConfig, saveConfig, publicConfig, isConfigured } from "./config.js";
import { shortId } from "./store.js";
import { listProjects, saveReview } from "./showroom.js";
import { testConnection } from "./llm.js";
import { ensureDir } from "./store.js";
import { cleanServerName } from "./mcp.js";

const PORT = Number(process.env.PORT) || 4317;
const HOST = "127.0.0.1";
const PUBLIC_DIR = path.resolve(import.meta.dirname, "..", "app", "dist");

const colony = new Colony();
colony.init();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
};

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 30_000_000) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error("Body is not valid JSON."));
      }
    });
    req.on("error", reject);
  });
}

/* ---------------- Idea Dropper ---------------- */

const DROP_FILE_LIMIT = 8 * 1024 * 1024;
const DROP_MAX_FILES = 8;

const PRIORITIES = ["urgent", "high", "normal", "low"];

function normalizePriority(value) {
  return PRIORITIES.includes(String(value)) ? String(value) : "normal";
}

function priorityRank(drop) {
  const i = PRIORITIES.indexOf(normalizePriority(drop?.priority));
  return i === -1 ? 2 : i;
}

function isFinishedDrop(drop) {
  return drop?.status === "done" || drop?.status === "dropped";
}

function sortDrops(a, b) {
  const fa = isFinishedDrop(a) ? 1 : 0;
  const fb = isFinishedDrop(b) ? 1 : 0;
  if (fa !== fb) return fa - fb;
  const pr = priorityRank(a) - priorityRank(b);
  if (pr !== 0) return pr;
  // Open queue: oldest first within one priority. Finished: newest first.
  return fa ? String(b.at).localeCompare(String(a.at)) : String(a.at).localeCompare(String(b.at));
}

function dropsDir(agent) {
  const dir = path.join(agent.workspaceDir, "drops");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function listDrops(agent) {
  const dir = dropsDir(agent);
  const drops = [];
  for (const name of fs.readdirSync(dir)) {
    const meta = path.join(dir, name, "meta.json");
    if (!fs.existsSync(meta)) continue;
    try {
      const drop = JSON.parse(fs.readFileSync(meta, "utf8"));
      drops.push({ ...drop, priority: normalizePriority(drop.priority) });
    } catch {
      /* skip a broken entry */
    }
  }
  return drops.sort(sortDrops).slice(0, 50);
}

function safeFileName(name) {
  const base = path.basename(String(name || "file"));
  return base.replace(/[^\w. -]/g, "_").slice(0, 80) || "file";
}

function createDrop(agent, body) {
  const text = String(body.text || "").slice(0, 20000).trim();
  const files = Array.isArray(body.files) ? body.files.slice(0, DROP_MAX_FILES) : [];
  if (!text && !files.length) throw new Error("Drop is empty. Add text, a file or a picture.");

  const id = `${Date.now().toString(36)}-${shortId()}`;
  const dir = path.join(dropsDir(agent), id);
  fs.mkdirSync(dir, { recursive: true });

  if (text) fs.writeFileSync(path.join(dir, "note.txt"), `${text}\n`);

  const saved = [];
  const used = new Set();
  for (const file of files) {
    const name = safeFileName(file?.name);
    let base = name;
    let n = 2;
    while (used.has(base)) {
      const ext = path.extname(name);
      base = `${path.basename(name, ext)}-${n}${ext}`;
      n += 1;
    }
    used.add(base);
    const data = String(file?.data || "").replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(data, "base64");
    if (!buffer.length) continue;
    if (buffer.length > DROP_FILE_LIMIT) throw new Error(`${name} is larger than 8 MB.`);
    fs.writeFileSync(path.join(dir, base), buffer);
    saved.push({ name: base, size: buffer.length });
  }

  const priority = normalizePriority(body.priority);
  const drop = { id, at: new Date().toISOString(), text, files: saved, priority };
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(drop, null, 2));

  const parts = [`Idea Dropper: new drop drops/${id}/. Priority: ${priority}.`];
  if (text) parts.push(`The note says: ${text.slice(0, 1500)}`);
  if (saved.length) parts.push(`Files: ${saved.map((f) => f.name).join(", ")}.`);
  parts.push(
    "Work the idea queue in order: the highest-priority open idea first. Read the note and the files, then make one small useful thing from this drop or explain why it is not worth it.",
  );
  agent.receive("creator", parts.join("\n"));
  if (agent.paused && !agent.state.dead) agent.start();
  return drop;
}

function setDropPriority(agent, id, priority) {
  const cleanId = String(id || "").replace(/^drops\//, "").replace(/[^\w-]/g, "");
  const metaPath = path.join(dropsDir(agent), cleanId, "meta.json");
  if (!cleanId || !fs.existsSync(metaPath)) {
    throw Object.assign(new Error("Drop not found."), { status: 404 });
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const next = normalizePriority(priority);
  const drop = { ...meta, priority: next, priorityAt: new Date().toISOString() };
  fs.writeFileSync(metaPath, JSON.stringify(drop, null, 2));

  const queue = listDrops(agent).filter((d) => !isFinishedDrop(d));
  const lines = queue
    .map((d, i) => `#${i + 1} drops/${d.id}/ (${normalizePriority(d.priority)})${d.text ? ` — ${d.text.slice(0, 110)}` : ""}`)
    .join("\n");
  agent.receive(
    "creator",
    [
      `Priority changed: drops/${cleanId}/ is now ${next}.`,
      lines ? `Work order now:\n${lines}` : "",
      "Take the highest-priority open idea first.",
    ].filter(Boolean).join("\n"),
  );
  if (agent.paused && !agent.state.dead) agent.start();
  return drop;
}

function requireAgent(id) {
  const agent = colony.get(id);
  if (!agent) throw Object.assign(new Error("Agent not found."), { status: 404 });
  return agent;
}

function applySettings(patch) {
  const cfg = saveConfig(patch);
  colony.cfg = cfg;
  ensureDir(DATA_DIR);
  ensureDir(path.join(DATA_DIR, "workspace"));
  if (cfg.vaultDir) ensureDir(cfg.vaultDir);

  if (!colony.root && isConfigured(cfg)) {
    colony.init();
    return;
  }
  if (colony.root) {
    if (patch.name && patch.name !== colony.root.name) {
      colony.root.name = patch.name;
      colony.root.state.name = patch.name;
      colony.root.emit("system", `Renamed to ${patch.name}.`);
    }
    if (typeof patch.genesis === "string" && patch.genesis !== colony.root.genesis) {
      colony.root.genesis = patch.genesis;
      colony.root.emit("system", "Genesis prompt updated.");
    }
    colony.root.persist();
    colony.root.emit("system", "Settings updated.");
    colony.bus.emit("state", colony.root.publicView());
  }
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean); // api, ...
  const route = `${req.method} ${parts.slice(1).join("/")}`;

  if (route === "GET overview") {
    return sendJson(res, 200, colony.overview());
  }

  if (route === "GET config") {
    return sendJson(res, 200, publicConfig(colony.cfg));
  }

  if (req.method === "PUT" && parts[1] === "showroom" && parts[2]) {
    const body = await readBody(req);
    const rawRating = Number(body.rating);
    if (!Number.isFinite(rawRating) || rawRating < 1 || rawRating > 10) {
      return sendJson(res, 400, { error: "Pick a rating from 1 to 10." });
    }
    const rating = Math.round(rawRating);
    const status = ["shipped", "improving", "dropped"].includes(String(body.status))
      ? String(body.status)
      : "shipped";
    const note = String(body.note || "").trim().slice(0, 800);
    const review = saveReview(String(parts[2]), { rating, note, status });
    return sendJson(res, 200, { ok: true, review });
  }

  if (route === "GET king") {
    return sendJson(res, 200, colony.king ? colony.king.publicView() : null);
  }

  if (route === "GET showroom") {
    return sendJson(res, 200, {
      vaultDir: colony.cfg.vaultDir,
      projects: listProjects(colony.cfg.vaultDir),
    });
  }

  if (route === "GET drops") {
    if (!colony.root) return sendJson(res, 200, { drops: [] });
    return sendJson(res, 200, { drops: listDrops(colony.root) });
  }

  if (route === "POST drops") {
    if (!colony.root) return sendJson(res, 409, { error: "Set up the model endpoint first." });
    const body = await readBody(req);
    const drop = createDrop(colony.root, body);
    return sendJson(res, 200, { ok: true, drop, overview: colony.overview() });
  }

  if (req.method === "PUT" && parts[1] === "drops" && parts[2]) {
    if (!colony.root) return sendJson(res, 409, { error: "Set up the model endpoint first." });
    const body = await readBody(req);
    const drop = setDropPriority(colony.root, decodeURIComponent(parts[2]), body.priority);
    return sendJson(res, 200, { ok: true, drop, drops: listDrops(colony.root) });
  }

  if (route === "PUT config" || route === "POST setup") {
    const body = await readBody(req);
    const baseUrl = String(body.baseUrl ?? colony.cfg.baseUrl ?? "").trim();
    const apiKey = String(body.apiKey ?? "").trim() || colony.cfg.apiKey || "";
    if (!baseUrl || !apiKey) {
      return sendJson(res, 400, { error: "Base URL and API key are both required." });
    }
    if (!/^https?:\/\//i.test(baseUrl)) {
      return sendJson(res, 400, { error: "Base URL must start with http:// or https://." });
    }
    const patch = {
      baseUrl,
      apiKey,
      model: String(body.model || colony.cfg.model || "gpt-4o-mini").trim(),
      name: String(body.name || colony.cfg.name || "Agentonomy").trim() || "Agentonomy",
      genesis: typeof body.genesis === "string" ? body.genesis.slice(0, 4000) : colony.cfg.genesis,
      maxChildren: clampNumber(body.maxChildren, 1, 20, colony.cfg.maxChildren),
      temperature: clampNumber(body.temperature, 0, 2, colony.cfg.temperature),
      autoStart: typeof body.autoStart === "boolean" ? body.autoStart : colony.cfg.autoStart,
      windowMinutes: clampNumber(body.windowMinutes, 0.02, 720, colony.cfg.windowMinutes),
      minRating: clampNumber(body.minRating, 1, 10, colony.cfg.minRating),
      vaultDir: String(body.vaultDir ?? colony.cfg.vaultDir ?? "").trim() || colony.cfg.vaultDir,
    };
    applySettings(patch);
    if (route === "POST setup" && colony.root && !colony.root.paused) {
      colony.root.emit("system", "Setup complete. Starting.");
    }
    if (route === "POST setup" && colony.root) colony.root.start();
    return sendJson(res, 200, { ok: true, config: publicConfig(loadConfig()), overview: colony.overview() });
  }

  if (route === "POST config/test") {
    const body = await readBody(req);
    const baseUrl = String(body.baseUrl ?? colony.cfg.baseUrl ?? "").trim();
    const apiKey = String(body.apiKey ?? "").trim() || colony.cfg.apiKey || "";
    return sendJson(res, 200, await testConnection({ baseUrl, apiKey }));
  }

  if (route === "PUT mcp") {
    const body = await readBody(req);
    const list = Array.isArray(body.servers) ? body.servers.slice(0, 20) : [];
    const servers = list.map((s) => {
      const name = cleanServerName(s?.name);
      const url = String(s?.url || "").trim();
      if (!name) throw Object.assign(new Error("Each MCP server needs a name with letters or digits."), { status: 400 });
      if (!/^https:\/\//i.test(url)) {
        throw Object.assign(new Error(`${name}: the MCP address must start with https://.`), { status: 400 });
      }
      // Keep the stored token when the form sends none, so editing a server never wipes its key.
      const previous = (colony.cfg.mcpServers || []).find((p) => p.name === name);
      const token = String(s?.token || "").trim() || previous?.token || "";
      return { name, url, token };
    });
    saveConfig({ mcpServers: servers });
    colony.cfg = loadConfig();
    const connected = await colony.connectMcp();
    return sendJson(res, 200, { ok: true, connected, servers: publicConfig(colony.cfg).mcpServers });
  }

  if (route === "GET mcp") {
    return sendJson(res, 200, {
      servers: publicConfig(colony.cfg).mcpServers,
      connected: [...colony.mcp.keys()],
    });
  }

  if (route === "GET events") {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write(`event: hello\ndata: ${JSON.stringify(colony.overview())}\n\n`);
    const onEvent = (evt) => res.write(`event: event\ndata: ${JSON.stringify(evt)}\n\n`);
    const onState = (st) => res.write(`event: state\ndata: ${JSON.stringify(st)}\n\n`);
    colony.bus.on("event", onEvent);
    colony.bus.on("state", onState);
    const ping = setInterval(() => res.write(": ping\n\n"), 20000);
    req.on("close", () => {
      clearInterval(ping);
      colony.bus.off("event", onEvent);
      colony.bus.off("state", onState);
    });
    return;
  }

  if (parts[1] === "agent" && parts[2]) {
    const agent = requireAgent(parts[2]);
    const action = parts[3] || "";

    if (req.method === "GET" && !action) return sendJson(res, 200, agent.detail());

    if (req.method === "GET" && action === "journal") {
      const limit = Math.min(1000, Number(url.searchParams.get("limit")) || 200);
      return sendJson(res, 200, { journal: agent.journal(limit) });
    }

    if (req.method === "POST" && action === "start") return sendJson(res, 200, agent.start());
    if (req.method === "POST" && action === "pause") return sendJson(res, 200, agent.pause());

    if (req.method === "POST" && action === "message") {
      const body = await readBody(req);
      const text = String(body.text || "").trim();
      if (!text) return sendJson(res, 400, { error: "Message is empty." });
      agent.receive("creator", text);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "POST" && action === "spawn") {
      const body = await readBody(req);
      const child = colony.spawnChild(agent, {
        name: String(body.name || "").trim(),
        genesis: String(body.genesis || "").trim(),
      });
      return sendJson(res, 200, { ok: true, child: child.publicView() });
    }

    if (req.method === "PUT" && action === "soul") {
      const body = await readBody(req);
      agent.setSoul(String(body.content || ""));
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "PUT" && action === "worklog") {
      const body = await readBody(req);
      agent.setWorklog(String(body.content || ""));
      return sendJson(res, 200, { ok: true });
    }
  }

  return sendJson(res, 404, { error: `No route for ${req.method} ${url.pathname}` });
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function serveStatic(req, res, url) {
  let rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  rel = decodeURIComponent(rel);
  const file = path.resolve(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      // Single-page app: unknown paths load the app shell.
      const shell = path.join(PUBLIC_DIR, "index.html");
      if (fs.existsSync(shell)) {
        res.writeHead(200, { "content-type": MIME[".html"], "cache-control": "no-cache" });
        fs.createReadStream(shell).pipe(res);
        return;
      }
      res.writeHead(404, { "content-type": "text/plain" }).end("Not found. Run: npm run build");
      return;
    }
    res.writeHead(200, {
      "content-type": MIME[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-cache",
    });
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || HOST}`);
  if (url.pathname.startsWith("/api/")) {
    try {
      await handleApi(req, res, url);
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, err.status || 400, { error: err.message || "Request failed." });
      } else {
        res.end();
      }
    }
    return;
  }
  serveStatic(req, res, url);
});

if (colony.cfg.vaultDir) ensureDir(colony.cfg.vaultDir);

server.listen(PORT, HOST, () => {
  console.log(`\n  Agentonomy is awake at http://${HOST}:${PORT}\n`);
  if (!isConfigured(colony.cfg)) {
    console.log("  No model endpoint yet. Open the URL and paste a base URL and API key.\n");
  } else {
    console.log(`  Agent: ${colony.cfg.name} | model: ${colony.cfg.model} | data: ${DATA_DIR}\n`);
  }
});

process.on("SIGINT", () => {
  colony.shutdown();
  process.exit(0);
});
process.on("SIGTERM", () => {
  colony.shutdown();
  process.exit(0);
});
