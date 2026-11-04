import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

const ruleSections = [
  ["amalgam", "Amálgama"], ["prerequisite", "Pré-requisito"], ["cost", "Custo"],
  ["activationCost", "Custo de ativação"], ["dicePool", "Parada de dados (Dice Pools)"],
  ["ingredients", "Ingredientes"], ["system", "Sistema (System)"], ["duration", "Duração"],
  ["athanorCorporis", "Athanor Corporis"], ["calcinatio", "Calcinatio"],
];

export function VampirePowerCard({ anchor, name, discipline, power, alchemy, rite, legacy, loading, error, onRetry, onClose, onReplace, onRemove, onMethod }) {
  const cardRef = useRef(null);
  const [editionIndex, setEditionIndex] = useState(0);
  useEffect(() => setEditionIndex(0), [power]);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card.matches(":popover-open")) card.showPopover();
    const bounds = card.getBoundingClientRect();
    const left = Math.max(8, Math.min(anchor.x + 4, window.innerWidth - bounds.width - 8));
    const top = Math.max(8, Math.min(anchor.y + 4, window.innerHeight - bounds.height - 8));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }, [anchor, power, loading, error]);

  useEffect(() => {
    cardRef.current.querySelector(".vampire-power-card-content").focus({ preventScroll: true });
    const dismiss = () => onClose();
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("resize", dismiss);
    };
  }, [onClose]);

  const sourceReference = power?.details?.sourceReference?.trim();
  const sourceBook = power?.details?.sourceBook?.trim()
    || (sourceReference && !/^\d+(?:\.\d+)?$/.test(sourceReference) ? sourceReference : "Livro não informado");
  const sourcePage = power?.details?.sourcePage?.trim();
  const editions = Array.isArray(power?.details?.editions) ? power.details.editions
    : power?.details?.editions && typeof power.details.editions === "object"
      ? Object.entries(power.details.editions).map(([edition, value]) => ({ edition,
        ...(value && typeof value === "object" ? value : { description: String(value) }) })) : [];
  const edition = editionIndex > 0 ? editions[editionIndex - 1] : null;
  const displayed = edition && typeof edition === "object" ? edition : power;
  const displayedReference = displayed?.details?.sourceReference?.trim();
  const displayedBook = displayed?.details?.sourceBook?.trim()
    || (displayedReference && !/^\d+(?:\.\d+)?$/.test(displayedReference) ? displayedReference : edition ? "Livro não informado" : sourceBook);
  const displayedPage = displayed?.details?.sourcePage?.trim() || (edition ? "" : sourcePage);

  return (
    <div ref={cardRef} popover="auto" className="vampire-power-card" role="dialog" tabIndex={-1}
      aria-labelledby="vampire-power-card-title" onBeforeToggle={event => {
        if (event.newState === "closed") onClose();
      }} onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); onClose(true); }
      }}>
      <header>
        <div>
          <h3 id="vampire-power-card-title">{displayed?.name || name}</h3>
          <p>{discipline}{rite ? ` · ${rite.label} · Nível ${rite.level}` : displayed
            ? ` · Nível ${alchemy?.copied ? displayed.level + 1 : displayed.level}` : ""}</p>
        </div>
        <button type="button" aria-label="Fechar detalhes do poder" onClick={() => onClose(true)}>×</button>
      </header>
      <div className="vampire-power-card-content" role="region" aria-label="Regras do poder" tabIndex={0} aria-busy={loading}>
        {loading && <p role="status">Carregando poder…</p>}
        {error && <div role="alert"><p>{error}</p><button type="button" onClick={onRetry}>Tentar novamente</button></div>}
        {!loading && !error && !power && <p>Não há detalhes cadastrados para este poder.</p>}
        {legacy && <p className="vampire-power-legacy" role="note">Poder legado: este nome foi preservado na ficha e não está disponível para novas seleções.</p>}
        {alchemy && <div className="vampire-formula-info">
          {alchemy.copied && <>
            <p className="vampire-formula-badge">Copied via Thin-Blood Alchemy</p>
            <p>Disciplina de origem: {alchemy.source}{power ? ` · Nível ${power.level}` : ""}</p>
            <p>Use a graduação de Thin-Blood Alchemy no lugar da disciplina de origem para esta fórmula.</p>
          </>}
          <p><strong>Método de destilação:</strong> {alchemy.method || "Não informado"}</p>
        </div>}
        {power && <>
          {power.details?.edition && <p className="vampire-power-edition">Edição atual: {power.details.edition}</p>}
          {displayed.description && <p className="vampire-power-text">{displayed.description}</p>}
          {editions.length > 0 && <label className="vampire-power-edition-picker">Edição do conteúdo
            <select value={editionIndex} onChange={event => setEditionIndex(Number(event.target.value))}>
              <option value={0}>{sourceBook} · Nível {power.level}</option>
              {editions.map((item, index) => <option key={index + 1} value={index + 1}>
                {typeof item === "object" ? `${item.details?.sourceBook || item.edition || item.name || `Edição ${index + 1}`} · Nível ${item.level ?? "?"}` : String(item)}
              </option>)}
            </select>
          </label>}
          <dl>
            {ruleSections.filter(([key]) => displayed.details?.[key]).map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd className="vampire-power-text">{displayed.details[key]}</dd>
              </div>
            ))}
            <div>
              <dt>Fonte</dt>
              <dd>{displayedBook}<br />{displayedPage ? `p. ${displayedPage}` : "Página não informada"}</dd>
            </div>
          </dl>
        </>}
      </div>
      <footer>
        {onReplace && <button type="button" onClick={onReplace}>Trocar poder</button>}
        {onMethod && <button type="button" onClick={onMethod}>{alchemy?.method ? "Alterar método" : "Definir método"}</button>}
        {onRemove && <button type="button" onClick={onRemove}>{rite ? `Remover ${rite.label.toLowerCase()}` : "Remover poder"}</button>}
      </footer>
    </div>
  );
}
