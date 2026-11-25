export const W = 176; // ширина карточки
export const H_PHOTO = 212; // высота карточки с фото
export const H_PLAIN = 92; // высота карточки без фото
export const ROW = 320; // расстояние между поколениями
export const GAP = 56; // зазор между соседями

export const MIN_K = 0.15;
export const MAX_K = 2.5;

export const heightOf = (p) => (p.photo ? H_PHOTO : H_PLAIN);

// Пары контрастных цветов для градиента по краям карточки (выбор стабилен для каждого человека)
export const PAIRS = [
  ["#ff2d75", "#ffb800"],
  ["#00e0ff", "#8a5cff"],
  ["#38ef7d", "#00a3ff"],
  ["#ff7a1a", "#e040fb"],
  ["#ffe53b", "#ff2d75"],
  ["#00ffd0", "#3b5bff"],
  ["#ff5e62", "#ffd36b"],
  ["#c471f5", "#2de2ff"],
];

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const uid = () =>
  globalThis.crypto?.randomUUID ? crypto.randomUUID() : "p" + Math.random().toString(36).slice(2, 11);

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
