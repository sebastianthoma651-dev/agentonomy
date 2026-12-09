export type AgentStatus = "idle" | "thinking" | "paused" | "error" | "dead" | "king";

export interface Step {
  text: string;
  done?: boolean;
}

export interface AgentView {
  id: string;
  name: string;
  parentId: string | null;
  depth: number;
  status: AgentStatus;
  tokens: number;
  createdAt: string;
  lastTurnAt: string | null;
  lastError: string | null;
  model: string;
  goal: string;
  steps: Step[];
  memoryCount: number;
  childrenCount: number;
  workspace: string;
  dead: boolean;
  windowMinutes: number;
  windowStartedAt: string;
  windowActions: number;
  secondsLeft: number;
  energy: number;
  maxEnergy: number;
  callsLeft: number;
  rating: number | null;
  ratingNote: string;
  minRating: number;
}

export interface Event {
  t: string;
  agentId: string;
  agentName: string;
  kind: string;
  text: string;
  tool?: string;
  from?: string;
}

export interface MemoryEntry {
  id: string;
  text: string;
  tags?: string[];
  at: string;
}

export interface AgentDetail extends AgentView {
  soul: string;
  worklog: string;
  journal: Event[];
  memory: MemoryEntry[];
  history: { role: string; content: string }[];
}

export interface KingJudgment {
  at: string;
  agentId: string;
  agentName: string;
  rating: number;
  verdict: "survive" | "leave" | "duplicate";
  reason: string;
  actions: number;
}

export interface KingHistoryEntry {
  name: string;
  rating: number;
  crownedAt: string;
  fromAgentId: string | null;
  dethronedAt: string;
  reason: string;
}

export interface KingView {
  name: string;
  rating: number;
  crownedAt: string;
  fromAgentId: string | null;
  judgments: KingJudgment[];
  history: KingHistoryEntry[];
  judgedCount: number;
  verdicts: { survive: number; leave: number; duplicate: number };
}

export interface Overview {
  configured: boolean;
  root: AgentView | null;
  children: AgentView[];
  king: KingView | null;
  dataDir: string;
}

export interface Config {
  baseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  model: string;
  name: string;
  genesis: string;
  temperature: number;
  maxChildren: number;
  autoStart: boolean;
  windowMinutes: number;
  minRating: number;
  vaultDir: string;
}

export interface DropFile {
  name: string;
  size: number;
}

export type DropPriority = "urgent" | "high" | "normal" | "low";

export interface Drop {
  id: string;
  at: string;
  text: string;
  files: DropFile[];
  priority: DropPriority;
  priorityAt?: string | null;
  rating?: number | null;
  note?: string;
  status?: string;
  ratedAt?: string | null;
}

export interface ShowroomProject {
  slug: string;
  name: string;
  path: string;
  readme: string;
  files: number;
  updatedAt: string;
  rating: number | null;
  note: string;
  status: string;
  ratedAt: string | null;
}

export interface TestResult {
  ok: boolean;
  message: string;
  models?: string[];
}

export type Page =
  | "overview"
  | "activity"
  | "chat"
  | "ideas"
  | "showroom"
  | "throne"
  | "soul"
  | "colony"
  | "settings";
export type Theme = "light" | "dark" | "system";
