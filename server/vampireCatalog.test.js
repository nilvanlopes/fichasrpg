import assert from "node:assert/strict";
import { test } from "node:test";
import { loadVampireCatalog, seedVampireCatalog, validateVampireCatalog } from "./vampireCatalog.js";

const fixture = () => ({ sourceUrl: "https://example.org/catalogo", disciplines: [
  { id: "disciplina-teste", name: "Disciplina de teste", powers: [
    { id: "poder-teste", name: "Poder de teste", level: 1, details: { Custo: "Um ponto" } },
  ] },
] });

test("o catálogo versionado pode ser importado no PostgreSQL", async () => {
  const catalog = validateVampireCatalog(await loadVampireCatalog());
  assert.equal(catalog.disciplines.length, 12);
  const powers = catalog.disciplines.flatMap(item => item.powers);
  assert.equal(powers.length, 198);
  assert.equal(powers.reduce((sum, power) => sum + (power.details.editions?.length || 0), 0), 11);
  assert.ok(catalog.disciplines.find(item => item.name === "Animalism").powers.some(item => item.name === "Animal Dominion" && item.level === 5));
  assert.ok(catalog.disciplines.find(item => item.name === "Thin-Blood Alchemy").powers.some(item => item.name === "Awaken the Sleeper" && item.level === 5));
  const oblivion = catalog.disciplines.find(item => item.id === "oblivion");
  const fatal = oblivion.powers.find(power => power.id === "oblivion--fatal-precognition");
  assert.equal(fatal.name, "Fatal Prediction");
  assert.deepEqual(fatal.details.aliases, ["Fatal Precognition"]);
  assert.equal(fatal.details.sourceBook, "Vampire: The Masquerade Players Guide");
  assert.equal(fatal.details.editions[0].name, "Fatal Precognition");
  const shroud = oblivion.powers.find(power => power.id === "oblivion--where-the-shroud-thins");
  assert.equal(shroud.name, "Where the Veil Thins");
  assert.equal(shroud.details.editions[0].name, "Where the Shroud Thins");
  assert.ok(oblivion.powers.find(power => power.name === "Ashes to Ashes").details.editions.length);
  assert.ok(powers.every(power => ["power", "formula", "ritual", "ceremony"].includes(power.details.kind)));
  assert.equal(powers.filter(power => power.details.kind === "ritual").length, 19);
  assert.equal(powers.filter(power => power.details.kind === "ceremony").length, 10);
  assert.equal(powers.filter(power => power.details.kind === "formula").length, 20);
  const ceremonies = powers.filter(power => power.details.kind === "ceremony");
  assert.equal(ceremonies.length, 10);
  assert.ok(ceremonies.every(power => power.details.prerequisite && !/\bIngredients\s*:/i.test(power.details.prerequisite)));
  assert.ok(powers.find(power => power.name === "Coax the Garden").details.sourcePage);
  assert.equal(powers.find(power => power.name === "Ex Nihilo").details.prerequisite, "Withering Spirit");
  assert.ok(powers.every(power => typeof power.details.sourcePage === "string" && power.details.sourcePage.trim()));
});

test("a seed preserva cada chave do catálogo local anterior e mantém Shatter obsoleto legado", async () => {
  const { execFileSync } = await import("node:child_process");
  const old = JSON.parse(execFileSync("git", ["show", "HEAD:server/data/vampire-disciplines.json"], { encoding: "utf8" }));
  const catalog = await loadVampireCatalog();
  const nextIds = new Set(catalog.disciplines.flatMap(item => item.powers.map(power => power.id)));
  for (const power of old.disciplines.flatMap(item => item.powers)) assert.ok(nextIds.has(power.id), `ID anterior ausente: ${power.id}`);
  assert.ok(nextIds.has("fortitude--shatter"));
  assert.ok(!nextIds.has("potence--shatter"));
});

test("catálogo rejeita poderes sem nível, níveis fora do intervalo e duplicatas antes de gravar", async () => {
  for (const level of [undefined, "1", 0, 6]) {
    const catalog = fixture();
    catalog.disciplines[0].powers[0].level = level;
    await assert.rejects(seedVampireCatalog({ query: () => assert.fail("Não deve gravar catálogo inválido") }, catalog));
  }
  const duplicate = fixture();
  duplicate.disciplines[0].powers.push({ ...duplicate.disciplines[0].powers[0], id: "outro-id" });
  assert.throws(() => validateVampireCatalog(duplicate), /duplicado/);
  const duplicateDiscipline = fixture();
  duplicateDiscipline.disciplines.push({ ...duplicateDiscipline.disciplines[0], id: "outra-disciplina" });
  assert.throws(() => validateVampireCatalog(duplicateDiscipline), /duplicada/);
});

test("importação preserva nível, fonte e detalhes usando parâmetros SQL", async () => {
  const queries = [];
  await seedVampireCatalog({ query: async (sql, values) => queries.push({ sql, values }) }, fixture());
  assert.equal(queries.length, 2);
  assert.equal(queries[0].values[1], "https://example.org/catalogo");
  assert.deepEqual(JSON.parse(queries[1].values[0]), [{
    id: "poder-teste", name: "Poder de teste", level: 1, description: "", discipline_id: "disciplina-teste",
    details: { Custo: "Um ponto" },
  }]);
});

test("a migração compatível marca Shatter de Potence como legado sem apagar a linha", async () => {
  const catalog = fixture();
  catalog.disciplines.push({ id: "fortitude", name: "Fortitude", powers: [
    { id: "fortitude--shatter", name: "Shatter", level: 1, details: { kind: "power" } },
  ] });
  const queries = [];
  await seedVampireCatalog({ query: async (sql, values) => queries.push({ sql, values }) }, catalog);
  assert.equal(queries.length, 3);
  assert.match(queries[2].sql, /SET details = old\.details \|\| '\{"legacy":true\}'::jsonb/);
  assert.match(queries[2].sql, /old\.id = 'potence--shatter'/);
  assert.match(queries[2].sql, /id = 'fortitude--shatter'/);
  assert.deepEqual(JSON.parse(queries[2].values[0]).map(power => power.id), ["poder-teste", "fortitude--shatter"]);
});
