"use strict";
const { app, BrowserWindow, Menu, ipcMain, protocol, net, shell, dialog } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { openDb } = require("./db.cjs");
const photos = require("./photos.cjs");

const DEV = !!process.env.FT_DEV;
const PHOTO_PREFIX = "photo://local/";

// Предсказуемая папка данных: %APPDATA%\FamilyTree (tree.db и папка photos)
const dataDir = process.env.FT_USER_DATA || path.join(app.getPath("appData"), "FamilyTree");
app.setPath("userData", dataDir);

protocol.registerSchemesAsPrivileged([
  { scheme: "photo", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let db = null;
let win = null;
const photosDir = path.join(dataDir, "photos");

const toUrl = (name) => (name ? PHOTO_PREFIX + name : null);
const toName = (url) => {
  if (!url) return null;
  const name = String(url).startsWith(PHOTO_PREFIX) ? String(url).slice(PHOTO_PREFIX.length) : null;
  return photos.isValidName(name) ? name : null;
};

function handle(channel, fn) {
  ipcMain.handle(channel, (_e, arg) => {
    try {
      return fn(arg);
    } catch (e) {
      console.error(`[${channel}]`, e);
      return { ok: false, error: e.code || "ERROR", message: e.message };
    }
  });
}

function registerIpc() {
  handle("tree:load", () => {
    const { people, links } = db.load();
    return { ok: true, people: people.map((p) => ({ ...p, photo: toUrl(p.photo) })), links };
  });
  handle("tree:commit", (ops) => {
    const upsertPeople = (ops.upsertPeople || []).map((p) => ({ ...p, photo: toName(p.photo) }));
    return db.commit({ ...ops, upsertPeople });
  });
  handle("tree:move", (list) => db.move(list));
  handle("photo:save", (dataUrl) => ({ ok: true, url: toUrl(photos.saveDataUrl(photosDir, dataUrl)) }));
  handle("photo:export", (url) => photos.readDataUrl(photosDir, toName(url)));
  handle("tree:exportSvg", async (svg) => {
    if (typeof svg !== "string" || !svg.startsWith("<svg") || svg.length > 100 * 1024 * 1024) {
      return { ok: false, error: "INVALID_SVG" };
    }
    const result = await dialog.showSaveDialog(win, {
      title: "Выгрузить родовое дерево",
      defaultPath: "родовое-дерево.svg",
      filters: [{ name: "Изображение SVG", extensions: ["svg"] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    await fs.writeFile(result.filePath, svg, "utf8");
    return { ok: true };
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: "#000000",
    title: "Родовое дерево",
    autoHideMenuBar: true,
    icon: path.join(__dirname, "..", "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.once("ready-to-show", () => win.show());

  // Внешние ссылки и навигация — только через системный браузер
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!DEV || !url.startsWith("http://localhost:5173")) e.preventDefault();
  });

  if (DEV) win.loadURL("http://localhost:5173");
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    if (!DEV) Menu.setApplicationMenu(null);

    db = openDb(path.join(dataDir, "tree.db"));
    photos.cleanup(photosDir, db.usedPhotos());

    protocol.handle("photo", (req) => {
      const name = decodeURIComponent(new URL(req.url).pathname.slice(1));
      const file = photos.resolvePath(photosDir, name);
      if (!file) return new Response("not found", { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    });

    registerIpc();
    createWindow();
    app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });

  app.on("window-all-closed", () => {
    if (db) db.close();
    app.quit();
  });
}
