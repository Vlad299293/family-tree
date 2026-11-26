import React, { useEffect, useRef, useState } from "react";
import { Button, Glass, Input } from "glisse";
import Picker from "./Picker.jsx";
import { api, fileToDataUrl } from "../api/index.js";

export default function Editor({ person, people, parents0, children0, onSave, onDelete, onClose, onError }) {
  const isNew = !person;
  const [name, setName] = useState(person?.name || "");
  const [birth, setBirth] = useState(person?.birth || "");
  const [death, setDeath] = useState(person?.death || "");
  const [desc, setDesc] = useState(person?.desc || "");
  const [photo, setPhoto] = useState(person?.photo || null);
  const [parents, setParents] = useState(parents0);
  const [children, setChildren] = useState(children0);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pickFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      setBusy(true);
      const dataUrl = await fileToDataUrl(f);
      const r = await api.savePhoto(dataUrl);
      if (!r.ok) throw new Error(r.message);
      setPhoto(r.url);
    } catch (err) {
      onError(err.message || "Не удалось загрузить фото");
    } finally {
      setBusy(false);
    }
  };

  const badDates = !!(birth && death && death < birth);
  const selfId = person?.id;
  const exParents = new Set([selfId, ...children.filter((c) => c.id).map((c) => c.id)]);
  const exChildren = new Set([selfId, ...parents.filter((c) => c.id).map((c) => c.id)]);

  return (
    // Колесо мыши над формой листает форму и не доходит до холста (масштаб не меняется)
    <Glass className="panel" onWheel={(e) => e.stopPropagation()}>
      <div className="panel-head">
        <h2>{isNew ? "Новый человек" : "Карточка"}</h2>
        <Button aria-label="Закрыть" icon={<span style={{ fontSize: 20, lineHeight: 1 }}>×</span>} onClick={onClose} />
      </div>

      <div className="panel-body">
        <div className="field">
          <label>Фото</label>
          <div className="photo-row">
            <button type="button" className={"photo-tile" + (photo ? " has" : "")} onClick={() => fileRef.current.click()} aria-label="Выбрать фото">
              {photo ? <img src={photo} alt="" /> : <span>+</span>}
            </button>
            <div className="photo-actions">
              <Button disabled={busy} onClick={() => fileRef.current.click()}>
                {photo ? "Заменить" : "Загрузить"}
              </Button>
              {photo && (
                <Button tint="#ff6b6b" onClick={() => setPhoto(null)}>
                  Убрать
                </Button>
              )}
              <small>Необязательно. Без фото карточка станет компактной.</small>
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden onChange={pickFile} />
          </div>
        </div>

        <div className="field">
          <label>ФИО</label>
          <Input value={name} placeholder="Фамилия Имя Отчество" onValueChange={setName} maxLength={200} autoFocus={isNew} />
        </div>

        <div className="field">
          <label>Дата рождения</label>
          <Input type="date" value={birth} onValueChange={setBirth} max="9999-12-31" />
        </div>

        <div className="field">
          <label>Дата смерти</label>
          <Input type="date" value={death} onValueChange={setDeath} min={birth || undefined} max="9999-12-31" />
          {badDates ? (
            <small className="warn">Дата смерти раньше даты рождения</small>
          ) : (
            <small className="hintline">Необязательно. Если не указана — на карточке только дата рождения.</small>
          )}
        </div>

        <Picker label="Родители" hint="Начните вводить ФИО" value={parents} onChange={setParents} people={people} exclude={exParents} />
        <Picker label="Дети" hint="Начните вводить ФИО" value={children} onChange={setChildren} people={people} exclude={exChildren} />

        <div className="field">
          <label>Описание</label>
          <textarea className="area" rows={4} maxLength={5000} value={desc} placeholder="Профессия, где жил(а), интересные факты…" onChange={(e) => setDesc(e.target.value)} />
        </div>
      </div>

      <div className="panel-foot">
        {!isNew &&
          (confirmDel ? (
            <Button destructive variant="filled" onClick={() => onDelete(person.id)}>
              Точно удалить
            </Button>
          ) : (
            <Button destructive onClick={() => setConfirmDel(true)}>
              Удалить
            </Button>
          ))}
        <span style={{ flex: 1 }} />
        <Button onClick={onClose}>Отмена</Button>
        <Button variant="filled" disabled={!name.trim() || busy || badDates} onClick={() => onSave({ name: name.trim(), birth, death, desc, photo, parents, children })}>
          Сохранить
        </Button>
      </div>
    </Glass>
  );
}
