"use strict";
// Фото хранятся файлами в папке данных приложения; в базе — только имя файла.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_BYTES = 8 * 1024 * 1024;
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const NAME_RE = /^[0-9a-f-]{36}\.(png|jpg|webp)$/;

function isValidName(name) {
  return typeof name === "string" && NAME_RE.test(name);
}

function saveDataUrl(dir, dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
  if (!m) throw new Error("Неподдерживаемый формат фото");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > MAX_BYTES) throw new Error("Фото слишком большое");
  fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomUUID()}.${EXT[m[1]]}`;
  fs.writeFileSync(path.join(dir, name), buf);
  return name;
}

function resolvePath(dir, name) {
  if (!isValidName(name)) return null;
  return path.join(dir, name);
}

function readDataUrl(dir, name) {
  const file = resolvePath(dir, name);
  if (!file || !fs.existsSync(file)) return null;
  const ext = path.extname(file).slice(1);
  const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
}

// Удаляет файлы, на которые не ссылается ни одна карточка (например, после отмены загрузки).
function cleanup(dir, used) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (isValidName(f) && !used.has(f)) {
      try {
        fs.unlinkSync(path.join(dir, f));
        n++;
      } catch {}
    }
  }
  return n;
}

module.exports = { saveDataUrl, resolvePath, readDataUrl, cleanup, isValidName };
