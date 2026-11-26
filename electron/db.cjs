"use strict";
// Локальная база данных на встроенном SQLite (node:sqlite) — без внешних зависимостей и нативных модулей.
const { DatabaseSync } = require("node:sqlite");

const SCHEMA_VERSION = 2;

const LIMITS = { name: 200, birth: 10, death: 10, desc: 5000, photo: 200 };

class TreeError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

function clean(str, max) {
  return String(str ?? "").slice(0, max);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

  let version = db.prepare("PRAGMA user_version").get().user_version;
  if (version < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        id          TEXT PRIMARY KEY,
        full_name   TEXT NOT NULL,
        birth_date  TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        photo       TEXT,
        x           REAL NOT NULL DEFAULT 0,
        y           REAL NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS relations (
        parent_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
        child_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
        PRIMARY KEY (parent_id, child_id),
        CHECK (parent_id <> child_id)
      );
      CREATE INDEX IF NOT EXISTS idx_relations_child ON relations(child_id);
      PRAGMA user_version = 1;
    `);
    version = 1;
  }
  if (version < 2) {
    // v2: дата смерти. Старые базы (v1) получают пустое значение у всех людей.
    db.exec(`
      ALTER TABLE people ADD COLUMN death_date TEXT NOT NULL DEFAULT '';
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);
  }

  const q = {
    people: db.prepare("SELECT id, full_name, birth_date, death_date, description, photo, x, y FROM people ORDER BY created_at, rowid"),
    links: db.prepare("SELECT parent_id, child_id FROM relations ORDER BY rowid"),
    upsert: db.prepare(`
      INSERT INTO people (id, full_name, birth_date, death_date, description, photo, x, y)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        full_name = excluded.full_name, birth_date = excluded.birth_date, death_date = excluded.death_date,
        description = excluded.description, photo = excluded.photo,
        x = excluded.x, y = excluded.y`),
    move: db.prepare("UPDATE people SET x = ?, y = ? WHERE id = ?"),
    delPerson: db.prepare("DELETE FROM people WHERE id = ?"),
    delLink: db.prepare("DELETE FROM relations WHERE parent_id = ? AND child_id = ?"),
    addLink: db.prepare("INSERT OR IGNORE INTO relations (parent_id, child_id) VALUES (?, ?)"),
    exists: db.prepare("SELECT 1 AS ok FROM people WHERE id = ?"),
    // parent — потомок child? Тогда связь parent→child замкнёт цикл.
    isDescendant: db.prepare(`
      WITH RECURSIVE d(id) AS (
        SELECT child_id FROM relations WHERE parent_id = ?
        UNION
        SELECT r.child_id FROM relations r JOIN d ON r.parent_id = d.id
      ) SELECT 1 AS ok FROM d WHERE id = ? LIMIT 1`),
    photos: db.prepare("SELECT photo FROM people WHERE photo IS NOT NULL AND photo <> ''"),
  };

  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      try {
        db.exec("ROLLBACK");
      } catch {}
      throw e;
    }
  }

  return {
    load() {
      const people = q.people.all().map((r) => ({
        id: r.id,
        name: r.full_name,
        birth: r.birth_date,
        death: r.death_date,
        desc: r.description,
        photo: r.photo || null,
        x: r.x,
        y: r.y,
      }));
      const links = q.links.all().map((r) => ({ p: r.parent_id, c: r.child_id }));
      return { people, links };
    },

    // Одна транзакция: либо всё применилось, либо ничего.
    commit(ops = {}) {
      const { removeLinks = [], removePeople = [], upsertPeople = [], addLinks = [] } = ops;
      return transaction(() => {
        for (const l of removeLinks) q.delLink.run(String(l.p), String(l.c));
        for (const id of removePeople) q.delPerson.run(String(id));
        for (const p of upsertPeople) {
          const name = clean(p.name, LIMITS.name).trim();
          if (!p.id || !name) throw new TreeError("INVALID", "У человека должно быть ФИО");
          q.upsert.run(
            String(p.id),
            name,
            clean(p.birth, LIMITS.birth),
            clean(p.death, LIMITS.death),
            clean(p.desc, LIMITS.desc),
            p.photo ? clean(p.photo, LIMITS.photo) : null,
            num(p.x),
            num(p.y)
          );
        }
        for (const l of addLinks) {
          const p = String(l.p),
            c = String(l.c);
          if (p === c) throw new TreeError("CYCLE", "Человек не может быть родителем самому себе");
          if (!q.exists.get(p) || !q.exists.get(c)) throw new TreeError("MISSING", "Человек не найден");
          if (q.isDescendant.get(c, p)) throw new TreeError("CYCLE", "Связь замкнула бы цикл в родстве");
          q.addLink.run(p, c);
        }
        return { ok: true };
      });
    },

    move(list = []) {
      transaction(() => {
        for (const m of list) q.move.run(num(m.x), num(m.y), String(m.id));
      });
      return { ok: true };
    },

    usedPhotos() {
      return new Set(q.photos.all().map((r) => r.photo));
    },

    close() {
      db.close();
    },
  };
}

module.exports = { openDb, TreeError };
