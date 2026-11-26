import React, { useEffect, useRef } from "react";
import { curveOf, curveD, sampleCurve, pointAt, tubePath } from "../lib/flow.js";
import { clamp } from "../lib/constants.js";

// Параметры эффекта (все размеры — в пикселях экрана, поэтому не зависят от масштаба холста)
const SPEED = 90; // скорость заряда, px/с — постоянная
const SPAWN_EVERY = 2; // новый заряд на каждой линии ровно раз в 2 секунды (у разных линий фаза разная)
const CHARGE_R = 2.2; // ядро заряда
const RIM_R = 4.2; // внешний радиус «жидкой» обводки (вместе ~в 5 раз меньше кружка при наведении)
const GAP = 5.4; // на сколько стороны линии расходятся от оси (половина просвета)
const HALF_LEN = 22; // половина длины «вздутия» вокруг заряда

// Слой с зарядами (рисуется на canvas под карточками) + анимация просвета в линиях (атрибут d у «трубок»).
export default function Flow({ peopleRef, linksRef, viewRef, tubes }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const state = new Map(); // ключ связи → { next, charges: [{ d, h, p1, p2, sp }] }
    let w = 0,
      h = 0,
      raf = 0,
      last = performance.now();

    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    };
    resize();
    window.addEventListener("resize", resize);

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const v = viewRef.current;
      const k = v.k;
      const byId = new Map(peopleRef.current.map((p) => [p.id, p]));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const alive = new Set();
      for (const l of linksRef.current) {
        const a = byId.get(l.p),
          b = byId.get(l.c);
        if (!a || !b) continue;
        const key = l.p + ">" + l.c;
        alive.add(key);
        let st = state.get(key);
        if (!st) state.set(key, (st = { next: t + Math.random() * SPAWN_EVERY, charges: [], smp: null, el: null, dirty: true })); // у каждой линии своя фаза
        if (!reduce) {
          if (t - st.next > SPAWN_EVERY) st.next = t; // после «сна» вкладки не выпускаем пачку зарядов разом
          while (t >= st.next) {
            st.charges.push({ d: 0, h: Math.floor(Math.random() * 360), p1: Math.random() * 6.28, p2: Math.random() * 6.28, sp: 0.8 + Math.random() * 0.6 });
            st.next += SPAWN_EVERY;
          }
        }

        // Геометрию линии пересчитываем только когда карточки сдвинулись
        const c = curveOf(a, b);
        if (!st.smp || st.x1 !== c.x1 || st.y1 !== c.y1 || st.x2 !== c.x2 || st.y2 !== c.y2) {
          st.x1 = c.x1;
          st.y1 = c.y1;
          st.x2 = c.x2;
          st.y2 = c.y2;
          st.smp = sampleCurve(c, clamp(Math.ceil(Math.hypot(c.x2 - c.x1, c.y2 - c.y1) / 8) + 8, 16, 90));
          st.d = curveD(c);
          st.dirty = true;
        }
        const smp = st.smp;
        for (const ch of st.charges) ch.d += (SPEED / k) * dt;
        st.charges = st.charges.filter((ch) => ch.d < smp.L);

        // Атрибут d трогаем только когда он реально меняется: пока зарядов нет, линия не перерисовывается
        const tube = tubes.current.get(key);
        if (tube) {
          if (tube !== st.el) {
            st.el = tube;
            st.dirty = true;
          }
          if (st.charges.length) {
            tube.setAttribute("d", tubePath(smp, st.charges, GAP / k, HALF_LEN / k));
            st.dirty = true;
          } else if (st.dirty) {
            tube.setAttribute("d", st.d);
            st.dirty = false;
          }
        }

        for (const ch of st.charges) {
          const p = pointAt(smp, ch.d);
          const sx = p.x * k + v.x,
            sy = p.y * k + v.y;
          if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
          const edge = Math.min(ch.d, smp.L - ch.d) * k; // плавное появление у карточки-родителя и исчезновение у ребёнка
          const q = pointAt(smp, Math.min(smp.L, ch.d + 3)),
            o = pointAt(smp, Math.max(0, ch.d - 3));
          const ang = Math.atan2(q.y - o.y, q.x - o.x); // направление движения
          ctx.globalAlpha = clamp(edge / 16, 0, 1);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(ang);
          // Жидкая капля: контур слегка «дышит» и вытянут вдоль движения
          ctx.beginPath();
          const N = 28;
          for (let i = 0; i < N; i++) {
            const th = (i / N) * Math.PI * 2;
            const wob = 1 + 0.11 * Math.sin(2 * th + t * 3.1 * ch.sp + ch.p1) + 0.07 * Math.sin(3 * th - t * 4.3 * ch.sp + ch.p2);
            const x = Math.cos(th) * RIM_R * 1.18 * wob,
              y = Math.sin(th) * RIM_R * 0.92 * wob;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.closePath();
          ctx.shadowColor = `hsl(${ch.h} 100% 60%)`;
          ctx.shadowBlur = 14 * dpr;
          ctx.fillStyle = `hsla(${ch.h} 100% 62% / .18)`;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = `hsla(${ch.h} 100% 82% / .95)`; // тонкая светлая обводка
          ctx.stroke();
          // ядро заряда
          ctx.shadowColor = `hsl(${ch.h} 100% 60%)`;
          ctx.shadowBlur = 10 * dpr;
          ctx.fillStyle = `hsl(${ch.h} 100% 64%)`;
          ctx.beginPath();
          ctx.arc(0, 0, CHARGE_R, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(255,255,255,.9)";
          ctx.beginPath();
          ctx.arc(0, 0, CHARGE_R * 0.42, 0, Math.PI * 2);
          ctx.fill();
          // блик на «стекле» капли — всегда в левом верхнем углу экрана
          ctx.rotate(-ang);
          ctx.strokeStyle = "rgba(255,255,255,.8)";
          ctx.lineWidth = 0.9;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(0, 0, RIM_R * 0.8, Math.PI * 1.05, Math.PI * 1.45);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      for (const key of state.keys()) if (!alive.has(key)) state.delete(key);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [peopleRef, linksRef, viewRef, tubes]);

  return <canvas ref={canvasRef} className="charges" />;
}
