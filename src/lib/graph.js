import { W, ROW, GAP } from "./constants.js";

export function wouldCycle(links, p, c) {
  if (p === c) return true;
  const seen = new Set();
  const st = [c];
  while (st.length) {
    const n = st.pop();
    if (n === p) return true;
    if (seen.has(n)) continue;
    seen.add(n);
    links.forEach((l) => l.p === n && st.push(l.c));
  }
  return false;
}

function findFree(ps, y, tx, skip) {
  const row = ps.filter((p) => p.id !== skip && Math.abs(p.y - y) < ROW * 0.5);
  const free = (x) => row.every((p) => Math.abs(p.x - x) > W + GAP * 0.6);
  for (let i = 0; i < 60; i++) {
    const d = Math.ceil(i / 2) * (W + GAP) * (i % 2 ? 1 : -1);
    if (free(tx + d)) return tx + d;
  }
  return tx;
}

// Авто-размещение новой карточки по поколениям: ниже родителей, выше детей, без наложений.
// unplaced — ещё не размещённые люди: их временные координаты (0,0) не учитываются.
export function placeNew(ps, ls, id, fallback, unplaced = new Set()) {
  const byId = new Map(ps.filter((p) => !unplaced.has(p.id)).map((p) => [p.id, p]));
  const parents = ls.filter((l) => l.c === id).map((l) => byId.get(l.p)).filter(Boolean);
  const kids = ls.filter((l) => l.p === id).map((l) => byId.get(l.c)).filter(Boolean);
  let y, tx;
  if (parents.length) {
    y = Math.max(...parents.map((p) => p.y)) + ROW;
    tx = parents.reduce((s, p) => s + p.x, 0) / parents.length;
  } else if (kids.length) {
    y = Math.min(...kids.map((p) => p.y)) - ROW;
    tx = kids.reduce((s, p) => s + p.x, 0) / kids.length;
  } else {
    y = fallback.y;
    tx = fallback.x;
  }
  return { x: findFree(ps.filter((p) => !unplaced.has(p.id)), y, tx, id), y };
}

// Разница между двумя состояниями — в виде операций для базы данных.
export function diffState(oldPs, newPs, oldLs, newLs) {
  const oldById = new Map(oldPs.map((p) => [p.id, p]));
  const newIds = new Set(newPs.map((p) => p.id));
  const keys = ["name", "birth", "death", "desc", "photo", "x", "y"];
  const upsertPeople = newPs.filter((p) => {
    const o = oldById.get(p.id);
    return !o || keys.some((k) => o[k] !== p[k]);
  });
  const removePeople = oldPs.filter((p) => !newIds.has(p.id)).map((p) => p.id);
  const key = (l) => l.p + ">" + l.c;
  const oldK = new Set(oldLs.map(key));
  const newK = new Set(newLs.map(key));
  const removeLinks = oldLs.filter((l) => !newK.has(key(l)) && newIds.has(l.p) && newIds.has(l.c));
  const addLinks = newLs.filter((l) => !oldK.has(key(l)));
  return { upsertPeople, removePeople, removeLinks, addLinks };
}
