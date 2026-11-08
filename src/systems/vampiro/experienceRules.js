const normalize = value => String(value ?? "")
  .trim()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const aliases = values => new Set(values.map(normalize));
const disciplineAliases = new Map();

function registerDiscipline(id, ...names) {
  for (const name of [id, ...names]) disciplineAliases.set(normalize(name), id);
}

registerDiscipline("animalism", "Animalismo");
registerDiscipline("auspex", "Auspícios", "Auspex");
registerDiscipline("celerity", "Celeridade", "Celerity");
registerDiscipline("dominate", "Dominação", "Dominate");
registerDiscipline("fortitude", "Fortitude");
registerDiscipline("obfuscate", "Ofuscação", "Obfuscate");
registerDiscipline("potence", "Potência", "Potence");
registerDiscipline("presence", "Presença", "Presence");
registerDiscipline("protean", "Metamorfose", "Protean");
registerDiscipline("blood-sorcery", "Feitiçaria de Sangue", "Sorceria de Sangue", "Blood Sorcery");
registerDiscipline("thin-blood-alchemy", "Alquimia de Sangue-Ralo", "Thin-Blood Alchemy", "Thinblood Alchemy");
registerDiscipline("oblivion", "Oblivion", "Oblivio");

export function disciplineId(name) {
  return disciplineAliases.get(normalize(name)) || null;
}

const clans = [
  { aliases: ["Brujah", "Brujahs"], disciplines: ["celerity", "potence", "presence"] },
  { aliases: ["Gangrel"], disciplines: ["animalism", "fortitude", "protean"] },
  { aliases: ["Malkavian", "Malkavians"], disciplines: ["auspex", "dominate", "obfuscate"] },
  { aliases: ["Nosferatu"], disciplines: ["animalism", "obfuscate", "potence"] },
  { aliases: ["Toreador"], disciplines: ["auspex", "celerity", "presence"] },
  { aliases: ["Tremere"], disciplines: ["auspex", "blood-sorcery", "dominate"] },
  { aliases: ["Ventrue"], disciplines: ["dominate", "fortitude", "presence"] },
  { aliases: ["Lasombra"], disciplines: ["dominate", "oblivion", "potence"] },
  { aliases: ["Hecata"], disciplines: ["auspex", "fortitude", "oblivion"] },
  { aliases: ["Banu Haqim", "Assamite"], disciplines: ["blood-sorcery", "celerity", "obfuscate"] },
  { aliases: ["Ministry", "The Ministry", "Followers of Set", "Setite"], disciplines: ["obfuscate", "presence", "protean"] },
  { aliases: ["Ravnos"], disciplines: ["animalism", "fortitude", "obfuscate"] },
  { aliases: ["Salubri"], disciplines: ["auspex", "dominate", "fortitude"] },
  { aliases: ["Tzimisce"], disciplines: ["animalism", "dominate", "protean"] },
];

const clanIndex = new Map(clans.flatMap(clan => clan.aliases.map(name => [normalize(name), clan])));

export function getClanRules(clan) {
  const key = normalize(clan);
  if (["caitiff", "sem cla", "sem-clã"].includes(key)) return { disciplines: [], kind: "caitiff" };
  if (["sangue ralo", "sangue ralo", "thin blood", "thin blooded", "thinblood"].includes(key)) {
    return { disciplines: [], kind: "thin-blood" };
  }
  const match = clanIndex.get(key);
  return match ? { disciplines: [...match.disciplines], kind: "clan" } : null;
}

const predators = [
  { names: ["Alleycat"], disciplines: ["celerity", "potence"], specialties: [["intimidacao", ["stickups"]], ["briga", ["grappling"]]], advantages: 3 },
  { names: ["Bagger"], disciplines: ["obfuscate", "blood-sorcery"], specialties: [["ladroagem", ["lockpicking", "lock picking"]], ["manha", ["black market"]]], advantages: 3 },
  { names: ["Blood Leech"], disciplines: ["celerity", "protean"], specialties: [["briga", ["kindred"]], ["furtividade", ["against kindred"]]], advantages: 0, potency: 1 },
  { names: ["Cleaver"], disciplines: ["dominate", "animalism"], specialties: [["persuasao", ["gaslighting"]], ["subterfugio", ["coverups"]]], advantages: 2 },
  { names: ["Consensualist"], disciplines: ["auspex", "fortitude"], specialties: [["medicina", ["phlebotomy"]], ["persuasao", ["victims"]]], advantages: 0 },
  { names: ["Farmer"], disciplines: ["animalism", "protean"], specialties: [["empatiacomanimais", ["specific animal"]], ["sobrevivencia", ["hunting"]]], advantages: 0 },
  { names: ["Osiris"], disciplines: ["blood-sorcery", "presence"], specialties: [["ocultismo", ["specific tradition"]], ["performance", ["specific entertainment field"]]], advantages: 3 },
  { names: ["Sandman"], disciplines: ["auspex", "obfuscate"], specialties: [["medicina", ["anesthetics"]], ["furtividade", ["break-in", "break in", "invasao"]]], advantages: 1 },
  { names: ["Scene Queen"], disciplines: ["dominate", "potence"], specialties: [["etiqueta", ["specific scene"]], ["lideranca", ["specific scene"]], ["manha", ["specific scene"]]], advantages: 2 },
  { names: ["Siren"], disciplines: ["fortitude", "presence"], specialties: [["persuasao", ["seduction"]], ["subterfugio", ["seduction"]]], advantages: 2 },
];
const predatorIndex = new Map(predators.flatMap(predator => predator.names.map(name => [normalize(name), predator])));

export function getPredatorRules(predator, clanName) {
  const match = predatorIndex.get(normalize(predator));
  if (!match) return null;
  const clanRules = clanName ? getClanRules(clanName) : null;
  const disciplines = match.disciplines.filter(id => {
    if (id !== "blood-sorcery") return true;
    return normalize(clanName) === "tremere";
  });
  return {
    disciplines,
    specialties: match.specialties.map(([skill, values]) => [skill, [...values]]),
    advantages: match.advantages,
    ...(match.potency ? { potency: match.potency } : {}),
    ...(clanName && !clanRules ? { clanUnknown: true } : {}),
  };
}
