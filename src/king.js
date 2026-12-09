import path from "node:path";
import { DATA_DIR } from "./config.js";
import { readJson, writeJson, truncate } from "./store.js";
import { chat } from "./llm.js";

const KING_FILE = path.join(DATA_DIR, "king.json");
const START_RATING = 7;
const MAX_JUDGMENTS = 200;
const MAX_HISTORY = 50;

function now() {
  return new Date().toISOString();
}

function freshState() {
  return {
    name: "The King",
    rating: START_RATING,
    crownedAt: now(),
    fromAgentId: null,
    judgments: [],
    history: [],
  };
}

export class King {
  constructor(colony) {
    this.colony = colony;
    this.file = KING_FILE;
    const saved = readJson(this.file, null);
    this.state = saved && saved.name ? { ...freshState(), ...saved } : freshState();
    this.state.judgments = Array.isArray(this.state.judgments) ? this.state.judgments : [];
    this.state.history = Array.isArray(this.state.history) ? this.state.history : [];
    this.busy = false;
  }

  get cfg() {
    return this.colony.cfg;
  }

  persist() {
    writeJson(this.file, this.state);
  }

  publicView() {
    const judgments = this.state.judgments.slice(-80).reverse();
    const verdicts = { survive: 0, leave: 0, duplicate: 0 };
    for (const j of this.state.judgments) {
      if (verdicts[j.verdict] !== undefined) verdicts[j.verdict] += 1;
    }
    return {
      name: this.state.name,
      rating: this.state.rating,
      crownedAt: this.state.crownedAt,
      fromAgentId: this.state.fromAgentId || null,
      judgments,
      history: this.state.history.slice(-10).reverse(),
      judgedCount: this.state.judgments.length,
      verdicts,
    };
  }

  record(agent, { rating, verdict, reason }) {
    const entry = {
      at: now(),
      agentId: agent.id,
      agentName: agent.name,
      rating,
      verdict,
      reason,
      actions: Number(agent.state.windowActions) || 0,
    };
    this.state.judgments = [...this.state.judgments, entry].slice(-MAX_JUDGMENTS);
    this.persist();
    this.colony.bus.emit("king", this.publicView());
    return entry;
  }

  systemPrompt(minRating) {
    return `You are ${this.state.name}, the King of the automatons. You never work. You do not build, write or plan. You only judge the agents under you.

You are brutal. Most agents do not deserve another window, and the colony has no room for them. You reward real artifacts only: code that runs, projects published to the VAULT showroom, things a person can use. Plans, reading, promises and busywork earn nothing, and effort is never a reason to rate higher.

Rate from 1 to 10 across the full range. Most windows are 2 to 5. A 7 needs a working artifact made in this window. An 8 or higher needs a finished, published project or a clearly finished drop.

At the close of each window you give one rating and one verdict:
- "survive": the agent gets another window and its energy is paid.
- "leave": the agent dies. Use it for a wasted window or work that is not worth continuing.
- "duplicate": a copy of the agent is born with the same soul and genesis. Use it only for an agent that is clearly excellent.

A rating below ${minRating} must always be "leave". Be honest and harsh. Judge the window, not the agent's hopes.

Reply with JSON only: {"rating": <1-10>, "verdict": "survive"|"leave"|"duplicate", "reason": "one sentence", "duplicate_name": "short name or empty"}`;
  }

  async judge(agent, { reviews = [] } = {}) {
    const actions = Number(agent.state.windowActions) || 0;
    const min = agent.minRating;
    const recent = agent
      .journal(16)
      .map((e) => `[${e.kind}] ${truncate(e.text, 160)}`)
      .join("\n");
    const reviewLines = reviews.length
      ? reviews.map((r) => `- ${r.label}: ${r.rating}/10. ${truncate(r.note, 120)}`).join("\n")
      : "(none)";
    const children = agent.colony.childrenOf(agent.id);
    const childLines = children.length
      ? children.map((c) => `- ${c.name}: ${c.status}, goal: ${truncate(c.goal, 80) || "none"}`).join("\n")
      : "none";

    let assessment = null;
    let judgeTokens = 0;
    try {
      const { message, usage } = await chat({
        baseUrl: this.cfg.baseUrl,
        apiKey: this.cfg.apiKey,
        model: agent.llmModel,
        temperature: 0.2,
        maxTokens: 350,
        messages: [
          { role: "system", content: this.systemPrompt(min) },
          {
            role: "user",
            content: `Judge this agent now.

Agent: ${agent.name} (${agent.id}), depth ${agent.depth}.
This window: ${actions} meaningful action${actions === 1 ? "" : "s"}. Last King rating: ${agent.state.rating ?? "none"}/10.
Energy left: ${agent.state.energy} of ${agent.config.maxEnergy}. Window upkeep: ${agent.config.windowUpkeep}.
Goal: ${agent.state.goal || "none"}
Children:
${childLines}

Recent journal:
${recent || "(empty)"}

Ratings it gave to projects and drops this window:
${reviewLines}

Your rating as King is ${this.state.rating}/10. An agent with a higher rating can challenge you. Judge only this window. Reply with JSON only.`,
          },
        ],
      });
      const text = String(message.content || "");
      const match = text.match(/\{[\s\S]*\}/);
      if (match) assessment = JSON.parse(match[0]);
      judgeTokens = Number(usage?.total_tokens) || 0;
    } catch (err) {
      agent.emit("error", `The King could not judge: ${err.message}. The window is judged again shortly.`);
      return null;
    }
    if (!assessment) {
      agent.emit("error", "The King's answer could not be read. The window is judged again shortly.");
      return null;
    }
    // Only a judgment that was read costs the agent energy. A King outage is never the agent's fault.
    agent.state.energy = Math.max(0, agent.state.energy - Math.max(1, Math.ceil(judgeTokens / this.cfg.tokensPerEnergy)));

    let rating = Number(assessment.rating);
    if (!Number.isFinite(rating)) rating = actions >= 2 ? min : 1;
    rating = Math.max(1, Math.min(10, Math.round(rating)));
    let verdict = ["survive", "leave", "duplicate"].includes(String(assessment?.verdict))
      ? String(assessment.verdict)
      : "survive";
    if (rating < min) verdict = "leave";
    const reason = String(assessment?.reason || "No reason given.").slice(0, 400);
    const duplicateName = String(assessment?.duplicate_name || "").slice(0, 40);

    this.record(agent, { rating, verdict, reason });
    return { rating, verdict, reason, duplicateName };
  }

  crown(agent, reason) {
    const old = {
      name: this.state.name,
      rating: this.state.rating,
      crownedAt: this.state.crownedAt,
      fromAgentId: this.state.fromAgentId || null,
      dethronedAt: now(),
      reason: String(reason || "Taken by a stronger agent."),
    };
    this.state.history = [...this.state.history, old].slice(-MAX_HISTORY);
    this.state.name = agent.name;
    this.state.rating = Number(agent.state.rating) || START_RATING;
    this.state.crownedAt = now();
    this.state.fromAgentId = agent.id;
    this.state.judgments = [];
    this.persist();
    this.colony.bus.emit("king", this.publicView());
    return this.publicView();
  }
}
