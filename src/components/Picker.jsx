import React, { useState } from "react";
import { Input } from "glisse";

const norm = (s) => s.toLowerCase().replace(/ё/g, "е").trim();

// Поле «родители»/«дети»: подсказывает существующих людей по ФИО или создаёт нового.
// value: массив { id } (существующий) или { name } (будет создан).
export default function Picker({ label, hint, value, onChange, people, exclude }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const nameOf = (it) => (it.id ? people.find((p) => p.id === it.id)?.name || "?" : it.name);

  const taken = new Set(value.filter((v) => v.id).map((v) => v.id));
  const nq = norm(q);
  const matches = nq
    ? people.filter((p) => !exclude.has(p.id) && !taken.has(p.id) && norm(p.name).includes(nq)).slice(0, 5)
    : [];
  const exact = people.some((p) => norm(p.name) === nq) || value.some((v) => v.name && norm(v.name) === nq);

  const add = (it) => {
    onChange([...value, it]);
    setQ("");
    setOpen(false);
  };
  const onKey = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (matches[0]) add({ id: matches[0].id });
    else if (nq && !exact) add({ name: q.trim() });
  };

  return (
    <div className="field">
      <label>{label}</label>
      {value.length > 0 && (
        <div className="chips">
          {value.map((it, i) => (
            <span className={"chip" + (it.id ? "" : " chip-new")} key={(it.id || it.name) + i}>
              {nameOf(it)}
              {!it.id && <em>новый</em>}
              <button type="button" aria-label="Убрать" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="picker" onKeyDown={onKey}>
        <Input
          value={q}
          placeholder={hint}
          onValueChange={(v) => {
            setQ(v);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
        {open && nq && (matches.length > 0 || !exact) && (
          <div className="dropdown">
            {matches.map((p) => (
              <button type="button" key={p.id} onMouseDown={(e) => e.preventDefault()} onClick={() => add({ id: p.id })}>
                {p.photo ? <img src={p.photo} alt="" /> : <span className="dot" />}
                <span>{p.name}</span>
                <small>{p.birth ? p.birth.slice(0, 4) + (p.death ? "–" + p.death.slice(0, 4) : "") : ""}</small>
              </button>
            ))}
            {!exact && (
              <button type="button" className="create" onMouseDown={(e) => e.preventDefault()} onClick={() => add({ name: q.trim() })}>
                <span className="plus">+</span>
                <span>Создать «{q.trim()}»</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
