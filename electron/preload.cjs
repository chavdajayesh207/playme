const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("playmeDesktop", {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  version: process.env.npm_package_version || "5.4.0",
  openExternal: (url) => ipcRenderer.invoke("playme:open-external", String(url || "")),
  getAppInfo: () => ipcRenderer.invoke("playme:app-info"),
});
