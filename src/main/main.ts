import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { join } from "node:path";
import { networkInterfaces } from "node:os";
import { AttendanceService } from "./attendanceService";
import { startCheckInServer } from "./server";

let mainWindow: BrowserWindow | null = null;
let service: AttendanceService;

function lanHost() {
  const nets = networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return "127.0.0.1";
}

async function createWindow() {
  const port = 47321;
  const host = lanHost();
  service = new AttendanceService({
    dataDir: join(app.getPath("documents"), "Local Attendance App"),
    port,
    lanHost: host,
    appVersion: app.getVersion()
  });

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: "本機點名系統",
    webPreferences: {
      preload: join(__dirname, "../preload/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.webContents.on("console-message", (_event, level, message, line, sourceId) => {
    if (level >= 3) console.error(`[renderer:${level}] ${message} (${sourceId}:${line})`);
  });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[renderer:load-failed] ${errorCode} ${errorDescription} ${validatedURL}`);
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error(`[renderer:gone] ${details.reason}`);
  });

  service.on("changed", () => {
    mainWindow?.webContents.send("attendance:state", service.getState());
  });

  const checkInServer = await startCheckInServer(service, port);
  service.setServerReady(host, checkInServer.port);

  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

ipcMain.handle("attendance:get-state", () => service.getState());
ipcMain.handle("attendance:load-demo", () => service.loadDemoRoster());
ipcMain.handle("attendance:start-session", (_event, payload) => service.startSession(payload));
ipcMain.handle("attendance:pause-session", () => service.pauseSession());
ipcMain.handle("attendance:close-session", () => service.closeSession());
ipcMain.handle("attendance:manual-present", (_event, studentId: string) => service.manualPresent(studentId));
ipcMain.handle("attendance:mark-absent", (_event, studentId: string) => service.markAbsent(studentId));
ipcMain.handle("attendance:export", async () => {
  const result = await dialog.showSaveDialog(mainWindow!, {
    title: "匯出 Excel",
    defaultPath: `attendance-${new Date().toISOString().slice(0, 10)}.xlsx`,
    filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }]
  });
  if (result.canceled || !result.filePath) return "";
  return service.exportWorkbook(result.filePath);
});
ipcMain.handle("attendance:import-roster", async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: "匯入名冊",
    properties: ["openFile"],
    filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return service.importRoster(result.filePaths[0]);
});
ipcMain.handle("attendance:import-roster-path", async (_event, path: string) => {
  return service.importRoster(path);
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});
