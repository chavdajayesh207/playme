const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("playmeDesktop", {
  isDesktop: true,
  platform: process.platform,
});
