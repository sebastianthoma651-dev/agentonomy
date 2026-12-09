import path from "node:path";
import fs from "node:fs";
import { EventEmitter } from "node:events";
import { DATA_DIR, loadConfig, isConfigured } from "./config.js";
import { ensureDir, readJson, writeJson, shortId, listDirs } from "./store.js";
import { Agent } from "./agent.js";
import { King } from "./king.js";
import { McpServer, cleanServerName } from "./mcp.js";

export class Colony {
  constructor() {
    this.bus = new EventEmitter();
    this.bus.setMaxListeners(0);
    this.cfg = loadConfig();
    this.root = null;
    this.children = new Map();
    this.king = null;
    this.mcp = new Map();
  }

  // Connect every configured MCP server once. A server that fails is skipped and reported, never fatal.
  async connectMcp() {
    this.mcp = new Map();
    for (const raw of this.cfg.mcpServers || []) {
      const name = cleanServerName(raw.name);
      if (!name || !/^https:\/\//i.test(String(raw.url || ""))) continue;
      const client = new McpServer({ name, url: raw.url, token: raw.token });
      try {
        await client.connect();
        this.mcp.set(name, client);
      } catch (err) {
        this.bus.emit("mcp", { name, error: err.message });
      }
    }
    return [...this.mcp.keys()];
  }

  // Tools from connected MCP servers, in the shape the model expects.
  mcpToolDefs() {
    const defs = [];
    for (const [name, client] of this.mcp) {
      for (const t of client.tools) {
        defs.push({
          type: "function",
          function: {
            name: `mcp__${name}__${t.name}`,
            description: `[${name} MCP] ${t.description || t.name}`,
            parameters: t.inputSchema || { type: "object", properties: {} },
          },
        });
      }
    }
    return defs;
  }

  init() {
    if (!isConfigured(this.cfg)) return;
    this.king = new King(this);
    const rootDir = DATA_DIR;
    const rootState = readJson(path.join(rootDir, "state.json"), {});
    this.root = new Agent({
      id: "root",
      name: this.cfg.name || "Agentonomy",
      dir: rootDir,
      parentId: null,
      depth: 0,
      colony: this,
      genesis: this.cfg.genesis,
    });
    this.root.state.createdAt = this.root.state.createdAt || rootState.createdAt;
    this.root.emit("system", `Booted as ${this.root.name}. Model: ${this.root.llmModel}.`);
    this.root.emit("system", `${this.king.state.name} sits on the throne at ${this.king.state.rating}/10. The King never works. He judges.`);
    this.loadChildren();
    // MCP servers connect in the background; the loop starts without waiting for them.
    this.connectMcp().catch(() => {});

    if (this.cfg.autoStart) {
      this.root.start(false);
      for (const child of this.children.values()) child.start(false);
    }
  }

  loadChildren() {
    const base = path.join(DATA_DIR, "children");
    for (const dirName of listDirs(base)) {
      const dir = path.join(base, dirName);
      const meta = readJson(path.join(dir, "config.json"), null);
      if (!meta) continue;
      try {
        const agent = new Agent({
          id: meta.id || dirName,
          name: meta.name || "Child",
          dir,
          parentId: meta.parentId || "root",
          depth: Number(meta.depth) || 1,
          colony: this,
          genesis: meta.genesis || "",
        });
        this.children.set(agent.id, agent);
      } catch (err) {
        console.error(`Cannot load child ${dirName}:`, err.message);
      }
    }
  }

  get(id) {
    if (id === "root") return this.root;
    return this.children.get(id) || null;
  }

  all() {
    return [this.root, ...this.children.values()].filter(Boolean);
  }

  childrenOf(id) {
    return [...this.children.values()].filter((c) => c.parentId === id);
  }

  duplicate(agent, name) {
    const clean = String(name || "").trim() || `${agent.name} II`;
    try {
      const child = this.spawnChild(agent, { name: clean, genesis: agent.genesis });
      const soul = agent.soul();
      if (soul.trim()) child.setSoul(soul);
      agent.emit("duplicate", `The King ordered a duplicate: ${child.name} (${child.id}).`);
      return child;
    } catch (err) {
      agent.emit("error", `The King ordered a duplicate, but it failed: ${err.message}`);
      return null;
    }
  }

  crown(agent, reason) {
    if (!this.king) throw new Error("There is no king.");
    const previousId = this.king.state.fromAgentId;
    const previous = previousId ? this.get(previousId) : null;
    const oldRating = this.king.state.rating;
    this.king.crown(agent, reason);
    if (previous && previous !== agent && !previous.state.dead) {
      previous.state.king = false;
      previous.die(`Killed by ${agent.name} (${agent.state.rating}/10), who took the throne.`);
    }
    agent.emit(
      "crown",
      `${agent.name} killed the King (${oldRating}/10) with ${agent.state.rating}/10 and took the throne. ${reason || ""}`.trim(),
    );
    agent.retire(`I am the King now. I do not work. I judge.`);
    return this.king.publicView();
  }

  spawnChild(parent, { name, genesis, energy, fund = true }) {
    const cap = Math.max(1, Math.min(20, Number(this.cfg.maxChildren) || 4));
    if (this.children.size >= cap) {
      throw new Error(`Child limit reached (${cap}). Ask your creator to raise it in Settings.`);
    }
    const cleanName = String(name || "Child").replace(/[^\w -]/g, "").slice(0, 40).trim() || "Child";
    // A child is paid for from its parent's energy, so breeding is not free.
    const cost = Math.max(0, Number(energy ?? this.cfg.childEnergy) || 0);
    if (fund && parent && parent.state.energy < cost) {
      throw new Error(`Not enough energy to spawn a child: it costs ${cost}, you have ${parent.state.energy}.`);
    }
    const id = `c-${shortId()}`;
    const dir = ensureDir(path.join(DATA_DIR, "children", id));
    const depth = (parent?.depth || 0) + 1;
    writeJson(path.join(dir, "config.json"), {
      id,
      name: cleanName,
      parentId: parent?.id || "root",
      depth,
      genesis: String(genesis || "").slice(0, 4000),
      createdAt: new Date().toISOString(),
    });

    const child = new Agent({
      id,
      name: cleanName,
      dir,
      parentId: parent?.id || "root",
      depth,
      colony: this,
      genesis: String(genesis || ""),
    });
    child.state.energy = cost;
    child.persist();
    if (fund && parent) {
      parent.state.energy -= cost;
      parent.persist();
      this.bus.emit("state", parent.publicView());
    }
    child.seedSoul();
    this.children.set(id, child);
    child.emit("system", `Born from ${parent?.name || "root"}. Genesis: ${genesis || "(none)"}`);
    if (parent) parent.emit("spawn", `Created child ${cleanName} (${id}).`);
    this.bus.emit("state", child.publicView());
    child.start();
    return child;
  }

  overview() {
    return {
      configured: isConfigured(this.cfg),
      root: this.root ? this.root.publicView() : null,
      children: [...this.children.values()].map((c) => c.publicView()),
      king: this.king ? this.king.publicView() : null,
      dataDir: DATA_DIR,
    };
  }

  shutdown() {
    for (const agent of this.all()) {
      if (agent.timer) clearTimeout(agent.timer);
    }
  }
}

export function ensureRoot({ baseUrl, apiKey, model, name, genesis, idleSeconds }) {
  ensureDir(DATA_DIR);
  ensureDir(path.join(DATA_DIR, "workspace"));
  if (!fs.existsSync(path.join(DATA_DIR, "config.json"))) {
    writeJson(path.join(DATA_DIR, "config.json"), {});
  }
}
