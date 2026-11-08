import { attributes, advantages, backgroundRating, disciplines, pointFields, readBackgroundSubitems, skills } from "./data.js";
import { disciplineId, getClanRules, getPredatorRules } from "./experienceRules.js";
import { normalizeName } from "./thinBloodAlchemy.js";
import { readRites, riteKind, riteKinds } from "./rites.js";

const attributeProfile = [4, 3, 3, 3, 2, 2, 2, 2, 1];
const skillProfiles = {
  Equilibrado: [3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1],
  Especialista: [4, 3, 3, 3, 2, 2, 2, 1, 1, 1],
  Generalista: [3, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
};
const freeSpecialtySkills = new Set(["erudicao", "oficios", "performance", "ciencia"]);

function rating(form, fields) {
  return fields.findLastIndex(field => Boolean(form[field])) + 1;
}

function advancement(level, initial, multiplier) {
  const base = Math.min(initial, level);
  return (level * (level + 1) - base * (base + 1)) / 2 * multiplier;
}

function group(label, entries) {
  return { label, entries, points: entries.reduce((total, entry) => total + entry.points, 0) };
}

function rankedTraits(traits, baseline, multiplier) {
  // Assign the largest allowances to the largest current values. At equal levels
  // the allocation can identify the purchase and cost, but not the exact trait.
  return traits.flatMap(({ label, level }, index) => {
    const initial = baseline[index] || 0;
    const points = advancement(level, initial, multiplier);
    if (!points) return [];
    const tied = traits.filter(trait => trait.level === level);
    const ambiguous = tied.some(trait => (baseline[traits.indexOf(trait)] || 0) !== initial);
    return [{
      label: ambiguous ? tied.map(trait => trait.label).join(" / ") : label,
      detail: `${initial} → ${level}${ambiguous ? " · uma das opções" : ""}`,
      points,
    }];
  });
}

function specialtiesXP(form, skillRatings, predator) {
  const extra = skillRatings.flatMap(({ key, label, level }) => {
    const names = String(form[key] ?? "").split(/[,;\n]+/).map(name => name.trim()).filter(Boolean);
    const unique = [...new Map(names.map(name => [normalizeName(name), name])).values()];
    return unique.map((name, index) => ({
      label: name, skill: label, key, level, included: level > 0 && index === 0 && freeSpecialtySkills.has(key),
    }));
  });
  const matchesPredator = entry => entry.level > 0 && predator?.specialties.some(([key, aliases]) =>
    key === entry.key && aliases.some(alias => normalizeName(alias) === normalizeName(entry.label)));
  const predatorChoice = extra.find(entry => !entry.included && matchesPredator(entry))
    ?? extra.find(matchesPredator);
  if (predatorChoice) predatorChoice.included = true;
  const freeChoice = extra.find(entry => !entry.included && entry.level > 0);
  if (freeChoice) freeChoice.included = true;
  return extra.filter(entry => !entry.included)
    .map(({ label, skill }) => ({ label, detail: skill, points: 3 }));
}

const normalizedPower = value => normalizeName(value)
  .replace(/\bbiding\b/g, "binding")
  .replace(/\bwhere the shroud thins\b/g, "where the veil thins")
  .replace(/\s+/g, " ");

function riteKey(kind, rite) {
  return `${kind}:${String(rite.id ?? rite.name).trim().toLocaleLowerCase()}`;
}

function selectedPowers(form, fields) {
  return fields.filter(block => riteKind(form[block.name]) === "ceremony")
    .flatMap(({ powers = [] }) => powers.map(key => form[key]))
    .filter(value => typeof value === "string" && value.trim())
    .map(normalizedPower);
}

function ritesForForm(form, fields) {
  return fields.flatMap(block => {
    const kind = riteKind(form[block.name]);
    if (!kind) return [];
    return readRites(form, block).map(rite => ({ ...rite, kind }));
  });
}

function uniqueRites(rites) {
  return [...new Map(rites.map(rite => [riteKey(rite.kind, rite), rite])).values()];
}

function riteCosts(rites, disciplineInitial, powers) {
  const unique = uniqueRites(rites);
  const free = new Set();
  for (const kind of ["ritual", "ceremony"]) {
    const eligible = unique.find(rite => {
      if (rite.kind !== kind || rite.level !== 1 || rite.paid === true) return false;
      const requiredDiscipline = kind === "ritual" ? "blood-sorcery" : "oblivion";
      if ((disciplineInitial.get(requiredDiscipline) ?? 0) < 1) return false;
      if (kind === "ceremony" && (!rite.prerequisite || !powers.has(normalizedPower(rite.prerequisite)))) return false;
      return true;
    });
    if (eligible) free.add(riteKey(kind, eligible));
  }
  const entries = unique.map(rite => ({
    label: rite.name,
    detail: `Nível ${rite.level}${rite.prerequisite ? ` · requer ${rite.prerequisite}` : ""}`,
    points: free.has(riteKey(rite.kind, rite)) ? 0 : rite.level * 3,
    kind: rite.kind,
    rite,
  }));
  return entries;
}

function disciplineXP(form, clan, predator, warnings, fields) {
  const chosen = new Map();
  for (const { name, points } of disciplines) {
    const level = rating(form, points);
    if (!level) continue;
    const id = disciplineId(form[name]);
    if (!id || id === "thin-blood-alchemy") {
      warnings.push(id ? "Fórmulas de Alquimia de Sangue-Ralo ficam fora deste cálculo." :
        `Disciplina não reconhecida: ${form[name] || "sem nome"}.`);
      continue;
    }
    if (!chosen.has(id) || level > chosen.get(id).level) chosen.set(id, { label: form[name], level });
  }
  if (!clan) {
    if (chosen.size) warnings.push("Informe um clã reconhecido para calcular o custo das disciplinas.");
    const rites = uniqueRites(ritesForForm(form, fields));
    return {
      entries: [],
      rites: rites.map(rite => ({ label: rite.name, detail: `Nível ${rite.level}${rite.prerequisite ? ` · requer ${rite.prerequisite}` : ""}`, points: rite.level * 3, kind: rite.kind, rite })),
      chosen,
      powers: new Set(selectedPowers(form, fields)),
    };
  }

  const clanOptions = [...chosen.keys()].filter(id => clan.kind === "caitiff" || clan.disciplines.includes(id));
  const predatorOptions = (clan.kind === "thin-blood" ? [] : predator?.disciplines ?? []).filter(id => chosen.has(id));
  const multiplier = id => clan.kind === "caitiff" ? 6 : clan.disciplines.includes(id) ? 5 : 7;
  const rites = ritesForForm(form, fields);
  const powers = new Set(selectedPowers(form, fields));
  let best;
  for (const primary of [null, ...clanOptions]) {
    for (const secondary of [null, ...clanOptions.filter(id => id !== primary)]) {
      for (const hunt of [null, ...predatorOptions]) {
        const initialById = new Map();
        const candidate = [...chosen].map(([id, { label, level }]) => {
          const initial = Math.min(level, (id === primary ? 2 : 0) + (id === secondary ? 1 : 0) + (id === hunt ? 1 : 0));
          initialById.set(id, initial);
          const cost = multiplier(id);
          return { label, detail: `${initial} → ${level} · nível × ${cost}`, points: advancement(level, initial, cost) };
        });
        const riteResult = riteCosts(rites, initialById, powers);
        const disciplineTotal = candidate.reduce((sum, entry) => sum + entry.points, 0);
        const riteTotal = riteResult.reduce((sum, entry) => sum + entry.points, 0);
        const total = disciplineTotal + riteTotal;
        if (!best || total < best.total) best = { total, entries: candidate, hunt, rites: riteResult };
      }
    }
  }
  if (best.hunt) warnings.push(`Ponto do predador inferido em ${chosen.get(best.hunt).label}.`);
  return { entries: best.entries, rites: best.rites, chosen, powers };
}

export function calculateVampireExperience(form = {}) {
  const warnings = [];
  const clan = getClanRules(form.cla);
  const predator = getPredatorRules(form.predador, form.cla);
  if (typeof form.predador === "string" && form.predador.trim() && !predator) {
    warnings.push("Tipo de predador não reconhecido. Seus benefícios ainda não foram descontados.");
  }

  const attributeRatings = attributes.flatMap(({ traits }) => traits.map(([label, start]) =>
    ({ label, level: rating(form, pointFields(start)) }))).sort((a, b) => b.level - a.level);
  const skillRatings = skills.flatMap(({ traits }) => traits.map(([label, key, start]) =>
    ({ label, key, level: rating(form, pointFields(start)) }))).sort((a, b) => b.level - a.level);

  const [profile] = Object.entries(skillProfiles).map(([name, baseline]) => ({
    name,
    group: group("Habilidades", rankedTraits(skillRatings, baseline, 3)),
    missing: baseline.reduce((sum, level, index) => sum + Math.max(0, level - skillRatings[index].level), 0),
  })).sort((a, b) => a.group.points - b.group.points || a.missing - b.missing);
  if (profile.missing && skillRatings.some(skill => skill.level)) {
    warnings.push("Alguns pontos do pacote inicial inferido não aparecem nas habilidades da ficha.");
  }

  const currentAdvantages = advantages.reduce((sum, slot) => {
    const subitemPoints = readBackgroundSubitems(form, slot)
      .reduce((points, item) => points + (item.type === "advantage" ? item.points : 0), 0);
    return sum + backgroundRating(form, slot) + subitemPoints;
  }, 0);
  const freeAdvantages = 7 + (predator?.advantages ?? 0);
  const advantageCost = Math.max(0, currentAdvantages - freeAdvantages) * 3;
  const generation = Number.parseInt(form.geracao, 10);
  const initialPotency = (clan?.kind === "thin-blood" ? 0 : generation === 10 || generation === 11 ? 2 : 1)
    + (predator?.potency ?? 0);
  const potency = rating(form, pointFields(336, 10));
  const potencyCost = advancement(potency, initialPotency, 10);
  const disciplineResult = disciplineXP(form, clan, predator, warnings, disciplines);
  const disciplineGroup = group("Disciplinas", disciplineResult.entries);
  const riteGroups = [];
  for (const kind of ["ritual", "ceremony"]) {
    const rites = disciplineResult.rites.filter(entry => entry.kind === kind);
    if (!rites.length) continue;
    const kindLabel = riteKinds[kind].label;
    riteGroups.push(group(kindLabel, rites));
    const free = rites.find(entry => entry.points === 0);
    if (free) warnings.push(`${riteKinds[kind].singular} nível 1 inicial inferido como gratuito: ${free.label}.`);
    const discipline = kind === "ritual" ? "blood-sorcery" : "oblivion";
    const finalLevel = disciplineResult.chosen.get(discipline)?.level ?? 0;
    for (const entry of rites) {
      if (entry.rite.level > finalLevel) {
        warnings.push(`${entry.label}: graduação insuficiente em ${kind === "ritual" ? "Feitiçaria de Sangue" : "Oblivion"} (nível ${finalLevel}; requer ${entry.rite.level}).`);
      }
      if (kind === "ceremony" && (!entry.rite.prerequisite ||
          !disciplineResult.powers.has(normalizedPower(entry.rite.prerequisite)))) {
        warnings.push(entry.rite.prerequisite
          ? `${entry.label}: poder pré-requisito ausente (${entry.rite.prerequisite}).`
          : `${entry.label}: pré-requisito não informado; não foi possível confirmar o poder necessário.`);
      }
    }
  }
  const rawCredit = Number(form["vampire-diablerie-xp"]);
  const requestedCredit = Number.isSafeInteger(rawCredit) && rawCredit > 0 ? rawCredit : 0;
  const credit = Math.min(requestedCredit, disciplineGroup.points + potencyCost);
  if (requestedCredit > credit) warnings.push("O crédito de diablerie foi limitado ao custo de disciplinas e Potência de Sangue.");

  const groups = [
    group("Atributos", rankedTraits(attributeRatings, attributeProfile, 5)),
    profile.group,
    group("Especialidades", specialtiesXP(form, skillRatings, predator)),
    disciplineGroup,
    ...riteGroups,
    group("Vantagens", advantageCost ? [{
      label: "Pontos além da criação",
      detail: `${currentAdvantages} na ficha · ${freeAdvantages} iniciais · 3 XP por ponto adicional`,
      points: advantageCost,
    }] : []),
    group("Potência de Sangue", potencyCost ? [{
      label: "Potência de Sangue", detail: `${initialPotency} → ${potency}`, points: potencyCost,
    }] : []),
  ];
  if (credit) groups.push(group("Diablerie", [{ label: "XP aplicado", points: -credit }]));
  return { total: groups.reduce((sum, entry) => sum + entry.points, 0), profile: profile.name, groups, warnings: [...new Set(warnings)] };
}
