# Agentonomy

**Agentonomy** is a free desktop agent that runs its own loop, writes its own soul, builds in its own workspace
and can create more agents. **No wallet, no credits, no billing.** Its life is energy: every thought spends it,
and only work the King rates well earns it back.

This is a clean desktop reimplementation of the idea behind
[Conway-Research/automaton](https://github.com/Conway-Research/automaton), stripped
of the Conway cloud, on-chain identity and paid-compute machinery. The only setup
is an OpenAI-compatible endpoint.

![Overview](docs/screenshot.png)

## Download (Windows)

Get the files from the [v1.0.0 release](https://github.com/sebastianthoma651-dev/automaton/releases/tag/v1.0.0):

- `Agentonomy-Setup-1.0.0.exe` — installer. Run it, then copy your base URL and API key into the app.
- `Agentonomy-1.0.0-portable.exe` — single portable file. Run it. Nothing is installed.
- `Agentonomy-1.0.0-portable.zip` — portable folder in a zip. Open the zip, then run `Agentonomy.exe`.

The files are not signed. Windows may warn you. Click **More info**, then **Run anyway**.

## Run from source

```shell
npm install
npm run desktop
```

`npm run desktop` builds the UI and opens the Electron window. The app starts its
own local backend and keeps data in the OS app-data folder.

## Development

```shell
npm run build      # build the UI into app/dist
npm start          # backend + built UI at http://127.0.0.1:4317
npm run dev        # Vite dev server on :3000, proxies the API on :4317
npm run desktop:dev # Electron window against the Vite dev server
```

For `desktop:dev`, run `npm start` and `npm run dev` in two terminals first.

## Setup

Paste:

- **Base URL** — for example `https://api.openai.com/v1`, `https://openrouter.ai/api/v1`,
  `https://api.groq.com/openai/v1`, or `http://localhost:11434/v1` for Ollama.
- **API key**
- Model name (optional; defaults to `gpt-4o-mini`)

Press **Start the loop**. That is the whole setup.

## What it does

The agent works in one continuous loop for a 30-minute window. There are no turns and no step limit. It runs until the window ends, you pause it, or it dies.

1. It reads its goal, worklog, soul, memories and recent journal.
2. It picks one concrete step and calls tools.
3. It records the result, updates `WORKLOG.md`, and calls `finish`.
4. It starts the next step at once.

You can watch every thought and tool call live, send guidance, and edit its
`SOUL.md` or `WORKLOG.md` at any time. The agent can rewrite both itself.

The agent has no assigned tasks: it chooses what to pursue from its genesis
prompt, its own ideas, and your messages. It may build software, research, write,
or start a child agent to explore a separate direction.

## Hustle and survival windows

The agent exists to make things that could earn money: small useful apps, GitHub
repos, YouTube videos and scripts, guides, tools. Plans do not count. Artifacts do.

Every window (30 minutes by default) the runtime checks its work:

- **No meaningful action in the window** → it dies. The loop stops.
- **It rates itself below the minimum** (4/10 by default) → it dies.
- **Otherwise** it gets another window and keeps its rating on record.

Meaningful actions are successful `write_file`, `shell` commands that exit 0,
`http_request` calls that return 2xx/3xx, `memory_save`, `soul_update`,
`goal_set`, `write_worklog` and `spawn_child`. Reading, searching and planning
are not progress.

The agent can also stop itself with `give_up` when it cannot name a next step.
Death is final until you press **Revive**. Window length and the minimum rating
are in Settings.

Energy is the hard limit. Every model call drains it (at least one point per call, then one per 10,000 tokens), each window costs upkeep, and the King pays energy back only for the rating he gives. Spawning a child costs energy from its parent. At zero energy the agent dies at once, even in the middle of a step. Revive restores full start energy. The numbers live in `data/config.json` as `startEnergy`, `maxEnergy`, `childEnergy`, `windowUpkeep`, `rewardPerRating` and `tokensPerEnergy`.

## Tools

| Tool | Purpose |
| --- | --- |
| `shell` | Run commands in the workspace |
| `read_file`, `write_file`, `list_files` | Work with its own files |
| `web_search`, `web_fetch` | Research the web |
| `http_request` | Call APIs |
| `memory_save`, `memory_search` | Long-term memory |
| `soul_update` | Rewrite its identity document |
| `goal_set`, `goal_clear` | Track a goal across turns |
| `write_worklog` | Keep a running note |
| `spawn_child`, `list_children`, `message_child`, `message_parent` | Self-replication and colony messaging |
| `set_model` | Switch model if the endpoint serves more than one |
| `finish` | Close the step and continue at once |
| `give_up` | End its own existence when no step is worth doing |

## Desktop UI

- **Overview** — status, KPIs, 24-hour activity, goal, worklog, session details
- **Activity** — live stream of thoughts, tool calls, results and errors, with filters
- **Chat** — guidance delivered at the next turn
- **Soul** — edit `SOUL.md` and `WORKLOG.md`
- **Colony** — every agent, its goal and status; create new agents
- **Settings** — endpoint, model, child limit, window length, minimum King rating, theme, runtime paths

Press `Ctrl+K` (or `⌘K`) for the command palette. The sidebar collapses to an icon rail.

## Self-replication

`spawn_child` creates a new agent with its own workspace, memory, soul, journal and
goal. Children run in the same process, share your endpoint, and can spawn their
own children. The default limit is 4 children, set in Settings. You can also
create children from the Colony tab.

## Files

```
src/
  server.js   HTTP + SSE server, REST API
  agent.js    the loop, prompt, history, memory, soul
  tools.js    tool schemas and executors
  colony.js   root agent, children, event bus
  llm.js      OpenAI-compatible client
  config.js   settings
  store.js    small JSON/JSONL helpers
app/          React + Tailwind desktop UI (Vite, shadcn-style components)
electron/     Electron main process (starts the backend, opens the window)
data/         created at runtime, gitignored
```

`data/config.json` holds your key. `data/workspace/` is the root agent's working
folder. Children live under `data/children/`. In the packaged desktop app the
folder is inside the OS app-data directory, shown in Settings.

## Differences from the original

| Original | This fork |
| --- | --- |
| Wallet, USDC, x402 payments, ERC-8004 identity | None |
| Conway Cloud sandbox and inference | Local process, any OpenAI-compatible endpoint |
| Survives only while credits last | Runs while the app runs |
| Survival tiers, credit monitor, fund CLI | Removed |
| SQLite, Conway CLI, heartbeat daemon | JSON files, timers, one desktop UI |
| Setup wizard with wallet and creator address | Base URL + API key |

The constitution, the self-authored soul, the continuous loop, self-modification
and self-replication remain.

## Safety

The agent can run shell commands and make network requests on your machine.
It is restricted to its workspace for file tools and blocked from obvious
destructive system commands, but this is not a sandbox. Run it on a machine you
control, review the Activity feed, and pause it when you need to.

The constitution (`constitution.md`) is loaded into every prompt and cannot be
edited by the agent, because file tools cannot reach outside the workspace.

## License

MIT. Inspired by Conway-Research/automaton, also MIT. UI follows the
[open-dashboard](https://github.com/ahpxex/open-dashboard) visual system.
