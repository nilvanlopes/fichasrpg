import test from "node:test";
import assert from "node:assert/strict";
import { calculateVampireExperience } from "./experience.js";
import { advantages, attributes, disciplines, pointFields, skills } from "./data.js";

function setRank(form, fields, rank) {
  fields.forEach((key, index) => { form[key] = index < rank; });
}

function ronnyForm() {
  const form = { cla: "Toreador", predador: "Sandman", geracao: "12" };
  const attributeRanks = [2, 4, 3, 2, 1, 2, 3, 3, 2];
  attributes.flatMap(group => group.traits).forEach(([, start], index) => setRank(form, pointFields(start), attributeRanks[index]));
  const skillRanks = {
    armasdefogo: 2, atletismo: 2, conducao: 4, furtividade: 2, oficios: 3,
    manha: 2, performance: 3, financas: 1, percepcao: 1, tecnologia: 3,
  };
  skills.flatMap(group => group.traits).forEach(([, key, start], index) => {
    setRank(form, pointFields(start), skillRanks[key] || 0);
    form[key] = ({ oficios: "Mecânico, Improvisar Armadilhas", performance: "Manobra com Carro", conducao: "Racha", furtividade: "Invasão" })[key] || "";
  });
  const ranks = [2, 1, 2, 3, 1];
  const names = ["Celeridade", "Auspícios", "Ofuscação", "Dominação", "Presença"];
  names.forEach((name, index) => {
    const entry = disciplines.find(item => item.name === `nd${index + 1}`);
    form[entry.name] = name;
    setRank(form, entry.points, ranks[index]);
  });
  const advantageRanks = [3, 2, 1, 2, 1, 1];
  advantages.slice(0, advantageRanks.length).forEach((entry, index) => setRank(form, entry.points, advantageRanks[index]));
  setRank(form, pointFields(336, 10), 1);
  return form;
}

test("infere a criação e contabiliza XP adicional em ficha completa", () => {
  const result = calculateVampireExperience(ronnyForm());
  assert.equal(result.profile, "Especialista");
  assert.equal(result.total, 76);
  const groups = Object.fromEntries(result.groups.map(group => [group.label, group.points]));
  assert.equal(groups.Atributos || 0, 0);
  assert.equal(groups.Habilidades, 6);
  assert.equal(groups.Especialidades, 3);
  assert.equal(groups.Disciplinas, 61);
  assert.equal(groups.Vantagens, 6);
});

test("desconta somente crédito de diablerie autorizado e elegível", () => {
  const form = ronnyForm();
  form["vampire-diablerie-xp"] = 35;
  assert.equal(calculateVampireExperience(form).total, 41);
  form["vampire-diablerie-xp"] = 100;
  const result = calculateVampireExperience(form);
  assert.equal(result.total, 15);
  assert.ok(result.warnings.some(warning => warning.includes("foi limitado")));
});

test("ficha parcial e clã desconhecido não geram pontos de XP de dados vazios", () => {
  assert.equal(calculateVampireExperience({}).total, 0);
  const result = calculateVampireExperience({
    cla: "Clã desconhecido", predador: "Predador desconhecido", nd1: "Celeridade", rd176: true,
  });
  assert.equal(result.total, 0);
  assert.ok(result.warnings.some(warning => warning.includes("clã reconhecido")));
  assert.ok(result.warnings.some(warning => warning.includes("predador não reconhecido")));
});

test("perfil Equilibrado com um ponto adicional de Vantagens gasta 3 XP", () => {
  const form = { eg: "44" };
  const ratings = [3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1];
  skills.flatMap(group => group.traits).forEach(([, , start], index) => setRank(form, pointFields(start), ratings[index] || 0));
  setRank(form, advantages[0].points, 5);
  setRank(form, advantages[1].points, 3);
  const result = calculateVampireExperience(form);
  assert.equal(result.profile, "Equilibrado");
  assert.equal(result.total, 3);
  assert.deepEqual(result.groups.filter(group => group.points).map(group => group.label), ["Vantagens"]);
});

test("conta a sexta bolinha de Allies sem cobrar Méritos de Sangue-Ralo", () => {
  const [allies, other, alchemist] = advantages;
  const form = { cla: "Sangue-Ralo", [allies.name]: "Allies", [other.name]: "Contacts",
    [alchemist.name]: "Thin-Blood Alchemist", [`${alchemist.name}-catalog-id`]: "advantage-1-thin-blood-alchemist" };
  setRank(form, allies.points, 5);
  setRank(form, other.points, 2);
  assert.equal(calculateVampireExperience(form).total, 0);
  form[`${allies.name}-extra-point`] = true;
  assert.equal(calculateVampireExperience(form).total, 3);
});

test("soma melhorias de Refúgio ao XP e mantém os Defeitos fora do custo", () => {
  const [haven, contacts] = advantages;
  const form = { [haven.name]: "Haven", [contacts.name]: "Contacts" };
  setRank(form, haven.points, 3);
  setRank(form, contacts.points, 4);
  form[`${haven.name}-catalog-subitems`] = JSON.stringify([
    { id: "laboratory", name: "Laboratory", type: "advantage", points: 2 },
    { id: "compromised", name: "Compromised", type: "flaw", points: 2 },
  ]);
  assert.equal(calculateVampireExperience(form).total, 6);
});

function riteForm({ clan = "Tremere", bloodSorcery = 1, auspex = 2, dominate = 1, rite, power } = {}) {
  const form = { cla: clan, geracao: "12", nd1: "Feitiçaria de Sangue", nd2: "Auspícios", nd3: "Dominação" };
  setRank(form, disciplines[0].points, bloodSorcery);
  setRank(form, disciplines[1].points, auspex);
  setRank(form, disciplines[2].points, dominate);
  if (rite) form[`${disciplines[0].name}-rites`] = JSON.stringify([rite]);
  if (power) form[disciplines[0].powers[0]] = power;
  return form;
}

test("desconta um ritual de nível 1 inferido na criação e cobra rituais comprados", () => {
  const free = calculateVampireExperience(riteForm({
    rite: { id: "corrosive-vitae", name: "Corrosive Vitae", level: 1 },
  }));
  const freeGroup = free.groups.find(group => group.label === "Rituais");
  assert.equal(freeGroup.points, 0);
  assert.ok(free.warnings.some(warning => warning.includes("inicial inferido como gratuito")));

  const purchased = calculateVampireExperience(riteForm({
    rite: { id: "ritual-level-2", name: "Ritual de nível 2", level: 2 },
  }));
  assert.equal(purchased.groups.find(group => group.label === "Rituais").points, 6);

  const markedPaid = calculateVampireExperience(riteForm({
    rite: { id: "paid-level-1", name: "Ritual marcado como comprado", level: 1, paid: true },
  }));
  assert.equal(markedPaid.groups.find(group => group.label === "Rituais").points, 3);
});

test("não infere ritual grátis se a Feitiçaria de Sangue foi aprendida depois da criação", () => {
  const form = { cla: "Toreador", nd1: "Feitiçaria de Sangue", nd2: "Auspícios", nd3: "Celeridade" };
  setRank(form, disciplines[0].points, 1);
  setRank(form, disciplines[1].points, 2);
  setRank(form, disciplines[2].points, 1);
  form[`${disciplines[0].name}-rites`] = JSON.stringify([
    { id: "late-ritual", name: "Ritual posterior", level: 1, paid: true },
  ]);
  const result = calculateVampireExperience(form);
  assert.equal(result.groups.find(group => group.label === "Rituais").points, 3);
  assert.ok(!result.warnings.some(warning => warning.includes("inicial inferido como gratuito")));
});

test("cerimônia grátis exige Oblivion inicial e o poder pré-requisito anotado", () => {
  const form = { cla: "Lasombra", nd1: "Oblivion" };
  setRank(form, disciplines[0].points, 2);
  form[disciplines[0].powers[0]] = "The Biding Fetter";
  form[`${disciplines[0].name}-rites`] = JSON.stringify([{
    id: "summon-spirit", name: "Summon Spirit", level: 1, prerequisite: "The Binding Fetter",
  }]);
  const free = calculateVampireExperience(form);
  assert.equal(free.groups.find(group => group.label === "Cerimônias").points, 0);
  assert.ok(!free.warnings.some(warning => warning.includes("poder pré-requisito ausente")));

  delete form[disciplines[0].powers[0]];
  const missingPower = calculateVampireExperience(form);
  assert.equal(missingPower.groups.find(group => group.label === "Cerimônias").points, 3);
  assert.ok(missingPower.warnings.some(warning => warning.includes("poder pré-requisito ausente")));

  form[`${disciplines[0].name}-rites`] = JSON.stringify([
    { id: "incomplete-ceremony", name: "Cerimônia sem requisito no catálogo", level: 1 },
  ]);
  const missingRequirement = calculateVampireExperience(form);
  assert.equal(missingRequirement.groups.find(group => group.label === "Cerimônias").points, 3);
  assert.ok(missingRequirement.warnings.some(warning => warning.includes("pré-requisito não informado")));

  form[disciplines[0].powers[0]] = "Where the Shroud Thins";
  setRank(form, disciplines[0].points, 1);
  form[`${disciplines[0].name}-rites`] = JSON.stringify([{
    id: "homuncular-servant", name: "Homuncular Servant", level: 2, prerequisite: "Where the Veil Thins",
  }]);
  const insufficient = calculateVampireExperience(form);
  assert.ok(insufficient.warnings.some(warning => warning.includes("graduação insuficiente")));
  assert.ok(!insufficient.warnings.some(warning => warning.includes("poder pré-requisito ausente")));
});

test("cerimônia de Oblivion fora do clã não recebe desconto de criação", () => {
  const form = { cla: "Toreador", nd1: "Oblivion", nd2: "Auspícios", nd3: "Celeridade" };
  setRank(form, disciplines[0].points, 1);
  setRank(form, disciplines[1].points, 2);
  setRank(form, disciplines[2].points, 1);
  form[disciplines[0].powers[0]] = "The Binding Fetter";
  form[`${disciplines[0].name}-rites`] = JSON.stringify([{
    id: "late-summon-spirit", name: "Summon Spirit", level: 1, prerequisite: "The Binding Fetter",
  }]);
  const result = calculateVampireExperience(form);
  assert.equal(result.groups.find(group => group.label === "Cerimônias").points, 3);
  assert.ok(!result.warnings.some(warning => warning.includes("inicial inferido como gratuito")));
});

test("deduplica ritos repetidos por tipo e ID e não aplica crédito de diablerie a ritos", () => {
  const form = riteForm({ rite: { id: "unique-ritual", name: "Ritual comprado", level: 2 } });
  form.nd4 = "Feitiçaria de Sangue";
  form[`${disciplines[3].name}-rites`] = JSON.stringify([
    { id: "unique-ritual", name: "Ritual comprado repetido", level: 2 },
  ]);
  form["vampire-diablerie-xp"] = 100;
  const result = calculateVampireExperience(form);
  assert.equal(result.groups.find(group => group.label === "Rituais").entries.length, 1);
  assert.equal(result.groups.find(group => group.label === "Rituais").points, 6);
  assert.ok(result.warnings.some(warning => warning.includes("foi limitado")));
});
