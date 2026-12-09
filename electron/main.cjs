const { app, BrowserWindow, shell, Menu, nativeTheme } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn } = require("node:child_process");
const http = require("node:http");

const isDev = process.argv.includes("--dev");
const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT) || 4317;
const APP_URL = `http://127.0.0.1:${PORT}`;
const DEV_URL = "http://localhost:3000";

// A stable profile folder, so the API key, memory and history load on every launch.
// Without this Electron would use "%APPDATA%/Electron" and change with the launch method.
app.setName("Agentonomy");
if (!process.env.AGENTONOMY_PROFILE_DIR) {
  const appData = process.env.APPDATA || path.join(os.homedir(), ".config");
  app.setPath("userData", path.join(appData, "Agentonomy"));
}

// Isolated profile for automated checks; a normal launch uses the default profile.
if (process.env.AGENTONOMY_PROFILE_DIR) {
  const dir = path.resolve(process.env.AGENTONOMY_PROFILE_DIR);
  fs.mkdirSync(dir, { recursive: true });
  app.setPath("userData", dir);
}
if (process.env.AGENTONOMY_DEBUG_PORT) {
  app.commandLine.appendSwitch("remote-debugging-port", String(process.env.AGENTONOMY_DEBUG_PORT));
}

let server = null;
let win = null;

// Some Windows GPUs paint a black window with Electron's compositor.
// Software rendering is slower but always paints. Set AGENTONOMY_GPU=1 to keep the GPU.
if (process.env.AGENTONOMY_GPU !== "1") {
  app.disableHardwareAcceleration();
}

function migrateOldData(dir) {
  if (fs.existsSync(path.join(dir, "config.json"))) return;
  const appData = process.env.APPDATA || path.join(os.homedir(), ".config");
  const oldDirs = [
    path.join(appData, "Electron", "automaton-data"),
    path.join(appData, "open-automaton", "automaton-data"),
    path.join(appData, "Automaton"),
  ];
  for (const old of oldDirs) {
    if (!fs.existsSync(path.join(old, "config.json"))) continue;
    try {
      fs.cpSync(old, dir, { recursive: true });
      console.log("[app] kept agent data from", old);
      return;
    } catch (err) {
      console.error("[app] data move failed:", err.message);
    }
  }
}

function dataDir() {
  if (process.env.AGENTONOMY_DATA) return path.resolve(process.env.AGENTONOMY_DATA);
  if (process.env.AUTOMATON_DATA) return path.resolve(process.env.AUTOMATON_DATA);
  const dir = path.join(app.getPath("userData"), "agentonomy-data");
  fs.mkdirSync(dir, { recursive: true });
  migrateOldData(dir);
  return dir;
}

function startServer() {
  const entry = path.join(ROOT, "src", "server.js");
  server = spawn(process.execPath, [entry], {
    cwd: ROOT,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      AGENTONOMY_DATA: dataDir(),
      AUTOMATON_DATA: dataDir(),
      PORT: String(PORT),
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  server.stdout.on("data", (d) => console.log(`[server] ${String(d).trim()}`));
  server.stderr.on("data", (d) => console.error(`[server] ${String(d).trim()}`));
  server.on("error", (err) => console.error(`[server] cannot start: ${err.message}`));
  server.on("exit", (code) => console.log(`[server] exited ${code}`));
}

function ping() {
  return new Promise((resolve) => {
    const req = http.get(`${APP_URL}/api/overview`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(800, () => req.destroy());
  });
}

async function waitForServer(attempt = 0) {
  if (await ping()) return true;
  if (attempt > 100) return false;
  await new Promise((r) => setTimeout(r, 200));
  return waitForServer(attempt + 1);
}

async function createWindow() {
  startServer();
  const ok = await waitForServer();
  if (!ok) console.error("[app] backend did not answer on", APP_URL);

  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1040,
    minHeight: 680,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0a0a0a" : "#ffffff",
    autoHideMenuBar: true,
    title: "Agentonomy",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.once("ready-to-show", () => win.show());
  setTimeout(() => {
    if (win && !win.isDestroyed() && !win.isVisible()) win.show();
  }, 4000);

  win.webContents.on("did-fail-load", (_e, code, desc, url) => {
    console.error(`[app] load failed ${code} ${desc} ${url}`);
  });
  win.webContents.on("console-message", (_e, level, message, line, source) => {
    console.log(`[renderer:${level}] ${message} (${source}:${line})`);
  });
  win.webContents.on("render-process-gone", (_e, details) => {
    console.error("[app] renderer gone:", JSON.stringify(details));
    if (win && !win.isDestroyed()) win.reload();
  });
  win.webContents.on("unresponsive", () => console.error("[app] renderer unresponsive"));
  win.webContents.on("did-finish-load", () => {
    console.log("[app] loaded", win.webContents.getURL());
    win.webContents
      .executeJavaScript(
        `(() => {
          if (window.__uiErrorHooks) return true;
          window.__uiErrorHooks = true;
          window.addEventListener("error", (e) => {
            console.log("[ui-error] " + (e.error && e.error.stack ? e.error.stack : e.message));
          });
          window.addEventListener("unhandledrejection", (e) => {
            const r = e.reason;
            console.log("[ui-rejection] " + (r && r.stack ? r.stack : String(r)));
          });
          return true;
        })()`,
      )
      .then(() => console.log("[app] error hooks installed"))
      .catch((err) => console.error("[app] hooks failed:", err.message));
    win.webContents
      .executeJavaScript("document.querySelector('#root')?.childElementCount ?? -1")
      .then((n) => console.log("[app] root children:", n))
      .catch((err) => console.error("[app] probe failed:", err.message));
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http")) shell.openExternal(url);
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(APP_URL) && !url.startsWith(DEV_URL)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  try {
    await win.loadURL(isDev ? DEV_URL : APP_URL);
  } catch (err) {
    console.error("[app] load error:", err.message);
  }

  if (isDev) win.webContents.openDevTools({ mode: "detach" });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  console.log("[app] another instance holds the profile; exiting");
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

function stopServer() {
  if (server && !server.killed) {
    server.kill();
    server = null;
  }
}

app.on("window-all-closed", () => {
  stopServer();
  if (process.platform !== "darwin") app.quit();
});
app.on("before-quit", stopServer);
