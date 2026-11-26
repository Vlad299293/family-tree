"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDb } = require("../electron/db.cjs");
const photos = require("../electron/photos.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ft-"));
const person = (id, name, extra = {}) => ({ id, name, birth: "", death: "", desc: "", photo: null, x: 0, y: 0, ...extra });

test("создание людей и связей, чтение обратно", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({
    upsertPeople: [person("a", "Иванов Пётр", { birth: "1950-01-02", desc: "дед", x: 10, y: 20 }), person("b", "Иванов Сергей")],
    addLinks: [{ p: "a", c: "b" }],
  });
  const { people, links } = db.load();
  assert.equal(people.length, 2);
  assert.deepEqual(people[0], { id: "a", name: "Иванов Пётр", birth: "1950-01-02", death: "", desc: "дед", photo: null, x: 10, y: 20 });
  assert.deepEqual(links, [{ p: "a", c: "b" }]);
});

test("данные переживают переоткрытие базы", () => {
  const file = path.join(tmp(), "t.db");
  let db = openDb(file);
  db.commit({ upsertPeople: [person("a", "Тест")] });
  db.close();
  db = openDb(file);
  assert.equal(db.load().people[0].name, "Тест");
});

test("несколько родителей и несколько детей", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({
    upsertPeople: ["m", "f", "c1", "c2", "c3"].map((id) => person(id, id)),
    addLinks: [
      { p: "m", c: "c1" }, { p: "f", c: "c1" }, { p: "m", c: "c2" }, { p: "m", c: "c3" },
    ],
  });
  assert.equal(db.load().links.length, 4);
});

test("цикл в родстве отклоняется, транзакция откатывается целиком", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({ upsertPeople: [person("a", "A"), person("b", "B"), person("c", "C")], addLinks: [{ p: "a", c: "b" }, { p: "b", c: "c" }] });
  assert.throws(
    () => db.commit({ upsertPeople: [person("z", "Z")], addLinks: [{ p: "c", c: "a" }] }),
    (e) => e.code === "CYCLE"
  );
  const { people, links } = db.load();
  assert.equal(people.length, 3, "новый человек не должен сохраниться при откате");
  assert.equal(links.length, 2);
  assert.throws(() => db.commit({ addLinks: [{ p: "a", c: "a" }] }), (e) => e.code === "CYCLE");
});

test("повторная связь не дублируется", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({ upsertPeople: [person("a", "A"), person("b", "B")], addLinks: [{ p: "a", c: "b" }] });
  db.commit({ addLinks: [{ p: "a", c: "b" }] });
  assert.equal(db.load().links.length, 1);
});

test("удаление человека удаляет его связи", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({ upsertPeople: [person("a", "A"), person("b", "B"), person("c", "C")], addLinks: [{ p: "a", c: "b" }, { p: "b", c: "c" }] });
  db.commit({ removePeople: ["b"] });
  const { people, links } = db.load();
  assert.deepEqual(people.map((p) => p.id), ["a", "c"]);
  assert.equal(links.length, 0);
});

test("пустое ФИО и связь с несуществующим человеком отклоняются", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  assert.throws(() => db.commit({ upsertPeople: [person("a", "   ")] }), (e) => e.code === "INVALID");
  db.commit({ upsertPeople: [person("a", "A")] });
  assert.throws(() => db.commit({ addLinks: [{ p: "a", c: "ghost" }] }), (e) => e.code === "MISSING");
});

test("перемещение карточек сохраняется", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({ upsertPeople: [person("a", "A")] });
  db.move([{ id: "a", x: 123.5, y: -40 }]);
  const p = db.load().people[0];
  assert.equal(p.x, 123.5);
  assert.equal(p.y, -40);
});

test("удаление связи и переустановка связей человека", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({ upsertPeople: [person("a", "A"), person("b", "B")], addLinks: [{ p: "a", c: "b" }] });
  db.commit({ removeLinks: [{ p: "a", c: "b" }], addLinks: [{ p: "b", c: "a" }] });
  assert.deepEqual(db.load().links, [{ p: "b", c: "a" }]);
});

test("фото: сохранение, проверка формата, очистка неиспользуемых", () => {
  const dir = path.join(tmp(), "photos");
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  const name = photos.saveDataUrl(dir, png);
  assert.ok(photos.isValidName(name));
  assert.ok(fs.existsSync(path.join(dir, name)));
  assert.throws(() => photos.saveDataUrl(dir, "data:text/html;base64,PGI+"), /формат/);
  assert.equal(photos.resolvePath(dir, "../../etc/passwd"), null);
  const orphan = photos.saveDataUrl(dir, png);
  assert.equal(photos.cleanup(dir, new Set([name])), 1);
  assert.ok(!fs.existsSync(path.join(dir, orphan)));
  assert.ok(fs.existsSync(path.join(dir, name)));
});

test("дата смерти сохраняется, меняется и очищается", () => {
  const db = openDb(path.join(tmp(), "t.db"));
  db.commit({ upsertPeople: [person("a", "Иванов", { birth: "1950-01-02", death: "2019-11-04" })] });
  assert.equal(db.load().people[0].death, "2019-11-04");
  db.commit({ upsertPeople: [person("a", "Иванов", { birth: "1950-01-02", death: "" })] });
  assert.equal(db.load().people[0].death, "");
});

test("старая база без даты смерти (v1) открывается и получает новое поле", () => {
  const { DatabaseSync } = require("node:sqlite");
  const file = path.join(tmp(), "old.db");
  const old = new DatabaseSync(file);
  old.exec(`
    CREATE TABLE people (id TEXT PRIMARY KEY, full_name TEXT NOT NULL, birth_date TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '', photo TEXT, x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE relations (parent_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      child_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, PRIMARY KEY (parent_id, child_id), CHECK (parent_id <> child_id));
    INSERT INTO people (id, full_name, birth_date) VALUES ('a', 'Старый Человек', '1900-05-05');
    PRAGMA user_version = 1;`);
  old.close();
  const db = openDb(file);
  assert.deepEqual(db.load().people[0], { id: "a", name: "Старый Человек", birth: "1900-05-05", death: "", desc: "", photo: null, x: 0, y: 0 });
  db.close();
  assert.equal(openDb(file).load().people.length, 1); // повторное открытие не ломается
});
