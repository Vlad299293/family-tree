import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Glass, Slider } from "glisse";
import Stars from "./components/Stars.jsx";
import Card from "./components/Card.jsx";
import Editor from "./components/Editor.jsx";
import Flow from "./components/Flow.jsx";
import { api } from "./api/index.js";
import { W, MIN_K, MAX_K, clamp, heightOf, uid, PAIRS, hash, lifespan } from "./lib/constants.js";
import { wouldCycle, placeNew, diffState } from "./lib/graph.js";

const VIEW_KEY = "family-tree-view";

function track(onMove, onUp) {
  const mv = (e) => onMove(e);
  const up = (e) => {
    window.removeEventListener("pointermove", mv);
    window.removeEventListener("pointerup", up);
    onUp && onUp(e);
  };
  window.addEventListener("pointermove", mv);
  window.addEventListener("pointerup", up);
}

export default function App() {
  const [people, setPeople] = useState([]);
  const [links, setLinks] = useState([]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [editing, setEditing] = useState(null); // id | "new"
  const [linkDrag, setLinkDrag] = useState(null);
  const [hover, setHover] = useState(null);
  const [selLink, setSelLink] = useState(null);
  const [toast, setToast] = useState("");
  const [pan, setPan] = useState(false);
  const vp = useRef(null);
  const toastTimer = useRef(0);
  const viewRef = useRef(view);
  viewRef.current = view;
  const peopleRef = useRef(people);
  peopleRef.current = people;
  const linksRef = useRef(links);
  linksRef.current = links;
  const linkDragRef = useRef(null);
  linkDragRef.current = linkDrag;
  const tubes = useRef(new Map()); // key связи → <path> «трубки», которой управляет Flow

  const say = useCallback((m) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3000);
  }, []);

  // ---------- загрузка ----------
  const reload = useCallback(async () => {
    const r = await api.load();
    if (r.ok) {
      setPeople(r.people);
      setLinks(r.links);
    }
    return r;
  }, []);

  const fit = useCallback((ps = peopleRef.current) => {
    const r = vp.current.getBoundingClientRect();
    if (!ps.length) return setView({ x: r.width / 2, y: r.height / 2, k: 1 });
    const x0 = Math.min(...ps.map((p) => p.x)),
      x1 = Math.max(...ps.map((p) => p.x + W));
    const y0 = Math.min(...ps.map((p) => p.y)),
      y1 = Math.max(...ps.map((p) => p.y + heightOf(p)));
    const k = clamp(Math.min((r.width - 160) / (x1 - x0), (r.height - 200) / (y1 - y0)), MIN_K, 1);
    setView({ k, x: r.width / 2 - ((x0 + x1) / 2) * k, y: r.height / 2 - ((y0 + y1) / 2) * k });
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await reload();
      if (!alive) return;
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem(VIEW_KEY));
      } catch {}
      if (saved && Number.isFinite(saved.k)) setView(saved);
      else fit(r.ok ? r.people : []);
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [reload, fit]);

  // запоминаем положение и масштаб
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify(view));
      } catch {}
    }, 300);
    return () => clearTimeout(t);
  }, [view, ready]);

  // ---------- масштаб колесом мыши (только над холстом) ----------
  useEffect(() => {
    const el = vp.current;
    const f = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const k = clamp(v.k * Math.exp(-e.deltaY * 0.0015), MIN_K, MAX_K);
      const mx = e.clientX - r.left,
        my = e.clientY - r.top;
      setView({ k, x: mx - (mx - v.x) * (k / v.k), y: my - (my - v.y) * (k / v.k) });
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, []);

  const zoomTo = (k) => {
    const r = vp.current.getBoundingClientRect();
    const v = viewRef.current;
    k = clamp(k, MIN_K, MAX_K);
    const mx = r.width / 2,
      my = r.height / 2;
    setView({ k, x: mx - (mx - v.x) * (k / v.k), y: my - (my - v.y) * (k / v.k) });
  };

  // ---------- сохранение изменений ----------
  const persist = async (newPs, newLs) => {
    const ops = diffState(peopleRef.current, newPs, linksRef.current, newLs);
    setPeople(newPs);
    setLinks(newLs);
    const r = await api.commit(ops);
    if (!r.ok) {
      say(r.error === "CYCLE" ? "Так нельзя: человек стал бы собственным предком" : "Не удалось сохранить изменения");
      await reload();
    }
    return r;
  };

  // ---------- перемещение холста и карточек ----------
  const onBgDown = (e) => {
    if (e.button !== 0 || e.target.closest("[data-card]")) return;
    setSelLink(null);
    const s = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
    setPan(true);
    track(
      (ev) => setView((v) => ({ ...v, x: s.vx + ev.clientX - s.x, y: s.vy + ev.clientY - s.y })),
      () => setPan(false)
    );
  };

  const onCardDown = (e, p) => {
    if (e.button !== 0 || e.target.closest(".handle")) return;
    e.stopPropagation();
    const s = { x: e.clientX, y: e.clientY, px: p.x, py: p.y, moved: false };
    track(
      (ev) => {
        const dx = ev.clientX - s.x,
          dy = ev.clientY - s.y;
        if (!s.moved && Math.hypot(dx, dy) < 4) return;
        s.moved = true;
        const k = viewRef.current.k;
        setPeople((ps) => ps.map((q) => (q.id === p.id ? { ...q, x: s.px + dx / k, y: s.py + dy / k } : q)));
      },
      () => {
        if (!s.moved) return setEditing(p.id);
        const q = peopleRef.current.find((x) => x.id === p.id);
        if (q) api.move([{ id: q.id, x: q.x, y: q.y }]);
      }
    );
  };

  // ---------- ручные линии ----------
  const addLink = (parent, child) => {
    if (linksRef.current.some((l) => l.p === parent && l.c === child)) return say("Такая связь уже есть");
    if (wouldCycle(linksRef.current, parent, child)) return say("Так нельзя: человек стал бы собственным предком");
    persist(peopleRef.current, [...linksRef.current, { p: parent, c: child }]);
  };

  const onHandleDown = (e, p, side) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const r = vp.current.getBoundingClientRect();
    const toWorld = (ev) => {
      const v = viewRef.current;
      return { wx: (ev.clientX - r.left - v.x) / v.k, wy: (ev.clientY - r.top - v.y) / v.k };
    };
    const targetAt = (ev) => document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-card]")?.dataset.card;
    setLinkDrag({ from: p.id, side, ...toWorld(e), target: null });
    track(
      (ev) => {
        const t = targetAt(ev);
        setLinkDrag((d) => d && { ...d, ...toWorld(ev), target: t && t !== p.id ? t : null });
      },
      (ev) => {
        const t = targetAt(ev);
        if (t && t !== p.id) side === "bottom" ? addLink(p.id, t) : addLink(t, p.id);
        setLinkDrag(null);
      }
    );
  };

  const onCardMove = (e, p) => {
    if (linkDragRef.current) return;
    const b = e.currentTarget.getBoundingClientRect();
    const f = (e.clientY - b.top) / b.height;
    const zone = f < 0.38 ? "top" : f > 0.62 ? "bottom" : null;
    setHover((h) => (h && h.id === p.id && h.zone === zone ? h : { id: p.id, zone }));
  };

  // ---------- карточка: сохранить / удалить ----------
  const save = async (form) => {
    let ps = [...peopleRef.current];
    let ls = [...linksRef.current];
    const isNew = editing === "new";
    const id = isNew ? uid() : editing;
    const r = vp.current.getBoundingClientRect();
    const v = viewRef.current;
    const center = { x: (r.width / 2 - v.x) / v.k - W / 2, y: (r.height / 2 - v.y) / v.k - 100 };
    const fields = { name: form.name, birth: form.birth, death: form.death, desc: form.desc, photo: form.photo };
    if (isNew) ps.push({ id, ...fields, x: 0, y: 0 });
    else ps = ps.map((p) => (p.id === id ? { ...p, ...fields } : p));
    ls = ls.filter((l) => l.p !== id && l.c !== id);

    const created = [];
    const resolve = (it) => {
      if (it.id) return it.id;
      const nid = uid();
      ps.push({ id: nid, name: it.name, birth: "", death: "", desc: "", photo: null, x: 0, y: 0 });
      created.push(nid);
      return nid;
    };
    let skipped = 0;
    const tryAdd = (p, c) => {
      if (ls.some((l) => l.p === p && l.c === c)) return;
      if (wouldCycle(ls, p, c)) return skipped++;
      ls.push({ p, c });
    };
    form.parents.forEach((it) => tryAdd(resolve(it), id));
    form.children.forEach((it) => tryAdd(id, resolve(it)));

    // авто-размещение по поколениям: сначала сам человек (если новый), затем созданные «на лету».
    // Ещё не размещённые не влияют на расчёт позиции соседей.
    const unplaced = new Set([...(isNew ? [id] : []), ...created]);
    const place = (pid) => {
      unplaced.delete(pid);
      const others = new Set(unplaced);
      const pos = placeNew(ps, ls, pid, center, others);
      ps = ps.map((p) => (p.id === pid ? { ...p, ...pos } : p));
    };
    if (isNew) place(id);
    created.forEach(place);

    setEditing(null);
    const res = await persist(ps, ls);
    if (res.ok && skipped) say("Часть связей пропущена: они создали бы цикл в родстве");
    if (res.ok && isNew && !ls.some((l) => l.p === id || l.c === id)) fit(ps);
  };

  const remove = async (id) => {
    setEditing(null);
    await persist(
      peopleRef.current.filter((p) => p.id !== id),
      linksRef.current.filter((l) => l.p !== id && l.c !== id)
    );
  };

  const exportTree = async () => {
    if (!people.length) return say("Сначала добавьте человека в дерево");
    const pad = 48;
    const minX = Math.min(...people.map((p) => p.x)) - pad;
    const minY = Math.min(...people.map((p) => p.y)) - pad;
    const maxX = Math.max(...people.map((p) => p.x + W)) + pad;
    const maxY = Math.max(...people.map((p) => p.y + heightOf(p))) + pad;
    const esc = (s) => String(s ?? "").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    const photos = await Promise.all(people.map(async (p) => {
      if (!p.photo) return null;
      try {
        return await api.exportPhoto(p.photo);
      } catch { return null; }
    }));
    const pathOf = (l) => {
      const a = people.find((p) => p.id === l.p), b = people.find((p) => p.id === l.c);
      if (!a || !b) return "";
      const x1 = a.x + W / 2, y1 = a.y + heightOf(a), x2 = b.x + W / 2, y2 = b.y;
      const d = Math.max(40, Math.abs(y2 - y1) * 0.45);
      return `M${x1} ${y1} C${x1} ${y1 + d} ${x2} ${y2 - d} ${x2} ${y2}`;
    };
    const defs = people.map((p, i) => {
      const [c1, c2] = PAIRS[hash(p.id) % PAIRS.length];
      return `<linearGradient id="edge${i}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>${p.photo ? `<clipPath id="photo${i}"><rect x="${p.x + 12}" y="${p.y + 12}" width="152" height="152" rx="28"/></clipPath>` : ""}`;
    }).join("");
    const cards = people.map((p, i) => {
      const h = heightOf(p), photo = photos[i], dates = lifespan(p), nameY = p.photo ? p.y + 184 : p.y + (dates ? 42 : 55);
      const lines = (p.name || "").split(/\s+/);
      const title = lines.length > 2 ? `${esc(lines.slice(0, 2).join(" "))}&#10;${esc(lines.slice(2).join(" "))}` : esc(p.name);
      return `<g><rect x="${p.x}" y="${p.y}" width="${W}" height="${h}" rx="${p.photo ? 40 : 34}" fill="#080809" stroke="url(#edge${i})" stroke-width="2"/><rect x="${p.x + 2}" y="${p.y + 2}" width="${W - 4}" height="${h - 4}" rx="${p.photo ? 38 : 32}" fill="#0d0d10"/>${photo ? `<image href="${photo}" x="${p.x + 12}" y="${p.y + 12}" width="152" height="152" preserveAspectRatio="xMidYMid slice" clip-path="url(#photo${i})"/><path d="M${p.x + 18} ${p.y + 173}h140" stroke="#ffffff" stroke-opacity=".16"/>` : ""}<text x="${p.x + W / 2}" y="${nameY}" fill="#fff" font-family="-apple-system,Segoe UI,sans-serif" font-size="14" font-weight="600" text-anchor="middle"><tspan>${title.split("&#10;")[0]}</tspan>${title.includes("&#10;") ? `<tspan x="${p.x + W / 2}" dy="17">${title.split("&#10;")[1]}</tspan>` : ""}</text>${dates ? `<text x="${p.x + W / 2}" y="${p.y + h - 10}" fill="#b8b8c2" font-family="-apple-system,Segoe UI,sans-serif" font-size="11" text-anchor="middle">${esc(dates)}</text>` : ""}</g>`;
    }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${maxX - minX}" height="${maxY - minY}" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}"><defs>${defs}</defs><rect x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" fill="#000"/>${links.map((l) => `<path d="${pathOf(l)}" fill="none" stroke="#a6a6b0" stroke-opacity=".8" stroke-width="1.5"/>`).join("")}${cards}</svg>`;
    try {
      const result = await api.exportSvg(svg);
      if (result?.ok && !result.pending) say("Дерево выгружено в SVG");
      else if (result?.error) say("Не удалось сохранить файл");
    } catch {
      say("Не удалось сохранить файл");
    }
  };

  // ---------- отрисовка ----------
  const editedPerson = editing && editing !== "new" ? people.find((p) => p.id === editing) : null;
  const byId = Object.fromEntries(people.map((p) => [p.id, p]));
  const anchors = (l) => {
    const a = byId[l.p],
      b = byId[l.c];
    if (!a || !b) return null;
    const x1 = a.x + W / 2,
      y1 = a.y + heightOf(a),
      x2 = b.x + W / 2,
      y2 = b.y;
    const d = Math.max(40, Math.abs(y2 - y1) * 0.45);
    return `M${x1} ${y1} C${x1} ${y1 + d} ${x2} ${y2 - d} ${x2} ${y2}`;
  };

  let dragLine = null;
  if (linkDrag && byId[linkDrag.from]) {
    const a = byId[linkDrag.from];
    const sx = a.x + W / 2;
    const sy = linkDrag.side === "bottom" ? a.y + heightOf(a) : a.y;
    const dir = linkDrag.side === "bottom" ? 1 : -1;
    const d = Math.max(40, Math.abs(linkDrag.wy - sy) * 0.45);
    dragLine = `M${sx} ${sy} C${sx} ${sy + dir * d} ${linkDrag.wx} ${linkDrag.wy - dir * d} ${linkDrag.wx} ${linkDrag.wy}`;
  }

  return (
    <div className="app">
      <Stars view={view} />
      <Flow peopleRef={peopleRef} linksRef={linksRef} viewRef={viewRef} tubes={tubes} />

      <div ref={vp} className={"viewport" + (pan ? " panning" : "") + (linkDrag ? " linking" : "")} onPointerDown={onBgDown}>
        <div
          className="world"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, "--inv": Math.min(2.6, Math.max(1, 0.9 / view.k)) }}
        >
          <svg className="lines" width="1" height="1">
            {links.map((l) => {
              const path = anchors(l);
              if (!path) return null;
              const key = l.p + ">" + l.c;
              const sel = selLink === key;
              return (
                <g key={key}>
                  <path ref={(el) => (el ? tubes.current.set(key, el) : tubes.current.delete(key))} className={"ln" + (sel ? " sel" : "")} />
                  <path
                    d={path}
                    className="hit"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelLink(sel ? null : key);
                    }}
                  />
                </g>
              );
            })}
            {dragLine && <path d={dragLine} className="ln drag" />}
          </svg>

          {people.map((p) => (
            <Card
              key={p.id}
              p={p}
              hot={linkDrag?.target === p.id || linkDrag?.from === p.id}
              hoverZone={!linkDrag && hover?.id === p.id ? hover.zone : linkDrag?.from === p.id ? linkDrag.side : null}
              linking={linkDrag && linkDrag.from !== p.id ? { needs: linkDrag.side === "bottom" ? "top" : "bottom" } : null}
              onDown={(e) => onCardDown(e, p)}
              onHandleDown={(e, side) => onHandleDown(e, p, side)}
              onMove={(e) => onCardMove(e, p)}
              onLeave={() => setHover((h) => (h && h.id === p.id ? null : h))}
            />
          ))}
        </div>
      </div>

      <Glass className="bar bar-tl">
        <div className="brand">
          <b>Родовое дерево</b>
          <small>{people.length} чел.</small>
        </div>
        <Button onClick={() => setEditing("new")}>
          <span className="btn-plus">＋</span> Добавить человека
        </Button>
        <Button onClick={exportTree} aria-label="Выгрузить дерево в SVG" title="Выгрузить дерево в SVG">
          <span className="btn-plus">↧</span> Выгрузить
        </Button>
        {selLink && (
          <Button
            destructive
            onClick={() => {
              const [p, c] = selLink.split(">");
              setSelLink(null);
              persist(
                peopleRef.current,
                linksRef.current.filter((l) => !(l.p === p && l.c === c))
              );
            }}
          >
            Удалить связь
          </Button>
        )}
      </Glass>

      {ready && people.length === 0 && !editing && (
        <Glass className="empty">
          <h3>Здесь будет ваше дерево</h3>
          <p>Начните с себя или с самого далёкого предка. Остальных можно добавлять через поля «родители» и «дети».</p>
          <Button onClick={() => setEditing("new")}>
            <span className="btn-plus">＋</span> Добавить первого человека
          </Button>
        </Glass>
      )}

      <Glass className="bar bar-zoom">
        <span className="z-ic">−</span>
        <Slider aria-label="Масштаб" min={15} max={250} step={1} value={Math.round(view.k * 100)} onValueChange={(v) => zoomTo(v / 100)} style={{ width: 200 }} />
        <span className="z-ic">＋</span>
        <span className="z-val">{Math.round(view.k * 100)}%</span>
      </Glass>

      {editing && (
        <Editor
          key={editing}
          person={editedPerson}
          people={people}
          parents0={editing === "new" ? [] : links.filter((l) => l.c === editing).map((l) => ({ id: l.p }))}
          children0={editing === "new" ? [] : links.filter((l) => l.p === editing).map((l) => ({ id: l.c }))}
          onSave={save}
          onDelete={remove}
          onClose={() => setEditing(null)}
          onError={say}
        />
      )}

      {toast && <Glass className="toast">{toast}</Glass>}
    </div>
  );
}
