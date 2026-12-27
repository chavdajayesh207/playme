const { app, BrowserWindow, Menu, shell, dialog } = require("electron");
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");

app.setName("PlayMe");

if (process.platform === "linux") {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
}

let mainWindow = null;
let serverProcess = null;
let serverPort = 3001;
let isQuitting = false;

const SPLASH_HTML = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 20px;
      background: radial-gradient(circle at 50% 42%, #1f1b4d 0%, #0d0c1d 55%, #07060f 100%);
      color: #e2e4ff;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      user-select: none;
    }
    .bars { display: flex; align-items: center; gap: 10px; height: 64px; }
    .bar {
      width: 10px;
      border-radius: 999px;
      background: linear-gradient(180deg, #c7c9ff 0%, #5b4fd6 100%);
      animation: pulse 1.1s ease-in-out infinite;
    }
    .bar:nth-child(1) { height: 24px; animation-delay: 0s; }
    .bar:nth-child(2) { height: 46px; animation-delay: 0.15s; }
    .bar:nth-child(3) { height: 64px; animation-delay: 0.3s; }
    .bar:nth-child(4) { height: 48px; animation-delay: 0.45s; }
    .bar:nth-child(5) { height: 28px; animation-delay: 0.6s; }
    .dot {
      width: 11px; height: 11px; border-radius: 50%;
      background: #d3d5ff;
      animation: blink 1.3s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { transform: scaleY(0.65); opacity: 0.78; }
      50% { transform: scaleY(1); opacity: 1; }
    }
    @keyframes blink {
      0%, 100% { transform: scale(0.8); opacity: 0.45; }
      50% { transform: scale(1.15); opacity: 1; }
    }
    h1 { font-size: 26px; font-weight: 700; letter-spacing: 0.02em; }
    p { font-size: 13px; color: #9ca3d4; }
  </style>
</head>
<body>
  <div class="bars">
    <div class="bar"></div><div class="bar"></div><div class="bar"></div>
    <div class="bar"></div><div class="bar"></div><div class="dot"></div>
  </div>
  <h1>PlayMe</h1>
  <p>Starting your audio engine...</p>
</body>
</html>`;

function resolveIconPath() {
  const candidates = [
    path.join(process.resourcesPath || "", "icon.png"),
    path.join(__dirname, "..", "build", "icons", "512x512.png"),
    path.join(__dirname, "..", "build", "icon.png"),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, "127.0.0.1");
  });
}

function getFreePort(preferredPort = 3001) {
  return new Promise(async (resolve, reject) => {
    if (await isPortAvailable(preferredPort)) {
      return resolve(preferredPort);
    }
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : preferredPort;
      server.close(() => resolve(port));
    });
  });
}

function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (isQuitting) return reject(new Error("Application quitting"));
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - start >= timeoutMs) {
          reject(new Error(`Timed out waiting for PlayMe server at ${url}`));
        } else {
          setTimeout(attempt, 250);
        }
      });
      req.setTimeout(2000, () => req.destroy());
    };
    attempt();
  });
}

function startBackendServer(port) {
  const userDataDir = app.getPath("userData");
  const dataDir = path.join(userDataDir, "server_data");
  const envPath = path.join(userDataDir, ".env");

  fs.mkdirSync(dataDir, { recursive: true });

  const packagedServerScript = path.join(__dirname, "server.cjs");
  const devServerScript = path.join(__dirname, "..", "dist", "server.cjs");
  const serverScript = fs.existsSync(packagedServerScript) ? packagedServerScript : devServerScript;
  const packagedDistDir = path.join(process.resourcesPath || "", "app-dist");
  const distDir =
    app.isPackaged && fs.existsSync(packagedDistDir)
      ? packagedDistDir
      : path.join(__dirname, "..", "dist");

  const packagedYtDlp = path.join(process.resourcesPath || "", "bin", "yt-dlp");
  const devYtDlp = path.join(__dirname, "..", "node_modules", "youtube-dl-exec", "bin", "yt-dlp");
  const ytDlpPath = fs.existsSync(packagedYtDlp) ? packagedYtDlp : devYtDlp;

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    PORT: String(port),
    PLAYME_HOST: "127.0.0.1",
    PLAYME_DATA_DIR: dataDir,
    PLAYME_DIST_DIR: distDir,
    PLAYME_YTDLP_PATH: ytDlpPath,
  };

  if (fs.existsSync(envPath)) {
    env.PLAYME_ENV_PATH = envPath;
  }

  const logFile = path.join(userDataDir, "server.log");
  const logStream = fs.createWriteStream(logFile, { flags: "a" });
  logStream.write(`\n--- PlayMe starting on port ${port} (${new Date().toISOString()}) ---\n`);

  const child = spawn(process.execPath, [serverScript], {
    cwd: userDataDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  child.stdout.on("data", (chunk) => logStream.write(chunk));
  child.stderr.on("data", (chunk) => logStream.write(chunk));
  child.on("exit", (code, signal) => {
    logStream.write(`--- Server exited (code=${code}, signal=${signal}) ---\n`);
    logStream.end();
    if (!isQuitting && serverProcess === child) {
      serverProcess = null;
    }
  });

  return child;
}

function stopBackendServer() {
  if (!serverProcess) return;
  const proc = serverProcess;
  serverProcess = null;
  try {
    proc.kill("SIGTERM");
    setTimeout(() => {
      if (proc.exitCode === null) {
        try {
          proc.kill("SIGKILL");
        } catch {}
      }
    }, 2500).unref();
  } catch {}
}

function buildAppMenu(serverUrl) {
  const template = [
    {
      label: "PlayMe",
      submenu: [
        {
          label: "Reload",
          accelerator: "CmdOrCtrl+R",
          click: () => mainWindow && mainWindow.reload(),
        },
        {
          label: "Home",
          click: () => mainWindow && mainWindow.loadURL(serverUrl),
        },
        { type: "separator" },
        {
          label: "Open Data Folder",
          click: () => shell.openPath(app.getPath("userData")),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  const iconPath = resolveIconPath();

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: "PlayMe",
    icon: iconPath,
    backgroundColor: "#090814",
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(SPLASH_HTML)}`);

const AUTH_ALLOWED_HOSTS = new Set([
  "playme-social.firebaseapp.com",
  "playme-social.web.app",
  "accounts.google.com",
  "apis.google.com",
  "accounts.youtube.com",
  "myaccount.google.com",
  "oauth2.googleapis.com",
]);

function isAuthPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === "about:blank") return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return AUTH_ALLOWED_HOSTS.has(parsed.hostname) || parsed.hostname.endsWith(".google.com");
  } catch {
    return false;
  }
}

  try {
    serverPort = await getFreePort(3001);
    const serverUrl = `http://localhost:${serverPort}`;
    const healthUrl = `http://127.0.0.1:${serverPort}`;

    buildAppMenu(serverUrl);

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith(serverUrl) || url.startsWith(healthUrl)) {
        return { action: "allow" };
      }
      // Allow Firebase Auth / Google OAuth popup windows inside Electron so window.opener stays intact
      if (isAuthPopupUrl(url)) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            parent: mainWindow || undefined,
            autoHideMenuBar: true,
            title: "Sign in to PlayMe",
            backgroundColor: "#090814",
            icon: iconPath,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
      if (/^https?:\/\//i.test(url)) {
        shell.openExternal(url);
      }
      return { action: "deny" };
    });

    // Ensure Google OAuth popup uses a standard Chromium user-agent without "Electron/..."
    mainWindow.webContents.on("did-create-window", (popupWindow) => {
      const chromeVer = process.versions.chrome || "130.0.0.0";
      const standardUa = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
      popupWindow.webContents.setUserAgent(standardUa);
    });

    mainWindow.webContents.on("will-navigate", (event, url) => {
      if (
        !url.startsWith(serverUrl) &&
        !url.startsWith(healthUrl) &&
        !url.startsWith("data:") &&
        !isAuthPopupUrl(url) &&
        /^https?:\/\//i.test(url)
      ) {
        event.preventDefault();
        shell.openExternal(url);
      }
    });

    serverProcess = startBackendServer(serverPort);
    await waitForServer(healthUrl);

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(serverUrl);
    }
  } catch (err) {
    if (!isQuitting) {
      dialog.showErrorBox(
        "PlayMe failed to start",
        `${err.message}\n\nCheck logs at: ${path.join(app.getPath("userData"), "server.log")}`
      );
      app.quit();
    }
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on("before-quit", () => {
  isQuitting = true;
  stopBackendServer();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
