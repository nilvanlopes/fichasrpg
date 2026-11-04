import { disciplineId } from "./experienceRules.js";

export const riteKinds = {
  ritual: { list: "rituals", label: "Rituais", singular: "Ritual" },
  ceremony: { list: "ceremonies", label: "Cerimônias", singular: "Cerimônia" },
};

export function riteKind(discipline) {
  const id = disciplineId(typeof discipline === "object" ? discipline?.id || discipline?.name : discipline);
  if (id === "blood-sorcery") return "ritual";
  if (id === "oblivion") return "ceremony";
  return null;
}

function normalizeRite(entry) {
  const { id, name, level, prerequisite, paid } = entry || {};
  if (typeof id !== "string" || !id.trim() || id.length > 200 || typeof name !== "string"
    || !name.trim() || name.length > 200 || !Number.isInteger(level) || level < 1 || level > 5) return null;
  const requirement = typeof prerequisite === "string" ? prerequisite.trim() : "";
  return { id, name, level, ...(requirement && requirement.length <= 200 ? { prerequisite: requirement } : {}),
    ...(level === 1 && paid === true ? { paid: true } : {}) };
}

function uniqueRites(entries) {
  return [...new Map(entries.map(normalizeRite).filter(Boolean).map(rite => [rite.id, rite])).values()];
}

export function selectedRite(entry) {
  return normalizeRite({ ...entry, prerequisite: entry?.details?.prerequisite });
}

export function readRites(form, fields) {
  if (!fields || !riteKind(form[fields.name])) return [];
  const value = form[`${fields.name}-rites`];
  if (typeof value !== "string" || !value) return [];
  try {
    const entries = JSON.parse(value);
    return Array.isArray(entries) ? uniqueRites(entries) : [];
  } catch {
    return [];
  }
}

export function writeRites(fields, entries, onChange) {
  const rites = uniqueRites(entries);
  onChange(`${fields.name}-rites`, rites.length ? JSON.stringify(rites) : "");
}
