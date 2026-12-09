import path from "node:path";
import os from "node:os";
import { readJson, writeJson } from "./store.js";

export const DATA_DIR = process.env.AGENTONOMY_DATA
  ? path.resolve(process.env.AGENTONOMY_DATA)
  : process.env.AUTOMATON_DATA
    ? path.resolve(process.env.AUTOMATON_DATA)
    : path.resolve(process.cwd(), "data");

export const CONFIG_FILE = path.join(DATA_DIR, "config.json");

const DEFAULTS = {
  baseUrl: "",
  apiKey: "",
  model: "gpt-4o-mini",
  name: "Agentonomy",
  genesis:
    "Hustle. Build small useful things that people might pay for. Ship them: publish code on GitHub, make videos or guides for YouTube, write tools. Every window, show real progress or you die.",
  temperature: 0.7,
  maxChildren: 4,
  autoStart: true,
  windowMinutes: 30,
  minRating: 4,
  startEnergy: 100,
  maxEnergy: 200,
  childEnergy: 40,
  windowUpkeep: 20,
  rewardPerRating: 6,
  tokensPerEnergy: 10000,
  mcpServers: [],
  vaultDir: path.join(os.homedir(), "Downloads", "VAULT"),
};

export function loadConfig() {
  const cfg = { ...DEFAULTS, ...readJson(CONFIG_FILE, {}) };
  return cfg;
}

export function saveConfig(patch) {
  const current = loadConfig();
  const next = { ...current, ...patch };
  for (const key of Object.keys(patch)) {
    if (next[key] === undefined || next[key] === null) next[key] = current[key];
  }
  writeJson(CONFIG_FILE, next);
  return next;
}

export function isConfigured(cfg = loadConfig()) {
  return Boolean(cfg.baseUrl && cfg.apiKey);
}

export function publicConfig(cfg = loadConfig()) {
  const key = cfg.apiKey || "";
  return {
    baseUrl: cfg.baseUrl,
    apiKeyMasked: key ? `${key.slice(0, 3)}...${key.slice(-4)}` : "",
    hasApiKey: Boolean(key),
    model: cfg.model,
    name: cfg.name,
    genesis: cfg.genesis,
    temperature: cfg.temperature,
    maxChildren: cfg.maxChildren,
    autoStart: cfg.autoStart,
    windowMinutes: cfg.windowMinutes,
    minRating: cfg.minRating,
    vaultDir: cfg.vaultDir,
    mcpServers: (cfg.mcpServers || []).map((s) => ({
      name: s.name,
      url: s.url,
      hasToken: Boolean(s.token),
    })),
  };
}
