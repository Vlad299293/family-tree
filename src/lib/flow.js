import { W, heightOf } from "./constants.js";

// Кривая связи: от нижнего центра родителя к верхнему центру ребёнка (та же, что рисует App).
export function curveOf(a, b) {
  const x1 = a.x + W / 2,
    y1 = a.y + heightOf(a),
    x2 = b.x + W / 2,
    y2 = b.y;
  const d = Math.max(40, Math.abs(y2 - y1) * 0.45);
  return { x1, y1, x2, y2, c1y: y1 + d, c2y: y2 - d };
}

// Обычная (без «трубки») линия связи в виде строки для атрибута d
export const curveD = (c) => `M${c.x1} ${c.y1} C${c.x1} ${c.c1y} ${c.x2} ${c.c2y} ${c.x2} ${c.y2}`;

// Разбиваем кривую на точки с накопленной длиной — чтобы двигаться по линии с постоянной скоростью.
export function sampleCurve(c, n) {
  const xs = new Float32Array(n + 1),
    ys = new Float32Array(n + 1),
    cum = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      m = 1 - t;
    xs[i] = m * m * m * c.x1 + 3 * m * m * t * c.x1 + 3 * m * t * t * c.x2 + t * t * t * c.x2;
    ys[i] = m * m * m * c.y1 + 3 * m * m * t * c.c1y + 3 * m * t * t * c.c2y + t * t * t * c.y2;
    if (i) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  }
  return { xs, ys, cum, n, L: cum[n] };
}

// Точка на расстоянии s от начала линии.
export function pointAt(smp, s) {
  const { cum, xs, ys, n } = smp;
  let lo = 0,
    hi = n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const t = Math.min(1, Math.max(0, (s - cum[lo]) / seg));
  return { x: xs[lo] + (xs[hi] - xs[lo]) * t, y: ys[lo] + (ys[hi] - ys[lo]) * t };
}

// «Трубка»: линия идёт вперёд по одной стороне и назад по другой. Пока заряда нет, обе стороны совпадают
// и выглядят как обычная тонкая линия; рядом с зарядом стороны плавно расходятся на gap и сходятся обратно.
export function tubePath(smp, charges, gapMax, halfLen) {
  const { xs, ys, cum, n } = smp;
  const fwd = [],
    back = [];
  for (let i = 0; i <= n; i++) {
    let g = 0;
    for (const ch of charges) {
      const u = (cum[i] - ch.d) / halfLen;
      if (u > -1 && u < 1) g = Math.max(g, (1 + Math.cos(Math.PI * u)) / 2);
    }
    g *= gapMax;
    const i0 = Math.max(0, i - 1),
      i1 = Math.min(n, i + 1);
    let tx = xs[i1] - xs[i0],
      ty = ys[i1] - ys[i0];
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const nx = -ty,
      ny = tx;
    fwd.push(`${(xs[i] + nx * g).toFixed(1)} ${(ys[i] + ny * g).toFixed(1)}`);
    back.push(`${(xs[i] - nx * g).toFixed(1)} ${(ys[i] - ny * g).toFixed(1)}`);
  }
  return "M" + fwd.join("L") + "L" + back.reverse().join("L");
}
