import React, { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../../../shared/api/client.js";
import { advantages, backgroundRating, flaws, readBackgroundSubitems } from "../data.js";
import { VampirePanel } from "./VampireFields";
import { VampireHavenOptions } from "./VampireHavenOptions.jsx";

const types = [
  { type: "advantage", title: "Vantagens", id: "vampire-advantages-title", slots: advantages },
  { type: "flaw", title: "Defeitos", id: "vampire-flaws-title", slots: flaws },
];
const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
const idKey = key => `${key}-catalog-id`;
const subitemsKey = key => `${key}-catalog-subitems`;
const pointsLabel = value => value === 0 ? "Sem pontos" : value === 1 ? "1 ponto" : `${value} pontos`;
const typeLabel = type => type === "flaw" ? "Defeito" : "Vantagem";
const typePlural = type => type === "flaw" ? "Defeitos" : "Vantagens";
const entryName = entry => entry?.displayName || entry?.name || "";
const entryCategory = entry => entry?.displayCategory || entry?.category || "";
const entryText = entry => `${entryName(entry)} ${entry.name} ${entryCategory(entry)} ${entry.category} ${entry.originalText || ""}`;
const HAVEN_ID = "advantage-1-haven";
const baseOriginalText = entry => {
  const notes = entry?.rankNotes;
  if (!notes || !Object.keys(notes).length) return entry?.originalText || "";
  return String(entry.originalText || "").split("\n").filter(line => !/^\s*•{1,6}\s+/.test(line)).join("\n").trim();
};

function Dots({ value, label, empty = false }) {
  const count = value === 6 ? 6 : 5;
  return <span className="vampire-dots vampire-background-dots" role={empty ? undefined : "img"}
    aria-label={empty ? undefined : `${label}: ${pointsLabel(value)}`}>
    {Array.from({ length: count }, (_, index) => index + 1).map(point => <span key={point} className="vampire-dot" aria-hidden="true">
      <span className="check" data-checked={!empty && point <= value} />
    </span>)}
  </span>;
}

function Source({ entry }) {
  return <strong>{entry?.sourceBook || "Fonte não informada"}{entry?.page ? `, p. ${entry.page}` : ""}</strong>;
}

function EntryDetails({ entry }) {
  return <>
    <p><Source entry={entry} /></p>
    {entry.originalText && <p className="vampire-background-original-text">{entry.originalText}</p>}
    {entry.additionalSources?.length > 0 && <p>Também em: {entry.additionalSources.map(source =>
      `${source.sourceBook}${source.page ? `, p. ${source.page}` : ""}`).join(" · ")}</p>}
  </>;
}

export function VampireBackgroundsCatalog({ form, onChange, accountUid, onLoginRequired, disabled = false }) {
  const dialogRef = useRef(null);
  const requestVersion = useRef(0);
  const triggerRef = useRef(null);
  const [catalog, setCatalog] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selection, setSelection] = useState(null);
  const [search, setSearch] = useState("");
  const [customName, setCustomName] = useState("");
  const [customPoints, setCustomPoints] = useState(1);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (disabled) dialogRef.current?.close();
  }, [disabled]);

  async function loadCatalog() {
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest("/api/systems/vampiro/advantages-flaws", { sessionAccount: accountUid });
      if (version === requestVersion.current) setCatalog(Array.isArray(data.entries) ? data.entries : []);
    } catch (failure) {
      if (version !== requestVersion.current) return;
      setError(failure.message);
      if (failure.code === "LOGIN_REQUIRED") {
        onLoginRequired?.();
        dialogRef.current?.close();
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  function open(type, slotIndex, stage, trigger) {
    if (disabled) return;
    triggerRef.current = trigger || document.activeElement;
    setSelection({ type, slotIndex, stage });
    setStatus("");
    setSearch("");
    dialogRef.current?.showModal();
    if (!catalog && !loading) loadCatalog();
  }

  function close() {
    dialogRef.current?.close();
  }

  function commit(type, slotIndex, name, points, entry = null, nextSubitems) {
    if (disabled) return;
    const targetType = entry?.type || type;
    let targetIndex = slotIndex;
    if (targetType !== type) {
      const targetSlots = types.find(group => group.type === targetType).slots;
      targetIndex = targetSlots.findIndex(candidate => !form[candidate.name] && backgroundRating(form, candidate) === 0
        && readBackgroundSubitems(form, candidate).length === 0);
      if (targetIndex < 0) {
        setStatus(`Não há linha vazia em ${typePlural(targetType)} para salvar esta escolha.`);
        return;
      }
    }
    const slot = types.find(group => group.type === targetType).slots[targetIndex];
    const sameEntry = Boolean(entry?.id && form[idKey(slot.name)] === entry.id);
    const savedSubitems = Array.isArray(nextSubitems)
      ? nextSubitems
      : sameEntry ? readBackgroundSubitems(form, slot) : [];
    // Keep these writes together with the base fields so a selection is one undoable change.
    onChange(slot.name, name);
    slot.points.forEach((key, index) => onChange(key, index < points));
    if (slot.extraPoint && (points === 6 || form[slot.extraPoint])) onChange(slot.extraPoint, points === 6);
    onChange(idKey(slot.name), entry?.id || "");
    onChange(subitemsKey(slot.name), savedSubitems.length ? JSON.stringify(savedSubitems) : "");
    close();
  }

  function remove() {
    if (!selection) return;
    commit(selection.type, selection.slotIndex, "", 0);
  }

  function persistSubitems(slot, nextSubitems) {
    onChange(subitemsKey(slot.name), nextSubitems.length ? JSON.stringify(nextSubitems) : "");
  }

  function selectEntry(entry, pointValue) {
    if (!selection || disabled) return;
    if (!(entry.points || []).includes(pointValue)) return;
    commit(selection.type, selection.slotIndex, entryName(entry), pointValue, entry);
  }

  function saveHaven(points, items) {
    if (!selection) return;
    const entry = catalog?.find(candidate => candidate.id === HAVEN_ID);
    commit(selection.type, selection.slotIndex, entryName(entry) || "Haven", points, entry, items);
  }

  function startGroupOnly(entry) {
    const slot = types.find(group => group.type === selection.type).slots[selection.slotIndex];
    const sameParent = form[idKey(slot.name)] === entry.id;
    const hasMatchingChild = (catalog || []).some(child => child.parentId === entry.id
      && search && normalize(entryText(child)).includes(normalize(search)));
    setSelection({ ...selection, stage: "subitem-search", pendingParent: entry, preserveSubitems: sameParent });
    if (!hasMatchingChild || normalize(entry.name).includes(normalize(search))) setSearch("");
  }

  function chooseParent(entry) {
    if (!selection || disabled) return;
    if (entry.groupOnly) {
      startGroupOnly(entry);
      return;
    }
    if (entry.id === HAVEN_ID) {
      const slot = types.find(group => group.type === selection.type).slots[selection.slotIndex];
      const same = form[idKey(slot.name)] === entry.id;
      setSelection({ ...selection, stage: "haven", entry, preserveSubitems: same });
      return;
    }
    const costs = entry.points || [];
    if (costs.length > 1) setSelection({ ...selection, stage: "variable", entry });
    else if (costs.length === 1) selectEntry(entry, costs[0]);
  }

  function beginAddSubitem(parent) {
    const hasMatchingChild = (catalog || []).some(child => child.parentId === parent.id
      && search && normalize(entryText(child)).includes(normalize(search)));
    setSelection({ ...selection, stage: "subitem-search", pendingParent: parent, preserveSubitems: true, returnToCard: true });
    if (!hasMatchingChild) setSearch("");
  }

  function applySubitem(child, pointValue) {
    if (!selection || disabled || !(child.points || []).includes(pointValue)) return;
    const parent = selection.pendingParent;
    const slot = types.find(group => group.type === selection.type).slots[selection.slotIndex];
    const sameParent = form[idKey(slot.name)] === parent.id;
    const existing = selection.preserveSubitems && sameParent ? readBackgroundSubitems(form, slot) : [];
    const next = [...existing.filter(item => item.id !== child.id), {
      id: child.id, name: entryName(child), type: child.type, points: pointValue,
    }];
    if (parent.groupOnly && (!sameParent || backgroundRating(form, slot) !== 0)) {
      commit(selection.type, selection.slotIndex, parent.name, Number(parent.points?.[0] ?? 0), parent, next);
    } else {
      persistSubitems(slot, next);
      setSelection({ ...selection, stage: "card", pendingParent: null, returnToCard: false });
      setSearch("");
    }
  }

  function removeSubitem(itemId) {
    if (!selection || !activeSlot) return;
    const next = readBackgroundSubitems(form, activeSlot).filter(item => item.id !== itemId);
    if (activeEntry?.groupOnly && next.length === 0) {
      commit(selection.type, selection.slotIndex, "", 0, null, []);
      return;
    }
    persistSubitems(activeSlot, next);
  }

  function changeSubitemPoints(itemId, points) {
    if (!activeSlot) return;
    const next = readBackgroundSubitems(form, activeSlot).map(item => item.id === itemId ? { ...item, points } : item);
    persistSubitems(activeSlot, next);
  }

  function editCustom() {
    const slot = activeSlot;
    setCustomName(form[slot.name] || "");
    setCustomPoints(occupied ? Math.min(5, activeRating) : 1);
    setSelection({ ...selection, stage: "custom" });
  }

  const activeGroup = selection && types.find(group => group.type === selection.type);
  const activeSlot = activeGroup?.slots[selection?.slotIndex];
  const activeName = activeSlot && String(form[activeSlot.name] || "");
  const activeRating = activeSlot ? backgroundRating(form, activeSlot) : 0;
  const occupied = Boolean(activeName || activeRating);
  const activeEntry = activeSlot && catalog?.find(entry => entry.id === form[idKey(activeSlot.name)]);
  const activeSubitems = activeSlot ? readBackgroundSubitems(form, activeSlot) : [];
  const childrenByParent = useMemo(() => {
    const result = new Map();
    for (const entry of catalog || []) {
      if (!entry.parentId) continue;
      if (!result.has(entry.parentId)) result.set(entry.parentId, []);
      result.get(entry.parentId).push(entry);
    }
    for (const entry of catalog || []) {
      if (entry.groupOnly && entry.category === "Loresheet") {
        result.get(entry.id)?.sort((a, b) => a.points[0] - b.points[0]);
      }
    }
    return result;
  }, [catalog]);
  const matchesSearch = (entry, query) => !normalize(query) || normalize(entryText(entry)).includes(normalize(query));
  const activeCatalogId = activeSlot ? form[idKey(activeSlot.name)] : "";
  const visibleEntries = useMemo(() => (catalog || []).filter(entry => {
    if (entry.type !== selection?.type || entry.pickerCategory === "Visual") return false;
    // A legacy sheet may already have a child ID stored as its standalone choice.
    // Keep that exact entry available while editing the row; don't silently promote it.
    if (entry.parentId && entry.id !== activeCatalogId) return false;
    if (matchesSearch(entry, search)) return true;
    if (entry.parentId) return false;
    return (childrenByParent.get(entry.id) || []).some(child => matchesSearch(child, search));
  }), [catalog, selection?.type, search, childrenByParent, activeCatalogId]);
  const visualEntries = useMemo(() => (catalog || []).filter(entry => entry.pickerCategory === "Visual"), [catalog]);
  const visualMatches = visualEntries.length > 0
    && (!normalize(search) || visualEntries.some(entry => normalize(entryText(entry)).includes(normalize(search))));
  const listEntries = selection?.stage === "visual"
    ? visualEntries.filter(entry => matchesSearch(entry, search)) : visibleEntries;
  const visibleSubitems = useMemo(() => (childrenByParent.get(selection?.pendingParent?.id) || [])
    .filter(entry => matchesSearch(entry, search)), [childrenByParent, selection?.pendingParent?.id, search]);

  useEffect(() => {
    const stage = selection?.stage;
    const targets = { search: "input[type=search]", "subitem-search": "input[type=search]",
      custom: ".vampire-background-custom input", variable: ".vampire-background-variable button",
      "subitem-variable": ".vampire-background-variable button", haven: ".vampire-haven-rank input",
      visual: ".vampire-background-options button", card: ".vampire-dialog-icon" };
    if (!stage) return;
    dialogRef.current?.querySelector(targets[stage])?.focus();
  }, [selection?.stage]);

  function startSubitemChoice(entry) {
    const costs = entry.points || [];
    if (costs.length > 1) setSelection({ ...selection, stage: "subitem-variable", entry });
    else if (costs.length === 1) applySubitem(entry, costs[0]);
  }

  const stageTitle = selection && (selection.stage === "search"
    ? (selection.type === "advantage" ? "Escolher vantagem" : "Escolher defeito")
    : selection.stage === "custom" ? (occupied ? "Editar personalizado" : "Adicionar personalizado")
      : selection.stage === "variable" ? "Escolher pontuação"
        : selection.stage === "haven" ? "Configurar refúgio"
          : selection.stage === "visual" ? "Escolher Visual"
        : selection.stage === "subitem-search" ? `Escolher subopção de ${entryName(selection.pendingParent) || "antecedente"}`
          : selection.stage === "subitem-variable" ? `Pontuação: ${selection.entry?.name || "subopção"}`
            : activeName || "Linha sem nome");

  return <>
    {types.map(group => <VampirePanel key={group.type} title={group.title} id={group.id} className="vampire-background-list">
      {group.slots.map((slot, index) => {
        const name = String(form[slot.name] || "");
        const points = backgroundRating(form, slot);
        const saved = readBackgroundSubitems(form, slot);
        const childNames = saved.map(item => item.name).join(", ");
        const filled = Boolean(name || points || saved.length);
        const ratingLabel = points === 0 && saved.length > 0 ? "Pontuação nas subopções" : pointsLabel(points);
        const accessibleName = `${group.title}, linha ${index + 1}: ${name || "Sem nome"}, ${ratingLabel}${childNames ? `. Subopções: ${childNames}` : ""}. Abrir cartão`;
        return <div className="vampire-background" key={slot.name}>
          <button type="button" className="vampire-background-open"
            aria-label={filled ? accessibleName : `Escolher ${group.type === "advantage" ? "vantagem" : "defeito"} ${index + 1}`}
            aria-haspopup="dialog" title={filled ? `${name || "Sem nome"}${childNames ? ` — ${childNames}` : ""}` : undefined} disabled={disabled}
            onClick={event => open(group.type, index, filled ? "card" : "search", event.currentTarget)}>
            <span className="vampire-background-row-copy">
              <span className="vampire-background-name">{name}</span>
              {childNames && <span className="vampire-background-subitems-inline">{childNames}</span>}
            </span>
            <Dots value={points} label={name} empty={!filled || (points === 0 && saved.length > 0)} />
          </button>
        </div>;
      })}
    </VampirePanel>)}
    <dialog ref={dialogRef} className="vampire-discipline-dialog vampire-background-dialog" aria-labelledby="vampire-background-dialog-title"
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
      onClose={() => {
        requestVersion.current += 1;
        setSelection(null);
        setLoading(false);
        setSearch("");
        setError("");
        setCustomName("");
        setCustomPoints(1);
        const trigger = triggerRef.current;
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        triggerRef.current = null;
      }}>
      <header>
        <h2 id="vampire-background-dialog-title">{stageTitle}</h2>
        <button type="button" className="vampire-dialog-icon" aria-label="Fechar" onClick={close}>×</button>
      </header>
      {error && <p role="alert">{error} <button type="button" onClick={loadCatalog}>Tentar novamente</button></p>}
      {status && <p role="status">{status}</p>}
      {loading && <p aria-live="polite">Carregando catálogo…</p>}

      {selection?.stage === "card" && <section className="vampire-background-card">
        {activeRating === 0 ? <p className="vampire-background-no-points">{activeEntry?.groupOnly || activeSubitems.length ? "Pontuação nas subopções" : "Sem pontos"}</p>
          : <p><Dots value={activeRating} label={activeName} /></p>}
        {activeEntry ? <EntryDetails entry={activeEntry} />
          : !loading && <p>{form[idKey(activeSlot.name)] ? "Item do catálogo indisponível." : "Item personalizado ou de uma ficha anterior."}</p>}
        {activeSubitems.length > 0 && <section className="vampire-background-subitems" aria-label="Subopções selecionadas">
          <h3>Subopções</h3>
          {activeSubitems.map((item, index) => {
            const child = catalog?.find(entry => entry.id === item.id);
            const costs = child?.points || [];
            return <article className="vampire-background-subitem" key={`${item.id}-${index}`}>
              <header><h4>{item.name}</h4><span>{typeLabel(item.type)} · {pointsLabel(item.points)}</span></header>
              <p><Dots value={item.points} label={item.name} /></p>
              {child ? <EntryDetails entry={child} /> : <p>Opção salva na ficha anterior.</p>}
              <footer>
                {activeEntry?.id !== HAVEN_ID && costs.length > 1 && <label>Alterar pontos
                  <select value={item.points} onChange={event => changeSubitemPoints(item.id, Number(event.target.value))}>
                    {costs.map(value => <option key={value} value={value}>{pointsLabel(value)}</option>)}
                  </select>
                </label>}
                {activeEntry?.id !== HAVEN_ID && <button type="button" onClick={() => removeSubitem(item.id)}>Remover subopção</button>}
              </footer>
            </article>;
          })}
        </section>}
        <footer>
          <button type="button" onClick={() => { setSearch(""); setSelection({ ...selection, stage: "search" }); }}>Trocar</button>
          {activeEntry && activeEntry.id !== HAVEN_ID && (activeEntry.points || []).length > 1 && <label>Alterar pontos
            <select value={activeRating} onChange={event => commit(selection.type, selection.slotIndex,
              activeName, Number(event.target.value), activeEntry)}>
              {!activeEntry.points.includes(activeRating) && <option disabled value={activeRating}>{pointsLabel(activeRating)} (salvo)</option>}
              {activeEntry.points.map(point => <option key={point} value={point}>{Number(point) === 0 ? "Sem pontos" : point}</option>)}
            </select>
          </label>}
          {activeEntry?.id === HAVEN_ID && <button type="button" onClick={() => setSelection({ ...selection, stage: "haven", entry: activeEntry, preserveSubitems: true })}>Editar refúgio</button>}
          {activeEntry && activeEntry.id !== HAVEN_ID && (childrenByParent.get(activeEntry.id) || []).length > 0 && <button type="button" onClick={() => beginAddSubitem(activeEntry)}>Adicionar subopção</button>}
          <button type="button" onClick={remove}>Remover</button>
          {!activeEntry && !loading && <button type="button" onClick={editCustom}>Editar personalizado</button>}
        </footer>
      </section>}

      {selection?.stage === "haven" && <VampireHavenOptions
        entry={selection.entry}
        suboptions={childrenByParent.get(HAVEN_ID) || []}
        points={selection.preserveSubitems ? activeRating : 0}
        items={selection.preserveSubitems ? activeSubitems : []}
        onSave={saveHaven}
        onCancel={() => setSelection({ ...selection, stage: selection.preserveSubitems ? "card" : "search" })}
      />}

      {selection?.stage === "search" && <>
        <label className="vampire-background-search">Buscar por nome ou categoria
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} autoComplete="off" />
        </label>
        <div className="vampire-background-search-actions">
          {occupied && <button type="button" onClick={() => setSelection({ ...selection, stage: "card" })}>Voltar ao cartão</button>}
          <button type="button" onClick={editCustom}>Adicionar personalizado</button>
        </div>
        {(visibleEntries.length > 0 || visualMatches) ? <ul className="vampire-discipline-options vampire-background-options">
          {visualMatches && <li><button type="button" onClick={() => { setSearch(""); setSelection({ ...selection, stage: "visual" }); }}>
            <strong>Visual</strong><small>Mérito: Aparência · Escolha uma opção</small>
          </button></li>}
          {visibleEntries.map(entry => {
            const costs = entry.points || [];
            const childCount = childrenByParent.get(entry.id)?.length || 0;
            return <li key={entry.id}><button type="button" onClick={() => chooseParent(entry)}>
              <strong>{entryName(entry)}</strong><small>{entryCategory(entry)} · {entry.groupOnly ? "Escolha uma subopção" : costs.length === 1
                ? pointsLabel(costs[0]) : `${costs.join(" / ")} pontos`}</small>
              {entry.originalText && <span className="vampire-background-original-text">{entry.originalText}</span>}
              <small><Source entry={entry} /></small>
              {childCount > 0 && <small>{childCount} subopções disponíveis</small>}
            </button></li>;
          })}
        </ul> : !loading && !error && <p role="status">Nenhum resultado.</p>}
      </>}

      {selection?.stage === "visual" && <ul className="vampire-discipline-options vampire-background-options">
        {listEntries.map(entry => <li key={entry.id}><button type="button" onClick={() => chooseParent(entry)}>
          <strong>{entryName(entry)}</strong><small>Visual · {pointsLabel(entry.points?.[0] ?? 0)}</small><small>{typeLabel(entry.type)}</small>
          {entry.originalText && <span className="vampire-background-original-text">{entry.originalText}</span>}
          <small><Source entry={entry} /></small>
        </button></li>)}
        <li><button type="button" onClick={() => setSelection({ ...selection, stage: "search" })}>Voltar</button></li>
      </ul>}

      {selection?.stage === "variable" && <section className="vampire-background-variable vampire-background-ranks">
        <h3>{entryName(selection.entry)}</h3>
        {baseOriginalText(selection.entry) && <p className="vampire-background-original-text">{baseOriginalText(selection.entry)}</p>}
        <Source entry={selection.entry} />
        <div>{selection.entry.points.map(value => {
          const rank = Array.isArray(selection.entry.rankNotes) ? selection.entry.rankNotes.find(item => Number(item.points ?? item.rank) === Number(value)) : selection.entry.rankNotes?.[value];
          const note = typeof rank === "string" ? rank : rank?.originalText || rank?.text;
          return <button className="vampire-background-rank" key={value} type="button" onClick={() => selectEntry(selection.entry, value)}>
          <strong>{pointsLabel(value)}</strong>{note ? <span className="vampire-background-original-text">{note}</span> : null}
        </button>})}</div>
        <button type="button" onClick={() => setSelection({ ...selection, stage: "search", entry: null })}>Voltar</button>
      </section>}

      {selection?.stage === "subitem-search" && <>
        <label className="vampire-background-search">Buscar subopção
          <input type="search" value={search} onChange={event => setSearch(event.target.value)} autoComplete="off" />
        </label>
        {visibleSubitems.length > 0 ? <ul className="vampire-discipline-options vampire-background-options">
          {visibleSubitems.map(entry => <li key={entry.id}><button type="button" onClick={() => startSubitemChoice(entry)}>
            <strong>{entryName(entry)}</strong><small>{typeLabel(entry.type)} · {(entry.points || []).length === 1
              ? pointsLabel(entry.points[0]) : `${(entry.points || []).join(" / ")} pontos`}</small>
            {entry.originalText && <span className="vampire-background-original-text">{entry.originalText}</span>}
            <small><Source entry={entry} /></small>
          </button></li>)}
        </ul> : !loading && !error && <p role="status">Nenhuma subopção encontrada para este antecedente.</p>}
        <div className="vampire-background-search-actions">
          <button type="button" onClick={() => {
            setSearch("");
            setSelection({ ...selection, stage: selection.returnToCard ? "card" : "search", pendingParent: null });
          }}>Cancelar</button>
        </div>
      </>}

      {selection?.stage === "subitem-variable" && <section className="vampire-background-variable">
        <h3>{entryName(selection.entry)}</h3>
        {selection.entry.originalText && <p className="vampire-background-original-text">{selection.entry.originalText}</p>}
        <Source entry={selection.entry} />
        <div>{(selection.entry.points || []).map(value => <button key={value} type="button" onClick={() => applySubitem(selection.entry, value)}>
          {pointsLabel(value)}
        </button>)}</div>
        <button type="button" onClick={() => setSelection({ ...selection, stage: "subitem-search", entry: null })}>Voltar</button>
      </section>}

      {selection?.stage === "custom" && <form className="vampire-background-custom" onSubmit={event => {
        event.preventDefault();
        if (customName.trim()) commit(selection.type, selection.slotIndex, customName.trim(), Math.max(0, Math.min(5, Number(customPoints) || 0)));
      }}>
        <label>Nome<input value={customName} maxLength={120} onChange={event => setCustomName(event.target.value)} /></label>
        <label>Pontos<select value={customPoints} onChange={event => setCustomPoints(Number(event.target.value))}>
          {[0, 1, 2, 3, 4, 5].map(point => <option key={point} value={point}>{point || "Sem pontos"}</option>)}
        </select></label>
        <button type="submit" disabled={!customName.trim()}>Salvar personalizado</button>
        <button type="button" onClick={() => setSelection({ ...selection, stage: occupied ? "card" : "search" })}>Cancelar</button>
      </form>}
    </dialog>
  </>;
}
