// Запасной вариант для запуска интерфейса в обычном браузере (npm run dev):
// данные лежат в localStorage. В настоящем приложении используется SQLite через Electron.
const KEY = "family-tree-mock";

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || { people: [], links: [] };
  } catch {
    return { people: [], links: [] };
  }
}
const write = (s) => localStorage.setItem(KEY, JSON.stringify(s));

export const mockApi = {
  async load() {
    return { ok: true, ...read() };
  },
  async commit(ops) {
    const s = read();
    const key = (l) => l.p + ">" + l.c;
    s.links = s.links.filter((l) => !(ops.removeLinks || []).some((r) => key(r) === key(l)));
    const rm = new Set(ops.removePeople || []);
    s.people = s.people.filter((p) => !rm.has(p.id));
    s.links = s.links.filter((l) => !rm.has(l.p) && !rm.has(l.c));
    for (const p of ops.upsertPeople || []) {
      const i = s.people.findIndex((q) => q.id === p.id);
      if (i >= 0) s.people[i] = p;
      else s.people.push(p);
    }
    for (const l of ops.addLinks || []) if (!s.links.some((q) => key(q) === key(l))) s.links.push(l);
    write(s);
    return { ok: true };
  },
  async move(list) {
    const s = read();
    for (const m of list) {
      const p = s.people.find((q) => q.id === m.id);
      if (p) Object.assign(p, { x: m.x, y: m.y });
    }
    write(s);
    return { ok: true };
  },
  async savePhoto(dataUrl) {
    return { ok: true, url: dataUrl };
  },
  async exportPhoto(url) {
    return url;
  },
  async exportSvg(svg) {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "родовое-дерево.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, pending: true };
  },
};
