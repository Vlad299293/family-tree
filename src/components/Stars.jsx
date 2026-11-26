import React, { useEffect, useRef } from "react";

// Чёрный фон с мелкими светящимися точками. Слегка смещаются при перемещении по холсту.
export default function Stars({ view }) {
  const ref = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    let w = 0,
      h = 0,
      raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const stars = Array.from({ length: 130 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() < 0.08 ? 0.8 : 0.5, // почти точки
      depth: 0.04 + Math.random() * 0.16,
      ph: Math.random() * Math.PI * 2,
      sp: 0.4 + Math.random() * 1.6,
    }));
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let lastT = 0;
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      if (t - lastT < 32) return; // ~30 кадров/с: мерцанию хватает, а фон реже перерисовывает стеклянные панели
      lastT = t;
      ctx.clearRect(0, 0, w, h);
      const v = viewRef.current;
      ctx.fillStyle = "#fff";
      ctx.shadowColor = "rgba(255,255,255,0.9)";
      ctx.shadowBlur = 2.5;
      for (const s of stars) {
        const x = (((s.x * w + v.x * s.depth) % w) + w) % w;
        const y = (((s.y * h + v.y * s.depth) % h) + h) % h;
        const tw = 0.5 + 0.5 * Math.sin((t / 1000) * s.sp + s.ph);
        ctx.globalAlpha = 0.5 + 0.5 * tw;
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="stars" />;
}
