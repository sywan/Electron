import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { AppState, AttendanceSession, RosterImportResult } from "../shared/types";

const api = {
  getState: () => ipcRenderer.invoke("attendance:get-state") as Promise<AppState>,
  loadDemoRoster: () => ipcRenderer.invoke("attendance:load-demo") as Promise<void>,
  importRoster: () => ipcRenderer.invoke("attendance:import-roster") as Promise<RosterImportResult | null>,
  importRosterPath: (path: string) => ipcRenderer.invoke("attendance:import-roster-path", path) as Promise<RosterImportResult>,
  getFilePath: (file: File) => webUtils.getPathForFile(file),
  startSession: (payload: Partial<AttendanceSession>) => ipcRenderer.invoke("attendance:start-session", payload) as Promise<void>,
  pauseSession: () => ipcRenderer.invoke("attendance:pause-session") as Promise<void>,
  closeSession: () => ipcRenderer.invoke("attendance:close-session") as Promise<void>,
  exportWorkbook: () => ipcRenderer.invoke("attendance:export") as Promise<string>,
  manualPresent: (studentId: string) => ipcRenderer.invoke("attendance:manual-present", studentId) as Promise<void>,
  markAbsent: (studentId: string) => ipcRenderer.invoke("attendance:mark-absent", studentId) as Promise<void>,
  onState: (callback: (state: AppState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: AppState) => callback(state);
    ipcRenderer.on("attendance:state", listener);
    return () => ipcRenderer.removeListener("attendance:state", listener);
  }
};

contextBridge.exposeInMainWorld("attendance", api);

export type AttendanceApi = typeof api;
