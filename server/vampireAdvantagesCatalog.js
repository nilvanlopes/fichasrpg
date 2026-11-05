import { readFile } from "node:fs/promises";

const catalogUrl = new URL("./data/vampire-advantages-flaws.json", import.meta.url);
const looks = new Map([
  ["advantage-1-beautiful", "Belo"],
  ["advantage-1-stunning", "Deslumbrante"],
  ["flaw-1-ugly", "Feio"],
  ["flaw-1-repulsive", "Repulsivo"],
]);
const havenId = "advantage-1-haven";
const havenNames = new Map([
  [havenId, "Refúgio"],
  ["advantage-1-hidden-armory", "Arsenal Oculto"],
  ["advantage-1-cell", "Cela"],
  ["advantage-1-watchmen", "Vigilância"],
  ["advantage-1-laboratory", "Laboratório"],
  ["advantage-1-library", "Biblioteca"],
  ["advantage-1-location", "Localização"],
  ["advantage-1-luxury", "Luxo"],
  ["advantage-1-postern", "Poterna"],
  ["advantage-1-security-system", "Sistema de Segurança"],
  ["advantage-1-surgery", "Sala de Operações"],
  ["advantage-1-warding", "Proteção"],
  ["flaw-1-compromised", "Comprometido"],
  ["flaw-1-creepy", "Assustador"],
  ["flaw-1-haunted", "Assombrado"],
  ["flaw-1-no-haven", "Nenhum Refúgio"],
  ["advantage-3-business-establishment", "Estabelecimento Comercial"],
  ["advantage-3-machine-shop", "Oficina Mecânica"],
  ["flaw-3-shared", "Compartilhado"],
]);

export async function ensureVampireAdvantagesTable(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS vampire_advantages_flaws (
    id text PRIMARY KEY,
    parent_id text REFERENCES vampire_advantages_flaws(id) DEFERRABLE INITIALLY DEFERRED,
    source_url text NOT NULL,
    entry jsonb NOT NULL CHECK (jsonb_typeof(entry) = 'object'),
    original_text text
  )`);
}

function presentEntry(entry) {
  const original = entry.originalText || "";
  const rankNotes = Object.fromEntries([...original.matchAll(/^\s*(•{1,6})\s+([^\n]+)/gm)]
    .map(match => [match[1].length, match[2].trim()]));
  const hasRankNotes = entry.points.length > 1 && entry.points.every(points => rankNotes[points]);
  const visualName = looks.get(entry.id);
  const havenName = havenNames.get(entry.id);
  const havenChild = entry.parentId === havenId;
  return {
    ...entry,
    ...(visualName && { displayName: visualName, displayCategory: "Visual", pickerCategory: "Visual" }),
    ...(havenName && { displayName: havenName }),
    ...((entry.id === havenId || havenChild) && { displayCategory: "Refúgio" }),
    ...(hasRankNotes && { rankNotes }),
    ...(havenChild && entry.points.length > 1 && /\b(?:each|every|per)\s+(?:(?:extra|additional)\s+)?dot\b/i.test(original)
      && { perDot: true }),
  };
}

export async function loadVampireAdvantages(pool) {
  const { rows } = await pool.query(`SELECT id, parent_id, source_url, entry, original_text
    FROM vampire_advantages_flaws
    ORDER BY entry->>'type', entry->>'category', entry->>'name', id`);
  const catalog = rows.length ? {
    sourceUrl: rows[0].source_url,
    entries: rows.map(({ id, parent_id, entry, original_text }) => ({
      ...entry, id,
      ...(parent_id && { parentId: parent_id }),
      ...(original_text && { originalText: original_text }),
    })),
  } : JSON.parse(await readFile(catalogUrl, "utf8"));
  return { ...catalog, entries: catalog.entries.map(presentEntry) };
}
