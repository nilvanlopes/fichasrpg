import React, { useMemo, useState } from "react";
import "./VampireHavenOptions.css";

const sourceLabel = item => `${item?.sourceBook || "Fonte não informada"}${item?.page ? `, p. ${item.page}` : ""}`;
const sortedPoints = points => [...new Set((Array.isArray(points) ? points : []).map(Number)
  .filter(point => Number.isInteger(point) && point >= 0 && point <= 5))].sort((a, b) => a - b);

function DotChoices({ item, value, onChange }) {
  const costs = sortedPoints(item.points);
  const max = costs.at(-1) ?? 0;
  return <div className="vampire-haven-dots" role="group" aria-label={`${item.displayName || item.name}: pontos`}>
    {Array.from({ length: max }, (_, index) => index + 1).map(point => (
      <button key={point} type="button" className="vampire-haven-dot" aria-label={`${point} ${point === 1 ? "ponto" : "pontos"}`}
        aria-pressed={value === point} disabled={!costs.includes(point)} onClick={() => onChange(value === point ? 0 : point)}>
        <span aria-hidden="true" className={point <= value ? "is-filled" : ""} />
      </button>
    ))}
    <span className="vampire-haven-dot-value" aria-live="polite">{value}</span>
  </div>;
}

function ChildOption({ item, selected, onChange, onRemove }) {
  const costs = sortedPoints(item.points);
  const fixed = costs.length === 1;
  const perDot = Boolean(item.perDot);
  const value = Number(selected || 0);
  const title = item.displayName || item.name || "Opção sem nome";
  return <article className={`vampire-haven-option${value ? " is-selected" : ""}`}>
    <div className="vampire-haven-option-copy">
      <h4>{title}{fixed && <span className="vampire-haven-cost">{costs[0]} {costs[0] === 1 ? "ponto" : "pontos"}</span>}</h4>
      {item.originalText && <p className="vampire-haven-original">{item.originalText}</p>}
      <p className="vampire-haven-source">{sourceLabel(item)}</p>
    </div>
    <div className="vampire-haven-control">
      {perDot && Array.isArray(item.points) ? <DotChoices item={item} value={value} onChange={onChange} /> : fixed ? (
        <button type="button" className="vampire-haven-toggle" aria-pressed={Boolean(value)}
          onClick={() => onChange(value ? 0 : costs[0])}>{value ? "Selecionado" : "Selecionar"}</button>
      ) : Array.isArray(item.points) ? <div className="vampire-haven-cost-choices" role="group" aria-label={`Custo de ${title}`}>
        {costs.map(cost => <button key={cost} type="button" aria-pressed={value === cost}
          onClick={() => onChange(value === cost ? 0 : cost)}>{cost} {cost === 1 ? "ponto" : "pontos"}</button>)}
      </div> : <span className="vampire-haven-saved-cost">{value} {value === 1 ? "ponto" : "pontos"}</span>}
      {!Array.isArray(item.points) && <button type="button" className="vampire-haven-remove" onClick={onRemove}>Remover</button>}
    </div>
  </article>;
}

export function VampireHavenOptions({ entry, suboptions = [], points, items = [], onSave, onCancel }) {
  const [parentPoints, setParentPoints] = useState(Number(points) || 0);
  const [choices, setChoices] = useState(() => new Map((items || []).map(item => [item.id, { ...item }])));

  const options = useMemo(() => {
    const known = new Map((suboptions || []).map(item => [item.id, item]));
    // Keep a saved snapshot visible if its catalog record has disappeared.
    for (const saved of choices.values()) if (!known.has(saved.id)) known.set(saved.id, saved);
    return [...known.values()];
  }, [suboptions, choices]);
  const groups = [
    { type: "advantage", title: "Qualidades de Refúgio" },
    { type: "flaw", title: "Defeitos de Refúgio" },
  ];

  function changeChoice(item, value) {
    setChoices(previous => {
      const next = new Map(previous);
      if (!value) next.delete(item.id);
      else next.set(item.id, { id: item.id, name: item.displayName || item.name || "Opção sem nome", type: item.type, points: value });
      return next;
    });
  }

  function save() {
    onSave?.(parentPoints, [...choices.values()].map(item => ({
      id: item.id, name: item.name || item.displayName || "Opção sem nome", type: item.type, points: Number(item.points),
    })));
  }

  const allowedParentPoints = sortedPoints(entry?.points);
  return <div className="vampire-haven-options">
    <section className="vampire-haven-ranks" aria-labelledby="vampire-haven-ranks-title">
      <h3 id="vampire-haven-ranks-title">Refúgio base</h3>
      {allowedParentPoints.map(rank => <label className="vampire-haven-rank" key={rank}>
        <input type="radio" name="vampire-haven-rank" value={rank} checked={parentPoints === rank}
          onChange={() => setParentPoints(rank)} />
        <span className="vampire-haven-rank-cost">{rank} {rank === 1 ? "ponto" : "pontos"}</span>
        <span className="vampire-haven-rank-text">{entry?.rankNotes?.[rank]}</span>
      </label>)}
      <p className="vampire-haven-source">{sourceLabel(entry)}</p>
    </section>

    {groups.map(group => {
      const list = options.filter(item => item.type === group.type);
      if (!list.length) return null;
      return <section className="vampire-haven-group" key={group.type} aria-labelledby={`vampire-haven-${group.type}-title`}>
        <h3 id={`vampire-haven-${group.type}-title`}>{group.title}</h3>
        {list.map(item => <ChildOption key={item.id} item={item} selected={choices.get(item.id)?.points}
          onChange={value => changeChoice(item, value)} onRemove={() => changeChoice(item, 0)} />)}
      </section>;
    })}

    <div className="vampire-haven-actions">
      <button type="button" className="vampire-haven-cancel" onClick={onCancel}>Cancelar</button>
      <button type="button" className="vampire-haven-save" onClick={save} disabled={!allowedParentPoints.includes(parentPoints)}>Salvar refúgio</button>
    </div>
  </div>;
}
