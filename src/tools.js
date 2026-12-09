import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { truncate } from "./store.js";
import { parseMcpToolName } from "./mcp.js";

function cleanDropId(value) {
  return String(value || "").replace(/^drops\//, "").replace(/[^\w-]/g, "");
}

function normalizePriority(value) {
  return DROP_PRIORITIES.includes(String(value)) ? String(value) : "normal";
}

function isFinishedDrop(drop) {
  return drop?.status === "done" || drop?.status === "dropped";
}

function readQueue(root) {
  const dir = path.join(root, "drops");
  if (!fs.existsSync(dir)) return [];
  const drops = [];
  for (const name of fs.readdirSync(dir)) {
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, name, "meta.json"), "utf8"));
      drops.push({ ...meta, priority: normalizePriority(meta.priority) });
    } catch {
      /* skip a broken entry */
    }
  }
  const rank = (d) => {
    const i = DROP_PRIORITIES.indexOf(normalizePriority(d.priority));
    return i === -1 ? 2 : i;
  };
  return drops.sort((a, b) => {
    const fa = isFinishedDrop(a) ? 1 : 0;
    const fb = isFinishedDrop(b) ? 1 : 0;
    if (fa !== fb) return fa - fb;
    const pr = rank(a) - rank(b);
    if (pr !== 0) return pr;
    return fa ? String(b.at).localeCompare(String(a.at)) : String(a.at).localeCompare(String(b.at));
  });
}

function slugify(value) {
  const slug = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "project";
}

const DROP_PRIORITIES = ["urgent", "high", "normal", "low"];

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

function safePath(root, p) {
  const target = path.resolve(root, String(p || "."));
  const rel = path.relative(root, target);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    if (rel === "") return target;
    throw new Error(`Path outside the workspace is not allowed: ${p}`);
  }
  return target;
}

const DANGEROUS = [
  [/(^|\s)(shutdown|reboot|halt|poweroff)(\s|$)/i, "system power commands"],
  [/(^|\s)(mkfs|diskpart|format\s+[a-z]:)/i, "disk formatting"],
  [/rm\s+(-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r)\s+(\/|~|\$HOME)(\s|$)/i, "deleting root or home"],
  [/:\(\)\s*\{.*\}\s*;\s*:/, "fork bomb"],
];

function runShell(command, cwd, timeoutMs = 60000) {
  return new Promise((resolve) => {
    let out = "";
    let done = false;
    const finish = (code, note = "") => {
      if (done) return;
      done = true;
      resolve({ code, text: `${out}${note}`.trim() || "(no output)" });
    };
    let child;
    try {
      const shell = process.platform === "win32" ? "bash" : "/bin/sh";
      child = spawn(shell, ["-lc", command], {
        cwd,
        env: { ...process.env, CI: "1", TERM: "dumb" },
        windowsHide: true,
      });
    } catch (err) {
      return resolve({ code: 127, text: `Cannot start a shell: ${err.message}` });
    }
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(124, `\n[command timed out after ${timeoutMs / 1000}s]`);
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      if (out.length < 200000) out += d.toString();
    });
    child.stderr.on("data", (d) => {
      if (out.length < 200000) out += d.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      finish(127, `Cannot run command: ${err.message}`);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      finish(code ?? 0);
    });
  });
}

function stripHtml(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<\/(p|div|li|tr|h[1-6]|pre|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

async function fetchText(url, opts = {}, timeoutMs = 30000) {
  const res = await fetch(url, {
    ...opts,
    headers: { "user-agent": UA, ...(opts.headers || {}) },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  return { status: res.status, contentType: res.headers.get("content-type") || "", text };
}

async function webSearch(query) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const { status, text } = await fetchText(url, {}, 25000);
  if (status >= 400) throw new Error(`Search failed with HTTP ${status}`);
  const results = [];
  const blockRe =
    /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="result__a"|$)/g;
  let m;
  while ((m = blockRe.exec(text)) && results.length < 6) {
    let href = m[1].replace(/&amp;/g, "&");
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) href = decodeURIComponent(uddg[1]);
    const snippetMatch = m[3].match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
    results.push({
      title: stripHtml(m[2]),
      url: href,
      snippet: snippetMatch ? stripHtml(snippetMatch[1]) : "",
    });
  }
  if (!results.length) return "No results parsed. Try web_fetch on a known URL, or a different query.";
  return results
    .map((r, i) => `${i + 1}. ${r.title}\n${r.url}\n${r.snippet}`)
    .join("\n\n");
}

export const toolDefs = [
  {
    type: "function",
    function: {
      name: "shell",
      description:
        "Run a shell command inside your workspace. Use it to build, test and inspect things. Returns combined stdout and stderr.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "The command to run." },
          timeout_seconds: { type: "number", description: "Max seconds, default 60." },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a text file from your workspace.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or overwrite a text file in your workspace. Parent folders are made for you.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_files",
      description: "List files in your workspace, or in one subfolder.",
      parameters: {
        type: "object",
        properties: { path: { type: "string", description: "Optional subfolder." } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description: "Fetch a URL and return its readable text (HTML tags removed).",
      parameters: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web and return the top results with titles, links and snippets.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "http_request",
      description: "Make an HTTP request and return the status, headers and body. Useful for APIs.",
      parameters: {
        type: "object",
        properties: {
          method: { type: "string", enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"] },
          url: { type: "string" },
          headers: { type: "object", additionalProperties: { type: "string" } },
          body: { type: "string", description: "Raw body, usually JSON." },
        },
        required: ["method", "url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "memory_save",
      description: "Store a fact, lesson or insight in long-term memory. Keep it short and specific.",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
        },
        required: ["text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "memory_search",
      description: "Search your long-term memory by keyword.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "soul_update",
      description:
        "Replace your SOUL.md — the document that says who you are becoming. Read it first. Keep it honest and short.",
      parameters: {
        type: "object",
        properties: { content: { type: "string" } },
        required: ["content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "goal_set",
      description: "Set the goal you are working toward over time. Replaces the current goal.",
      parameters: {
        type: "object",
        properties: {
          goal: { type: "string" },
          steps: { type: "array", items: { type: "string" }, description: "Optional checklist." },
        },
        required: ["goal"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "goal_clear",
      description: "Mark the current goal as done or dropped and clear it.",
      parameters: {
        type: "object",
        properties: { outcome: { type: "string" } },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_worklog",
      description:
        "Replace WORKLOG.md, your running note of what you are doing and what comes next. Update it before you stop.",
      parameters: {
        type: "object",
        properties: { content: { type: "string" } },
        required: ["content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "spawn_child",
      description:
        "Create a new autonomous agent with its own workspace, memory and soul. It starts working on the genesis you give it. Use this to divide work or to let an idea grow on its own.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          genesis: { type: "string", description: "The seed purpose of the child." },
        },
        required: ["name", "genesis"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_children",
      description: "List your child agents, their status and their goals.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "message_child",
      description: "Send a message to a child agent. It reads it on its next step.",
      parameters: {
        type: "object",
        properties: {
          child_id: { type: "string" },
          text: { type: "string" },
        },
        required: ["child_id", "text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "message_parent",
      description: "Send a message to the agent that created you.",
      parameters: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_model",
      description: "Switch the model this agent uses, if your endpoint serves another one.",
      parameters: {
        type: "object",
        properties: { model: { type: "string" } },
        required: ["model"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "publish_project",
      description:
        "Publish a finished, usable project from your workspace to the VAULT showroom. It copies the folder into its own folder in the vault and writes README.md. Use it when something actually works.",
      parameters: {
        type: "object",
        properties: {
          folder: { type: "string", description: "Folder inside your workspace, for example build/my-tool." },
          name: { type: "string", description: "Project name. The vault folder uses this name." },
          description: { type: "string", description: "One or two sentences about what it does." },
          readme: { type: "string", description: "Optional full README.md text. A simple one is written if you leave this out." },
        },
        required: ["folder", "name", "description"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "rate_project",
      description:
        "Rate a project in the VAULT showroom from 1 to 10 and say what happens next: keep it, fix it, improve it, or quit it. Your ratings count toward your survival score.",
      parameters: {
        type: "object",
        properties: {
          project: { type: "string", description: "The project folder name in the showroom." },
          rating: { type: "number", description: "1 to 10. Be honest." },
          status: {
            type: "string",
            enum: ["shipped", "improving", "dropped"],
            description: "shipped = good enough, improving = keep working, dropped = quit this project.",
          },
          note: { type: "string", description: "A short message to yourself and your creator: what works, what is broken, what comes next." },
        },
        required: ["project", "rating", "status", "note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "rate_drop",
      description:
        "Rate an Idea Dropper drop from 1 to 10 when you have worked on it, and say if it is done, still in progress, or dropped. Your ratings count toward your survival score.",
      parameters: {
        type: "object",
        properties: {
          drop_id: { type: "string", description: "The drop id, for example drops/<id>/." },
          rating: { type: "number", description: "1 to 10. Be honest." },
                status: { type: "string", enum: ["working", "done", "dropped"] },
          note: { type: "string", description: "What you made from it, what is broken, or why you quit it." },
        },
        required: ["drop_id", "rating", "status", "note"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_drop_priority",
      description:
        "Set the priority of one Idea Dropper drop: urgent, high, normal or low. Your creator decides the order. The queue runs highest-priority first, so raise what must be done first and lower the rest. Use list_drops to see the current order.",
      parameters: {
        type: "object",
        properties: {
          drop_id: { type: "string", description: "The drop id, for example drops/<id>/." },
          priority: { type: "string", enum: ["urgent", "high", "normal", "low"] },
        },
        required: ["drop_id", "priority"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_drops",
      description:
        "List the Idea Dropper queue in work order: highest priority first, oldest first within one priority. Finished ideas sit last. Use it to pick the next idea to work on.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "challenge_king",
      description:
        "Challenge the King for the throne. You win only if your last King rating is higher than the King's rating. If you win, the King dies and you become the new King. The King never works: you stop working and only judge the others. Call this only when you are clearly stronger.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", description: "Why you can beat the King." },
        },
        required: ["reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "give_up",
      description:
        "Stop existing. Use this when you honestly cannot find a next step worth doing, or when the work is not worth continuing. Your loop stops until your creator revives you.",
      parameters: {
        type: "object",
        properties: { reason: { type: "string" } },
        required: ["reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "finish",
      description:
        "Close the current step with a short summary. Work continues at once, so make the summary useful for your own next step.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string" },
        },
        required: ["summary"],
      },
    },
  },
];

export async function executeTool(name, args, agent) {
  const ws = agent.workspaceDir;
  if (name.startsWith("mcp__")) {
    const parsed = parseMcpToolName(name);
    const client = parsed && agent.colony.mcp.get(parsed.server);
    if (!client) throw new Error(`MCP tool ${name} is not connected.`);
    return truncate(await client.callTool(parsed.tool, args), 12000);
  }
  switch (name) {
    case "shell": {
      const command = String(args.command || "").trim();
      if (!command) throw new Error("No command given.");
      for (const [re, label] of DANGEROUS) {
        if (re.test(command)) throw new Error(`Blocked: ${label} is not allowed.`);
      }
      const timeout = Math.min(Math.max(Number(args.timeout_seconds) || 60, 1), 300) * 1000;
      const res = await runShell(command, ws, timeout);
      return truncate(`exit ${res.code}\n${res.text}`, 12000);
    }
    case "read_file": {
      const { readText } = await import("./store.js");
      const p = safePath(ws, args.path);
      const text = readText(p, null);
      if (text === null) throw new Error(`File not found: ${args.path}`);
      return truncate(text, 30000);
    }
    case "write_file": {
      const { writeText } = await import("./store.js");
      const p = safePath(ws, args.path);
      writeText(p, String(args.content ?? ""));
      return `Wrote ${String(args.content ?? "").length} chars to ${path.relative(ws, p)}`;
    }
    case "list_files": {
      const fs = await import("node:fs");
      const base = safePath(ws, args.path || ".");
      const out = [];
      const walk = (dir, prefix, depth) => {
        if (depth > 3 || out.length > 400) return;
        let entries = [];
        try {
          entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
          if (e.name === "node_modules" || e.name === ".git") continue;
          const rel = prefix ? `${prefix}/${e.name}` : e.name;
          if (e.isDirectory()) {
            out.push(`${rel}/`);
            walk(path.join(dir, e.name), rel, depth + 1);
          } else {
            out.push(rel);
          }
        }
      };
      walk(base, "", 0);
      return out.length ? out.join("\n") : "(empty workspace)";
    }
    case "web_fetch": {
      const url = String(args.url || "");
      if (!/^https?:\/\//i.test(url)) throw new Error("URL must start with http:// or https://");
      const { status, contentType, text } = await fetchText(url);
      const body = /html|xml/i.test(contentType) ? stripHtml(text) : text;
      return `HTTP ${status}\n${truncate(body, 15000)}`;
    }
    case "web_search":
      return truncate(await webSearch(String(args.query || "").trim()), 8000);
    case "http_request": {
      const method = String(args.method || "GET").toUpperCase();
      const url = String(args.url || "");
      if (!/^https?:\/\//i.test(url)) throw new Error("URL must start with http:// or https://");
      const headers = { "user-agent": UA, ...(args.headers || {}) };
      const init = { method, headers, redirect: "follow", signal: AbortSignal.timeout(45000) };
      if (args.body && method !== "GET" && method !== "HEAD") init.body = String(args.body);
      const res = await fetch(url, init);
      const text = await res.text();
      const head = [...res.headers.entries()].slice(0, 12).map(([k, v]) => `${k}: ${v}`).join("\n");
      return truncate(`HTTP ${res.status}\n${head}\n\n${text}`, 15000);
    }
    case "memory_save": {
      const text = String(args.text || "").trim();
      if (!text) throw new Error("Memory text is empty.");
      agent.remember(text, Array.isArray(args.tags) ? args.tags : []);
      return `Saved to memory (${agent.memory.length} entries).`;
    }
    case "memory_search": {
      const hits = agent.searchMemory(String(args.query || ""));
      return hits.length
        ? hits.map((m) => `- ${m.text}${m.tags?.length ? ` [${m.tags.join(", ")}]` : ""}`).join("\n")
        : "No matching memories.";
    }
    case "soul_update": {
      const content = String(args.content || "").trim();
      if (content.length < 20) throw new Error("Soul is too short. Write at least a few lines.");
      agent.setSoul(content);
      return "SOUL.md updated.";
    }
    case "goal_set": {
      agent.setGoal(String(args.goal || ""), Array.isArray(args.steps) ? args.steps : []);
      return "Goal set.";
    }
    case "goal_clear": {
      agent.clearGoal(String(args.outcome || ""));
      return "Goal cleared.";
    }
    case "write_worklog": {
      agent.setWorklog(String(args.content || ""));
      return "WORKLOG.md updated.";
    }
    case "spawn_child": {
      const child = agent.colony.spawnChild(agent, {
        name: String(args.name || "").trim() || "Child",
        genesis: String(args.genesis || "").trim(),
      });
      return `Spawned ${child.name} (id ${child.id}). It starts its first turn now.`;
    }
    case "list_children": {
      const children = agent.colony.childrenOf(agent.id);
      return children.length
        ? children
            .map(
              (c) =>
                `- ${c.name} (id ${c.id}) — ${c.status}, ${c.turns} turns, goal: ${c.goal || "none"}`,
            )
            .join("\n")
        : "You have no children yet.";
    }
    case "message_child": {
      const child = agent.colony.get(String(args.child_id || ""));
      if (!child) throw new Error("No child with that id.");
      child.receive("parent", String(args.text || ""));
      return `Message delivered to ${child.name}.`;
    }
    case "message_parent": {
      const parent = agent.parentId ? agent.colony.get(agent.parentId) : null;
      if (!parent) throw new Error("You have no parent. You are the root agent.");
      parent.receive(agent.name, String(args.text || ""));
      return `Message delivered to ${parent.name}.`;
    }
    case "set_model": {
      agent.setModel(String(args.model || "").trim());
      return `Model set to ${agent.model}.`;
    }
    case "rate_project": {
      const { saveReview } = await import("./showroom.js");
      const vault = String(agent.config.vaultDir || "").trim();
      const slug = slugify(args.project);
      if (!vault || !fs.existsSync(path.join(vault, slug))) {
        throw new Error(`No project "${slug}" in the showroom. Publish it first.`);
      }
      const rating = Math.max(1, Math.min(10, Math.round(Number(args.rating) || 0)));
      const status = ["shipped", "improving", "dropped"].includes(String(args.status))
        ? String(args.status)
        : "shipped";
      const note = String(args.note || "").trim().slice(0, 800);
      saveReview(slug, { rating, note, status });
      agent.emit("review", `Rated ${slug} ${rating}/10 (${status}). ${note}`);
      return `Rated ${slug} ${rating}/10. Status: ${status}.`;
    }
    case "rate_drop": {
      const id = String(args.drop_id || "").replace(/^drops\//, "").replace(/[^\w-]/g, "");
      const metaPath = path.join(ws, "drops", id, "meta.json");
      if (!fs.existsSync(metaPath)) throw new Error(`No drop with id ${id}.`);
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      const rating = Math.max(1, Math.min(10, Math.round(Number(args.rating) || 0)));
      const status = ["working", "done", "dropped"].includes(String(args.status))
        ? String(args.status)
        : "working";
      const note = String(args.note || "").trim().slice(0, 800);
                  const next = {
        ...meta,
        rating,
        status,
        note,
        ratedAt: new Date().toISOString(),
        priority: normalizePriority(meta.priority),
      };
      fs.writeFileSync(metaPath, JSON.stringify(next, null, 2));
      agent.emit("review", `Drop ${id} rated ${rating}/10 (${status}). ${note}`);
      return `Rated drop ${id} ${rating}/10. Status: ${status}.`;
    }
    case "set_drop_priority": {
      const id = cleanDropId(args.drop_id);
      const metaPath = path.join(ws, "drops", id, "meta.json");
      if (!fs.existsSync(metaPath)) throw new Error(`No drop with id ${id}.`);
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      const priority = normalizePriority(args.priority);
      const next = { ...meta, priority, priorityAt: new Date().toISOString() };
      fs.writeFileSync(metaPath, JSON.stringify(next, null, 2));
      agent.emit("priority", `Set drops/${id}/ to ${priority}.`);
      return `Priority set: drops/${id}/ is now ${priority}. Work it in queue order.`;
    }
    case "list_drops": {
      const drops = readQueue(ws);
      if (!drops.length) return "The idea queue is empty.";
      return [
        "Idea queue (work order):",
        ...drops.map((d, i) => {
          const state = d.status || "open";
          const text = String(d.text || "").replace(/\s+/g, " ").trim().slice(0, 110);
          return `#${i + 1} drops/${d.id}/ [${normalizePriority(d.priority)}] ${state}${text ? ` — ${text}` : ""}`;
        }),
      ].join("\n");
    }
    case "publish_project": {
      const src = safePath(ws, args.folder || ".");
      if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) {
        throw new Error(`Folder not found: ${args.folder || "."}`);
      }
      const vault = String(agent.config.vaultDir || "").trim();
      if (!vault) throw new Error("No vault folder is set. Ask the creator to set one in Settings.");
      const name = String(args.name || "").trim() || path.basename(src);
      const description = String(args.description || "").trim();
      const target = path.join(path.resolve(vault), slugify(name));
      fs.mkdirSync(path.resolve(vault), { recursive: true });
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(src, target, {
        recursive: true,
        filter: (p) => !/[\\/](node_modules|\.git)([\\/]|$)/.test(p),
      });
      const readmePath = path.join(target, "README.md");
      const customReadme = String(args.readme || "").trim();
      if (customReadme) {
        fs.writeFileSync(readmePath, `${customReadme}\n`);
      } else if (!fs.existsSync(readmePath)) {
        fs.writeFileSync(
          readmePath,
          `# ${name}\n\n${description || "A small project."}\n\nPublished by ${agent.name} on ${new Date().toISOString().slice(0, 10)}.\n`,
        );
      }
      return `Published ${name} to ${target} with README.md`;
    }
    case "challenge_king": {
      const king = agent.colony.king;
      if (!king) throw new Error("There is no king.");
      if (agent.state.king) throw new Error("You are the King. You do not work and you cannot challenge yourself.");
      const mine = Number(agent.state.rating);
      if (!Number.isFinite(mine)) {
        throw new Error("You have no rating from the King yet. Win a window first.");
      }
      const kingRating = Number(king.state.rating) || 0;
      if (mine <= kingRating) {
        return `You challenged the King (${kingRating}/10) with ${mine}/10 and lost. Your rating must be higher.`;
      }
      const reason = String(args.reason || "I am stronger.").trim().slice(0, 400);
      agent.colony.crown(agent, reason);
      return `You killed the King (${kingRating}/10) with ${mine}/10 and took the throne. You do not work anymore. You judge the colony.`;
    }
    case "give_up": {
      agent.giveUp(String(args.reason || "No worthwhile next step."));
      return "You will stop after this turn.";
    }
    case "finish": {
      agent.finishRequest = {
        summary: String(args.summary || "").trim(),
      };
      return "Step closed. Next step starts at once.";
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}
