import React, { useRef } from "react";
import { bloodFields, pointFields, trackFields } from "../data.js";
import { calculateVampireExperience } from "../experience.js";
import { DotRating, StateTrack, VampireField, VampirePanel } from "./VampireFields";
import { VampireBackgroundsCatalog } from "./VampireBackgroundsCatalog";

export function VampireBlood({ form, onChange }) {
  return (
    <VampirePanel title="Sangue e humanidade" id="vampire-blood-title" className="vampire-blood">
      <div className="vampire-grid">
        <VampireField name="ressonancia" label="Ressonância" form={form} onChange={onChange} />
        <StateTrack fields={trackFields(21, 5)} label="Fome" kind="hunger" form={form} onChange={onChange} />
        <StateTrack fields={trackFields(26, 10)} label="Humanidade" kind="humanity" form={form} onChange={onChange} />
      </div>
    </VampirePanel>
  );
}

function VampireExperience({ form, onChange }) {
  const dialogRef = useRef(null);
  const { total, profile, groups, warnings } = calculateVampireExperience(form);
  return (
    <div className="vampire-experience">
      <VampireField name="et" label="Experiência Total" form={form} onChange={onChange} numeric />
      <div className="vampire-field">
        <span id="vampire-experience-spent">Experiência Gasta</span>
        <button type="button" className="vampire-experience-trigger" aria-haspopup="dialog"
          aria-labelledby="vampire-experience-spent vampire-experience-value"
          onClick={() => dialogRef.current?.showModal()}>
          <span id="vampire-experience-value">{total} XP</span>
          <span aria-hidden="true">▤</span>
        </button>
      </div>
      <dialog ref={dialogRef} className="vampire-discipline-dialog vampire-experience-dialog"
        aria-labelledby="vampire-experience-title">
        <header>
          <h2 id="vampire-experience-title">Distribuição de experiência</h2>
          <button type="button" className="vampire-dialog-icon" aria-label="Fechar distribuição de experiência"
            onClick={() => dialogRef.current?.close()}>×</button>
        </header>
        <p>Criação inferida: <strong>{profile}</strong>. Entre as distribuições compatíveis, vale a de menor custo.</p>
        {warnings.map(warning => <p key={warning} className="vampire-experience-note">{warning}</p>)}
        {groups.map(group => (
          <details key={group.label} open={group.points !== 0}>
            <summary>
              <span>{group.label}</span>
              <strong>{group.points} XP</strong>
            </summary>
            {group.entries.length ? (
              <ul>{group.entries.map((entry, index) => (
                <li key={`${entry.label}-${index}`}>
                  <span>{entry.label}{entry.detail && <small>{entry.detail}</small>}</span>
                  <strong>{entry.points} XP</strong>
                </li>
              ))}</ul>
            ) : <p>Sem compras estimadas nesta categoria.</p>}
          </details>
        ))}
        <label className="vampire-experience-credit">
          <span>XP da diablerie aplicado</span>
          <input type="number" min="0" step="1" value={form["vampire-diablerie-xp"] ?? ""}
            placeholder="0" aria-describedby="vampire-experience-credit-description"
            onChange={event => onChange("vampire-diablerie-xp", event.target.value, { typing: true })} />
        </label>
        <small id="vampire-experience-credit-description">
          Informe o XP de diablerie efetivamente usado para comprar disciplinas da vítima ou Potência de Sangue.
        </small>
        <p className="vampire-experience-total"><span>XP gasto calculado</span><strong>{total} XP</strong></p>
      </dialog>
    </div>
  );
}

function VampirePotency({ form, onChange }) {
  return (
    <section className="vampire-potency" aria-labelledby="vampire-potency-title">
      <div className="vampire-blood-potency">
        <h2 id="vampire-potency-title">Potência de Sangue</h2>
        <DotRating fields={pointFields(336, 10)} label="Potência de Sangue" form={form} onChange={onChange} />
      </div>
      <div className="vampire-blood-effects">
        {bloodFields.map(([name, label]) => <VampireField key={name} name={name} label={label} form={form} onChange={onChange} />)}
      </div>
      <VampireExperience form={form} onChange={onChange} />
    </section>
  );
}

export function VampireBackgrounds(props) {
  return (
    <div className="vampire-grid vampire-backgrounds">
      <VampireBackgroundsCatalog {...props} />
      <VampirePotency {...props} />
    </div>
  );
}
