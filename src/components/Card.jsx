import React from "react";
import { PAIRS, W, hash, heightOf, lifespan } from "../lib/constants.js";

// Карточка человека: скруглённый квадрат, сверху необязательное фото, ниже тонкая линия и имя.
function Card({ p, hot, hoverZone, linking, onDown, onHandleDown, onMove, onLeave }) {
  const [c1, c2] = PAIRS[hash(p.id) % PAIRS.length];
  const ang = (hash(p.id + "a") % 360) + "deg";
  const dates = lifespan(p);
  const showTop = hoverZone === "top" || linking?.needs === "top";
  const showBottom = hoverZone === "bottom" || linking?.needs === "bottom";
  return (
    <div
      className={"card" + (hot ? " hot" : "") + (p.photo ? "" : " plain")}
      data-card={p.id}
      style={{ left: p.x, top: p.y, width: W, height: heightOf(p), "--c1": c1, "--c2": c2, "--ang": ang }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <span className="edge" />
      <span className="glow" />
      <div className="inner">
        {p.photo && (
          <div className="ph">
            <img src={p.photo} alt="" draggable={false} />
          </div>
        )}
        {p.photo && <div className="sep" />}
        <div className="nm">{p.name}</div>
        {dates && <div className="dt">{dates}</div>}
      </div>
      <span className={"handle top" + (showTop ? " on" : "")} data-handle="top" onPointerDown={(e) => onHandleDown(e, "top")} />
      <span className={"handle bottom" + (showBottom ? " on" : "")} data-handle="bottom" onPointerDown={(e) => onHandleDown(e, "bottom")} />
    </div>
  );
}

// Перерисовываем карточку только когда изменились её данные или подсветка (а не при каждом сдвиге холста)
export default React.memo(
  Card,
  (a, b) => a.p === b.p && a.hot === b.hot && a.hoverZone === b.hoverZone && a.linking?.needs === b.linking?.needs
);
