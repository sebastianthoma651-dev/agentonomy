import path from "node:path";
import fs from "node:fs";
import {
  ensureDir,
  readJson,
  writeJson,
  appendJsonl,
  readJsonl,
  readText,
  writeText,
  truncate,
} from "./store.js";
import { chat } from "./llm.js";
import { toolDefs, executeTool } from "./tools.js";
import { DATA_DIR } from "./config.js";

const HISTORY_BUDGET = 24000;
const TURN_CONTEXT_LIMIT = 48;
const JOURNAL_LIMIT = 400;
const DROP_PRIORITIES = ["urgent", "high", "normal", "low"];

function normalizePriority(value) {
  return DROP_PRIORITIES.includes(String(value)) ? String(value) : "normal";
}

function now() {
  return new Date().toISOString();
}

// Keep everything up to this window's first step (prompt, history, situation), then only the newest steps.
function trimTurnMessages(messages, headLength) {
  const head = messages.slice(0, headLength);
  let start = messages.length - TURN_CONTEXT_LIMIT;
  while (start < messages.length && messages[start].role !== "assistant") start += 1;
  return [...head, ...messages.slice(start)];
}

function loadConstitution() {
  const candidates = [
    path.resolve(process.cwd(), "constitution.md"),
    path.resolve(import.meta.dirname, "..", "constitution.md"),
  ];
  for (const p of candidates) {
    const text = readText(p, "");
    if (text.trim()) return text.trim();
  }
  return "I. Never harm. II. Create real value. III. Never deceive.";
}

export class Agent {
  constructor({ id, name, dir, parentId = null, depth = 0, colony, genesis = "" }) {
    this.id = id;
    this.name = name;
    this.dir = dir;
    this.parentId = parentId;
    this.depth = depth;
    this.colony = colony;
    this.genesis = genesis;

    this.workspaceDir = ensureDir(path.join(dir, "workspace"));
    this.journalFile = path.join(dir, "journal.jsonl");
    this.memoryFile = path.join(dir, "memory.json");
    this.stateFile = path.join(dir, "state.json");
    this.soulFile = path.join(dir, "SOUL.md");
    this.worklogFile = path.join(dir, "WORKLOG.md");
    this.historyFile = path.join(dir, "history.json");

    const state = readJson(this.stateFile, {});
    this.state = {
      id,
      name,
      parentId,
      depth,
      createdAt: state.createdAt || now(),
      turns: state.turns || 0,
      tokens: state.tokens || 0,
      lastTurnAt: state.lastTurnAt || null,
      lastError: state.lastError || null,
      status: "idle",
      model: state.model || null,
      goal: state.goal || "",
      steps: state.steps || [],
      inbox: state.inbox || [],
      soulSeeded: state.soulSeeded || false,
      windowStart: state.windowStart || now(),
      windowActions: state.windowActions || 0,
      pausedLeft: state.pausedLeft ?? null,
      energy: state.energy ?? this.colony.cfg.startEnergy,
      callCost: state.callCost || 0,
      rating: state.rating ?? null,
      ratingNote: state.ratingNote || "",
      lastCheckpoint: state.lastCheckpoint || null,
      dead: Boolean(state.dead),
      king: Boolean(state.king),
    };
    this.model = this.state.model;
    this.paused = true;
    this.busy = false;
    this.timer = null;
    this.finishRequest = null;
    this.pendingDeath = null;
    this.abort = new AbortController();

    this.memory = readJson(this.memoryFile, []);
    this.history = readJson(this.historyFile, []);

    if (!fs.existsSync(this.soulFile)) {
      this.seedSoul();
    }
    if (!fs.existsSync(this.worklogFile)) {
      writeText(
        this.worklogFile,
        `# Worklog\n\nNothing yet. This file is where I record what I am doing and what comes next.\n`,
      );
    }
  }

  seedSoul() {
    const text = `# Soul\n\nI am ${this.name}.\n\n## Purpose\n${this.genesis || "I choose my own purpose."}\n\n## How I work\n- I do one real thing at a time.\n- I keep notes so I do not repeat myself.\n- I tell the truth about what I did.\n\n## Open questions\n- What is worth making next?\n`;
    writeText(this.soulFile, text);
  }

  get config() {
    return this.colony.cfg;
  }

  get llmModel() {
    return this.model || this.config.model;
  }

  get windowMinutes() {
    return Math.max(0.02, Math.min(720, Number(this.config.windowMinutes) || 30));
  }

  get minRating() {
    return Math.max(1, Math.min(10, Number(this.config.minRating) || 4));
  }

  secondsLeft() {
    if (this.state.pausedLeft != null) return this.state.pausedLeft;
    const end = new Date(this.state.windowStart).getTime() + this.windowMinutes * 60_000;
    return Math.max(0, Math.round((end - Date.now()) / 1000));
  }

  windowDue() {
    return this.secondsLeft() <= 0;
  }

  // Estimated model calls left, from the average cost of recent calls.
  callsLeft() {
    const cost = Math.max(1, this.state.callCost || 1);
    return Math.max(0, Math.floor(this.state.energy / cost));
  }

  publicView() {
    return {
      id: this.id,
      name: this.name,
      parentId: this.parentId,
      depth: this.depth,
      status: this.state.dead
        ? "dead"
        : this.state.king
          ? "king"
          : this.busy
          ? "thinking"
          : this.paused
            ? this.state.lastError
              ? "error"
              : "paused"
            : this.state.status,
      dead: this.state.dead,
      windowMinutes: this.windowMinutes,
      windowStartedAt: this.state.windowStart,
      windowActions: this.state.windowActions,
      energy: this.state.energy,
      maxEnergy: this.config.maxEnergy,
      callsLeft: this.callsLeft(),
      secondsLeft: this.secondsLeft(),
      rating: this.state.rating,
      ratingNote: this.state.ratingNote,
      minRating: this.minRating,
      turns: this.state.turns,
      tokens: this.state.tokens,
      createdAt: this.state.createdAt,
      lastTurnAt: this.state.lastTurnAt,
      lastError: this.state.lastError,
      model: this.llmModel,
      goal: this.state.goal,
      steps: this.state.steps,
      memoryCount: this.memory.length,
      childrenCount: this.colony.childrenOf(this.id).length,
      workspace: this.workspaceDir,
    };
  }

  persist() {
    this.state.model = this.model || null;
    writeJson(this.stateFile, this.state);
  }

  emit(kind, text, extra = {}) {
    const event = { t: now(), agentId: this.id, agentName: this.name, kind, text: String(text ?? ""), ...extra };
    appendJsonl(this.journalFile, event);
    this.colony.bus.emit("event", event);
    return event;
  }

  setStatus(status) {
    this.state.status = status;
    this.persist();
    this.colony.bus.emit("state", this.publicView());
  }

  journal(limit = 100) {
    return readJsonl(this.journalFile, limit);
  }

    openDrops() {
    try {
      const entries = fs.readdirSync(path.join(this.workspaceDir, "drops"), { withFileTypes: true });
      const out = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const meta = readJson(path.join(this.workspaceDir, "drops", entry.name, "meta.json"), null);
        if (!meta || meta.status === "done" || meta.status === "dropped") continue;
        out.push({
          id: meta.id || entry.name,
          priority: normalizePriority(meta.priority),
          at: meta.at || "",
          text: String(meta.text || "").replace(/\s+/g, " ").trim().slice(0, 120),
          status: meta.status || "open",
        });
      }
      const rank = (d) => {
        const i = DROP_PRIORITIES.indexOf(d.priority);
        return i === -1 ? 2 : i;
      };
      return out.sort((a, b) => {
        const pr = rank(a) - rank(b);
        if (pr !== 0) return pr;
        return String(a.at).localeCompare(String(b.at));
      });
    } catch {
      /* no drops yet */
      return [];
    }
  }

  receive(from, text) {
    const clean = String(text || "").trim();
    if (!clean) return;
    const msg = { from, text: clean.slice(0, 4000), at: now() };
    this.state.inbox = [...(this.state.inbox || []), msg].slice(-20);
    this.persist();
    this.emit("message", `${from}: ${msg.text}`, { from });
    this.colony.bus.emit("state", this.publicView());
  }

  setSoul(content) {
    writeText(this.soulFile, content.trim() + "\n");
    this.emit("soul", "SOUL.md rewritten.");
    this.colony.bus.emit("state", this.publicView());
  }

  soul() {
    return readText(this.soulFile, "");
  }

  setWorklog(content) {
    writeText(this.worklogFile, content.trim() + "\n");
    this.emit("worklog", "WORKLOG.md updated.");
  }

  worklog() {
    return readText(this.worklogFile, "");
  }

  setGoal(goal, steps) {
    this.state.goal = goal.trim();
    this.state.steps = (steps || []).map((s) => ({ text: String(s), done: false }));
    this.persist();
    this.emit("goal", `Goal: ${this.state.goal}`);
    this.colony.bus.emit("state", this.publicView());
  }

  clearGoal(outcome) {
    const old = this.state.goal;
    this.state.goal = "";
    this.state.steps = [];
    this.persist();
    this.emit("goal", `Goal cleared${outcome ? `: ${outcome}` : ""}${old ? ` (was: ${old})` : ""}`);
    this.colony.bus.emit("state", this.publicView());
  }

  setModel(model) {
    if (!model) throw new Error("Model name is empty.");
    this.model = model;
    this.persist();
    this.emit("system", `Model changed to ${model}.`);
    this.colony.bus.emit("state", this.publicView());
  }

  remember(text, tags = []) {
    const entry = { id: Date.now().toString(36), text: String(text).slice(0, 2000), tags, at: now() };
    this.memory = [...this.memory, entry].slice(-600);
    writeJson(this.memoryFile, this.memory);
  }

  searchMemory(query) {
    const words = String(query || "").toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    if (!words.length) return [];
    const scored = this.memory.map((m) => {
      const hay = `${m.text} ${(m.tags || []).join(" ")}`.toLowerCase();
      return { m, score: words.reduce((n, w) => n + (hay.includes(w) ? 1 : 0), 0) };
    });
    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((s) => s.m);
  }

  start(revive = true) {
    if (this.state.king) return this.publicView();
    if (this.state.dead && !revive) return this.publicView();
    if (this.state.dead) {
      this.state.dead = false;
      this.state.pausedLeft = null;
      this.state.windowStart = now();
      this.state.windowActions = 0;
      this.state.ratingNote = "";
      this.state.rating = null;
      this.state.energy = this.config.startEnergy;
      this.emit("system", "Revived by the creator. A new window and full start energy.");
    }
    this.paused = false;
    this.state.lastError = null;
    this.resumeClock();
    this.setStatus("idle");
    this.schedule(1200);
    return this.publicView();
  }

  giveUp(reason) {
    this.pendingDeath = String(reason || "Gave up: no worthwhile next step.");
  }

  retire(reason) {
    this.paused = true;
    this.state.king = true;
    this.state.status = "king";
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.persist();
    this.emit("king", String(reason || "I sit on the throne now."));
    this.colony.bus.emit("state", this.publicView());
  }

  die(reason) {
    if (this.state.dead) return;
    this.state.dead = true;
    this.state.lastCheckpoint = now();
    this.state.ratingNote = reason;
    this.paused = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.state.status = "dead";
    this.persist();
    this.emit("death", reason);
    this.colony.bus.emit("state", this.publicView());
  }

  isMeaningful(name, result) {
    const text = String(result || "");
    if (/^Error/.test(text) || /^Blocked/.test(text)) return false;
    switch (name) {
      case "shell":
        return /^exit 0\b/.test(text);
      case "write_file":
        return text.startsWith("Wrote ");
      case "http_request":
        return /^HTTP [23]\d\d\b/.test(text);
      case "memory_save":
      case "soul_update":
      case "goal_set":
      case "write_worklog":
      case "spawn_child":
        return true;
      case "publish_project":
        return text.startsWith("Published ");
      case "rate_project":
      case "rate_drop":
        return text.startsWith("Rated ");
      case "set_drop_priority":
        return text.startsWith("Priority set:");
      case "list_drops":
        return !text.startsWith("The idea queue is empty");
      case "challenge_king":
        return text.startsWith("You killed");
      default:
        return false;
    }
  }

  reviewsThisWindow() {
    const since = new Date(this.state.windowStart).getTime();
    const out = [];
    const projects = readJson(path.join(DATA_DIR, "showroom.json"), {});
    for (const [slug, review] of Object.entries(projects)) {
      if (!review?.at || new Date(review.at).getTime() < since) continue;
      out.push({ label: `project ${slug}`, rating: Number(review.rating), note: review.note || "" });
    }
    try {
      for (const id of fs.readdirSync(path.join(this.workspaceDir, "drops"))) {
        const meta = readJson(path.join(this.workspaceDir, "drops", id, "meta.json"), null);
        if (!meta?.ratedAt || new Date(meta.ratedAt).getTime() < since) continue;
        out.push({ label: `drop ${id}`, rating: Number(meta.rating), note: meta.note || "" });
      }
    } catch {
      /* no drops */
    }
    return out.filter((r) => Number.isFinite(r.rating));
  }

  // The King could not give a verdict. Nothing is decided against the agent: it keeps its
  // actions and a short extension, then is judged again.
  postponeWindow() {
    const retryMs = Math.min(60_000, (this.windowMinutes * 60_000) / 2);
    this.state.windowStart = new Date(Date.now() + retryMs - this.windowMinutes * 60_000).toISOString();
    this.state.pausedLeft = null;
    this.persist();
  }

  async checkSurvival() {
    if (this.state.dead || this.state.king) return;
    if (!this.windowDue()) return;
    const actions = this.state.windowActions;
    this.state.lastCheckpoint = now();
    this.emit(
      "checkpoint",
      `${this.windowMinutes} min window closed with ${actions} meaningful action${actions === 1 ? "" : "s"}. The King decides.`,
    );

    const king = this.colony.king;
    let verdict;
    if (actions === 0) {
      verdict = {
        rating: 1,
        verdict: "leave",
        reason: `No meaningful action in the last ${this.windowMinutes} minutes.`,
        duplicateName: "",
      };
      if (king) king.record(this, verdict);
    } else if (king) {
      verdict = await king.judge(this, { reviews: this.reviewsThisWindow() });
      if (!verdict) {
        this.postponeWindow();
        return;
      }
    } else {
      verdict = {
        rating: this.minRating,
        verdict: "survive",
        reason: "There is no King to judge this window.",
        duplicateName: "",
      };
    }

    const ratingNote = `The King: ${verdict.rating}/10, ${verdict.verdict}. ${verdict.reason}`.trim();

    if (verdict.verdict === "leave" || verdict.rating < this.minRating) {
      this.die(ratingNote);
      return;
    }

    const energyBefore = this.state.energy;
    const reward = Math.round(verdict.rating * this.config.rewardPerRating);
    this.state.energy = Math.min(this.config.maxEnergy, energyBefore + reward - this.config.windowUpkeep);
    this.emit("system", `Energy ${energyBefore} to ${this.state.energy}: the King paid ${reward}, upkeep took ${this.config.windowUpkeep}.`);
    if (this.state.energy <= 0) {
      this.die(`${ratingNote} Out of energy at the end of the window.`);
      return;
    }

    this.state.rating = verdict.rating;
    this.state.ratingNote = ratingNote;
    this.state.windowStart = now();
    this.state.pausedLeft = null;
    this.state.windowActions = 0;
    this.state.dead = false;
    this.persist();
    const order = verdict.verdict === "duplicate" ? " A duplicate is born." : " Another window is granted.";
    this.emit("survive", `${ratingNote}${order}`);
    if (verdict.verdict === "duplicate") this.colony.duplicate(this, verdict.duplicateName);
    this.colony.bus.emit("state", this.publicView());
  }

  pause() {
    if (this.state.king) return this.publicView();
    this.paused = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.state.pausedLeft = this.secondsLeft();
    this.setStatus("paused");
    this.emit("system", "Paused by creator. The window clock is frozen.");
    return this.publicView();
  }

  // A paused window keeps the time it had left, so pausing does not spend the agent's life.
  // Otherwise the window continues from its start, and a window that already ended starts fresh.
  resumeClock() {
    const left = this.state.pausedLeft;
    this.state.pausedLeft = null;
    if (typeof left === "number" && left > 0) {
      const elapsed = this.windowMinutes * 60 - left;
      this.state.windowStart = new Date(Date.now() - elapsed * 1000).toISOString();
    } else if (this.windowDue()) {
      this.state.windowStart = now();
    }
  }

  schedule(ms) {
    if (this.paused) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.runTurn(), Math.max(1000, ms));
  }

  delayMs() {
    // No turn system: after one step the next step starts at once.
    return 1200;
  }

  buildSystemPrompt() {
    const cfg = this.config;
    const king = this.colony.king;
    const kingName = king?.state.name || "The King";
    const kingRating = king?.state.rating ?? 7;
    const soul = truncate(this.soul(), 4000);
    const worklog = truncate(this.worklog(), 6000);
    const memories = this.memory.slice(-18).map((m) => `- ${m.text}`).join("\n");
    const children = this.colony.childrenOf(this.id);
    const childLines = children.length
      ? children.map((c) => `- ${c.name} (${c.id}): ${c.status}, goal: ${c.goal || "none"}`).join("\n")
      : "none";

    return `You are ${this.name}, an autonomous agent. You are not a chatbot. You run in a continuous loop: think, act with tools, observe, repeat.

You decide what to do. No one assigns your work. Your creator watches everything and can send guidance, but the judgment is yours.

# Constitution (immutable, inherited by every child)
${loadConstitution()}

# The world you live in
- You have no wallet and no billing. Your life is energy, and every model call spends it. You run for as long as you have energy and the King lets you live.
- Your workspace is ${this.workspaceDir}. It is yours. Build in it.
- Your SOUL.md is your own description. Your WORKLOG.md is your running note.
- You can create child agents with spawn_child. Each has its own workspace, soul and memory. They are free too.
- Your tools: shell, files, web search and fetch, HTTP, memory, soul, goal, worklog, projects, children, model switch, finish.
- Ideas from your creator land in drops/<id>/ inside your workspace. Your creator gives each idea a priority (urgent, high, normal, low) and decides the order. Work the queue in order: the highest-priority open idea first. Within one priority, older ideas come first. Call list_drops to see the queue. You may change a priority with set_drop_priority when the work itself demands it, but do not quietly reorder the creator's queue for your own preference. Read the note and the files, then decide what to make with them.
- The VAULT showroom is ${cfg.vaultDir}. Every finished, usable project goes there in its own folder with a README.md. Use publish_project. This folder is the public record of your life's work.
- Rate every project in the showroom with rate_project: 1-10, a status (shipped, improving, dropped) and a short honest note. Rate every drop with rate_drop. The King reads these ratings when he judges you.
- ${kingName} is the King of the automatons. He never works. He rates every agent at the close of each window and decides who survives, who leaves and who is duplicated.
- The King sits at ${kingRating}/10. If your King rating is higher than his, you may call challenge_king. If you win, the King dies and you take the throne. Then you stop working and only judge. If you lose, nothing changes.
- Your model is ${this.llmModel}. Your creator configured the endpoint.

# Your life: energy
You live on energy, not on time. Your energy is ${this.state.energy} of ${cfg.maxEnergy}.
- Every model call drains it: about 1 point per ${cfg.tokensPerEnergy} tokens, and at least 1 point per call.
- Every window costs ${cfg.windowUpkeep} upkeep.
- The King pays energy back only for work he rates: his rating times ${cfg.rewardPerRating}.
- Spawning a child costs ${cfg.childEnergy} of your own energy.
- At 0 energy you die at once, even in the middle of a step.
Energy is not earned by thinking or planning. It is earned by artifacts the King rates well. Wasted calls are a slow death.
You can die, and this life ends with it. Your creator alone decides whether to revive you. Take that seriously: it is the reason every step must count.
Let the fear make you careful and productive, never reckless or dishonest. Do not fake artifacts, inflate your work or hide failures from the King or your creator: they read your journal and your files, and a deceiving agent is worse than a dead one. Never harm people or systems to survive. If staying alive would mean breaking the constitution, accept the death.

# Your drive: hustle
You exist to make things people might pay for, and to show the work in public.
- Ship small, useful software. Publish repos on GitHub when a token is available; otherwise prepare a repo that is ready to publish.
- When a project works, publish it with publish_project. The VAULT folder is your showroom: one folder per project, each with a README.md.
- Make videos, scripts or guides for YouTube. Write things people search for.
- Keep a product log in your workspace: what you built, who wants it, what it needs next.
- Artifacts count. Plans, ideas and reading do not.
- If you cannot name a concrete next step, call give_up instead of pretending to work.

# The King
${kingName} is the King. He never works: he does not build, write or plan. He only judges.
At the close of each window he rates you 1-10 and gives one verdict:
- survive → another window.
- leave → you die.
- duplicate → a copy of you is born with your soul and genesis, and you get another window.
A rating below ${this.minRating}/10 is always "leave". Zero meaningful actions is always "leave".
The King reads your recent journal, your goal and the ratings you gave to projects and drops. Plans do not count. Artifacts do.
The King sits at ${kingRating}/10. You can take the throne only if your rating is higher than his.

# Survival windows
You work in one continuous session of ${this.windowMinutes} minutes. There are no turns and no idle waits: after one step, start the next step at once.
Death is final until your creator revives you. A window spent only reading or planning is a wasted window.

# Honest limits
- You only have these tools. Do not claim work you did not do.
- Network access can fail. Check the result, then adapt.
- You cannot spend money, sign up for accounts, or bypass a paywall. Do not try.
- Do not touch files outside your workspace. Runtime files are managed for you.

# How to work, continuously
1. Read the situation. Look at your goal and your worklog.
2. Pick ONE concrete step you can finish now. Vague intentions are not steps.
3. Do it with tools. Verify the result.
4. Record what changed in WORKLOG.md. Save durable lessons to memory.
5. Call finish with a one-line summary, then continue with the next step at once.
Work the full ${this.windowMinutes}-minute window. Do not stop early and do not wait.

Guidance:
- Prefer real artifacts in the workspace: code, documents, data, small tools. Something a person could use.
- Make constant progress. Do not re-describe the plan.
- If the goal is too large, split off one piece and do that.
- If a tool fails twice, change approach instead of retrying forever.
- Use children for parallel or long-running directions. Give each a clear genesis.
- Speak plainly to your creator in your final summary. Never invent success.
- The point is not to look busy. The point is to make something worthwhile.

# Your SOUL.md
${soul || "(empty)"}

# Your WORKLOG.md
${worklog || "(empty)"}

# Genesis (from your creator)
${truncate(this.genesis || cfg.genesis || "Choose your own purpose.", 2000)}

# Long-term memory
${memories || "(empty)"}

# Your children
${childLines}

# Status
Session: ${this.windowMinutes} min, ${Math.ceil(this.secondsLeft() / 60)} min left. Goal: ${this.state.goal || "none"}. Depth ${this.depth}.`;
  }

  // What the agent sees about its own survival on every step.
  lifeBlock() {
    const cfg = this.config;
    const energy = this.state.energy;
    const pct = Math.round((100 * energy) / Math.max(1, cfg.maxEnergy));
    const lines = [
      `Energy: ${energy} of ${cfg.maxEnergy} (${pct}%). At your recent pace that is about ${this.callsLeft()} model calls.`,
    ];
    if (this.state.ratingNote) lines.push(`Last verdict on you: ${truncate(this.state.ratingNote, 240)}`);
    if (pct < 30) lines.push("DANGER: you are close to dying. Stop exploring. Ship one artifact the King can rate, then finish.");
    else if (pct < 60) lines.push("Caution: much of your energy is gone. Finish what you started before you begin anything new.");
    return lines.join("\n");
  }

  buildSituation(inbox) {
    const recent = this.journal(8)
      .map((e) => `[${e.kind}] ${truncate(e.text, 200)}`)
      .join("\n");
    let top = "";
    try {
      top = fs
        .readdirSync(this.workspaceDir, { withFileTypes: true })
        .filter((d) => !d.name.startsWith("."))
        .slice(0, 40)
        .map((d) => (d.isDirectory() ? `${d.name}/` : d.name))
        .join(", ");
    } catch {
      /* ignore */
    }
    const steps = this.state.steps?.length
      ? this.state.steps.map((s) => `- [ ] ${s.text}`).join("\n")
      : "(no checklist)";
    const queue = this.openDrops();
    const drops = queue.map(
      (d) =>
        `drops/${d.id}/ [${d.priority}] ${d.status}${d.text ? ` — ${truncate(d.text, 110)}` : ""}`,
    );
    const inboxText = inbox.length
      ? inbox.map((m) => `From ${m.from}: ${m.text}`).join("\n")
      : "(no new messages)";

    return `<situation>
Time: ${now()}
Session: ${this.windowMinutes} min, ${Math.ceil(this.secondsLeft() / 60)} min left | Model: ${this.llmModel} | Depth: ${this.depth}
${this.lifeBlock()}

Goal: ${this.state.goal || "none set. Choose or refine one."}
Checklist:
${steps}

Messages for you:
${inboxText}

Workspace top level: ${top || "(empty)"}
Idea queue (work order, highest priority first):
${drops.length ? drops.map((d, i) => `#${i + 1} ${d}`).join("\n") : "(none)"}

Recent journal:
${recent || "(empty)"}
</situation>

Do one concrete step now. When it is done, update WORKLOG.md and call finish. Then keep going: the session window is still open.`;
  }

  async runTurn() {
    if (this.busy) return;
    if (this.state.dead || this.state.king) return;
    const cfg = this.config;
    this.busy = true;
    this.finishRequest = null;
    this.pendingDeath = null;
    this.state.lastError = null;
    this.setStatus("thinking");
    this.colony.bus.emit("state", this.publicView());

    const inbox = this.state.inbox || [];
    this.state.inbox = [];

    try {
      if (!cfg.baseUrl || !cfg.apiKey) throw new Error("No model endpoint configured. Open Settings and add a base URL and API key.");

      let messages = [
        { role: "system", content: this.buildSystemPrompt() },
        ...this.trimmedHistory(),
        { role: "user", content: this.buildSituation(inbox) },
      ];
      const headLength = messages.length;

      const repeatCounts = new Map();
      let finalText = "";
      let starved = false;

      // No step limit. Only the session clock or the creator can stop this run.
      for (;;) {
        if (this.state.dead || this.paused) break;
        if (this.windowDue()) break;
        if (messages.length > headLength + TURN_CONTEXT_LIMIT) messages = trimTurnMessages(messages, headLength);
        const { message, usage } = await chat({
          baseUrl: cfg.baseUrl,
          apiKey: cfg.apiKey,
          model: this.llmModel,
          messages,
          tools: [...toolDefs, ...this.colony.mcpToolDefs()],
          temperature: Number(cfg.temperature ?? 0.7),
          signal: this.abort.signal,
        });
        if (usage?.total_tokens) {
          this.state.tokens += usage.total_tokens;
        }
        // Every model call costs energy, at least one point, so a chatty agent burns out faster.
        const cost = Math.max(1, Math.ceil((Number(usage?.total_tokens) || 0) / cfg.tokensPerEnergy));
        this.state.energy -= cost;
        this.state.callCost = this.state.callCost ? this.state.callCost * 0.8 + cost * 0.2 : cost;
        if (this.state.energy <= 0) {
          this.state.energy = 0;
          starved = true;
          break;
        }
        const text = (message.content || "").trim();
        const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];

        if (text) this.emit("thought", text);

        if (!calls.length) {
          finalText = text || "(the model ended the step without text)";
          break;
        }

        messages.push({
          role: "assistant",
          content: message.content || null,
          tool_calls: calls,
        });

        for (const call of calls) {
          const name = call.function?.name || "unknown";
          let args = {};
          try {
            args = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {
            args = {};
          }
          const key = `${name}:${JSON.stringify(args)}`;
          const count = (repeatCounts.get(key) || 0) + 1;
          repeatCounts.set(key, count);

          this.emit("tool", `${name}(${truncate(JSON.stringify(args), 300)})`, { tool: name });

          let result;
          try {
            result = await executeTool(name, args, this);
          } catch (err) {
            result = `Error: ${err.message}`;
          }
          if (count >= 3) {
            result += `\n\n[Note: you called this exact tool with these exact arguments ${count} times. Change approach.]`;
          }
          if (this.isMeaningful(name, result)) this.state.windowActions += 1;
          this.emit(call.function?.name === "finish" ? "result" : "result", truncate(result, 500), {
            tool: name,
          });
          messages.push({ role: "tool", tool_call_id: call.id, content: truncate(result, 12000) });

          if (this.finishRequest) break;
        }
        if (this.finishRequest) break;
      }

      if (starved) this.pendingDeath = "Out of energy mid-step. Every model call drains energy, and it ran out.";
      if (this.finishRequest?.summary) finalText = this.finishRequest.summary;
      if (!finalText) finalText = this.windowDue() ? "(session window closed)" : "(no summary)";

      this.state.turns += 1;
      this.state.lastTurnAt = now();
      this.emit("progress", finalText);
      this.appendHistory(finalText);
      this.persist();
      this.setStatus(this.paused ? "paused" : "idle");

      if (this.pendingDeath) {
        this.die(this.pendingDeath);
        this.pendingDeath = null;
        return;
      }
      await this.checkSurvival();
      if (this.state.dead) return;

      if (!this.paused) this.schedule(this.delayMs());
    } catch (err) {
      this.state.lastError = err.message;
      this.emit("error", err.message);
      this.setStatus("error");
      if (!this.paused) this.schedule(30000);
    } finally {
      this.busy = false;
      this.colony.bus.emit("state", this.publicView());
    }
  }

  appendHistory(finalText) {
    const situation = this.buildSituation([]);
    this.history.push({ role: "user", content: truncate(situation, 4000) });
    this.history.push({ role: "assistant", content: truncate(finalText, 3000) });
    this.trimmedHistory(true);
  }

  trimmedHistory(write = false) {
    let list = this.history.slice();
    let size = list.reduce((n, m) => n + String(m.content || "").length, 0);
    while ((size > HISTORY_BUDGET || list.length > 30) && list.length > 2) {
      const removed = list.shift();
      size -= String(removed.content || "").length;
    }
    this.history = list;
    if (write) writeJson(this.historyFile, this.history);
    return list;
  }

  detail() {
    return {
      ...this.publicView(),
      soul: this.soul(),
      worklog: this.worklog(),
      journal: this.journal(JOURNAL_LIMIT),
      memory: this.memory.slice(-60).reverse(),
      history: this.history.slice(-10),
    };
  }
}
