"use strict";
const { contextBridge, ipcRenderer } = require("electron");

// Единственное, что интерфейс может делать с данными — эти четыре вызова.
contextBridge.exposeInMainWorld("treeApi", {
  load: () => ipcRenderer.invoke("tree:load"),
  commit: (ops) => ipcRenderer.invoke("tree:commit", ops),
  move: (list) => ipcRenderer.invoke("tree:move", list),
  savePhoto: (dataUrl) => ipcRenderer.invoke("photo:save", dataUrl),
  exportPhoto: (url) => ipcRenderer.invoke("photo:export", url),
  exportSvg: (svg) => ipcRenderer.invoke("tree:exportSvg", svg),
});
