// Рисует иконку приложения (build/icon.png, 512×512) без внешних библиотек.
// Электрон-билдер сам превращает PNG в .ico для Windows.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 512;
const RADIUS = 118;
const RING = 15;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const C1 = hex("#ff2d75"),
  C2 = hex("#ffb800"),
  C3 = hex("#00e0ff"),
  C4 = hex("#8a5cff");
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (d) => Math.min(1, Math.max(0, 0.5 - d)); // покрытие пикселя по расстоянию (сглаживание)

// расстояние до скруглённого квадрата (отрицательное внутри)
function sdRoundRect(x, y) {
  const h = SIZE / 2 - 1;
  const qx = Math.abs(x - SIZE / 2) - (h - RADIUS);
  const qy = Math.abs(y - SIZE / 2) - (h - RADIUS);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - RADIUS;
}
const sdSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax,
    dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

const nodes = [
  [256, 170],
  [166, 352],
  [346, 352],
];
const edges = [
  [0, 1],
  [0, 2],
];

const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  for (let x = 0; x < SIZE; x++) {
    const px = x + 0.5,
      py = y + 0.5;
    const d = sdRoundRect(px, py);
    const cover = smooth(d);
    let col = [10, 10, 12];
    // градиентное кольцо по краю
    const ang = (Math.atan2(py - SIZE / 2, px - SIZE / 2) + Math.PI) / (2 * Math.PI);
    // круговой градиент по четырём контрастным цветам
    const stops = [C1, C2, C3, C4, C1];
    const f = ang * 4;
    const i = Math.min(3, Math.floor(f));
    const ringT = Math.min(1, Math.max(0, (d + RING) / 2.5)); // 0 внутри, 1 в кольце
    const edgeCol = mix(stops[i], stops[i + 1], f - i);
    col = mix(col, edgeCol, ringT);
    // дерево: линии и узлы
    let a = 0;
    for (const [i, j] of edges) a = Math.max(a, smooth(sdSeg(px, py, ...nodes[i], ...nodes[j]) - 4.5));
    for (const [nx, ny] of nodes) a = Math.max(a, smooth(Math.hypot(px - nx, py - ny) - 34));
    col = mix(col, [255, 255, 255], a * (1 - ringT));
    const o = y * (SIZE * 4 + 1) + 1 + x * 4;
    raw[o] = col[0];
    raw[o + 1] = col[1];
    raw[o + 2] = col[2];
    raw[o + 3] = Math.round(cover * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // 8 бит на канал
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const out = join(root, "build", "icon.png");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log("Иконка создана:", out, `(${png.length} байт)`);
