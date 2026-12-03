import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addStudioQuestExample, createPlayerSave, createStudioMods, hasPlayerSave, loadPlayerSave, loadStudioMods, parsePlayerSave,
  parseStudioMods, readSaveRecovery, savePlayerSave, saveStudioMods } from '../src/services/gameData.ts';
import { receivePet } from '../src/services/gameplay.ts';
import { missingOwnedSpecies, nextSpeciesId, petReferences, replacePetCatalog } from '../src/services/petCatalog.ts';
import { initializePetSkillbooks, learnedPetSkills } from '../src/services/petSkillbook.ts';

const readAsset = (name) => JSON.parse(readFileSync(new URL('../public/assets/script/' + name + '.json', import.meta.url)));
const db = { db: readAsset('db'), chs: readAsset('chs') };
const defaults = createStudioMods(db);
const originalCount = defaults.pets.length;
const species = { ...defaults.pets[0], id: originalCount, isCustom: true, speciesKey: 'custom-pet-key', wild: false };
const mods = { ...defaults, pets: [...defaults.pets, species] };
const saveKey = 'vqsv_player_save_v1';
const twoOwned = () => {
  const save = createPlayerSave();
  const pet = { petId: species.id, level: 30, hp: 50, maxHp: 100, exp: 3 };
  save.party.push({ ...pet, instanceId: 'test-party', learnedSkillIds: [3, 0, 1], skillUses: { 0: 2, 1: 1, 3: 1 } });
  save.storedPets = [{ ...pet, instanceId: 'test-bank', learnedSkillIds: [1, 0], skillUses: { 0: 4, 1: 2 } }];
  return save;
};

function withStorage(run) {
  const previous = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  try { run(values); } finally { globalThis.localStorage = previous; }
}

test('keeps the example quest and its portals out of defaults and preserves opt-in Studio edits', () => withStorage(() => {
  assert.deepEqual(defaults.npcs, []);
  assert.deepEqual(defaults.portals, []);
  const example = addStudioQuestExample(defaults);
  assert.equal(example.npcs.length, 2);
  assert.equal(example.portals.length, 2);
  example.npcs[0] = { ...example.npcs[0], dialog: 'Hội thoại đã chỉnh' };
  assert.deepEqual(addStudioQuestExample(example), example);
  saveStudioMods(example);
  const loaded = loadStudioMods(db);
  assert.deepEqual(loaded.npcs, example.npcs);
  assert.deepEqual(loaded.portals, example.portals);
}));

test('repairs legacy zero-health grants in party and bank without changing progress or per-pet skillbooks', () => withStorage((values) => {
  const save = { ...twoOwned(), gold: 9876 };
  const bank = save.storedPets[0];
  save.party[0] = { ...save.party[0], hp: 0 };
  save.party[2] = { ...save.party[2], hp: 0, maxHp: 0 };
  save.storedPets[0] = { ...bank, hp: 0, maxHp: 0 };
  const raw = JSON.stringify(save);
  values.set(saveKey, raw);
  assert.equal(hasPlayerSave(), true);
  const loaded = loadPlayerSave();
  assert.equal(loaded.gold, save.gold);
  assert.deepEqual(loaded.party[2], { ...save.party[2], hp: 1, maxHp: 1 });
  assert.equal(loaded.party[0].hp, 0);
  assert.deepEqual(loaded.storedPets[0], { ...bank, hp: 1, maxHp: 1 });
  assert.equal(values.get(saveKey), raw);
  assert.throws(() => savePlayerSave(save), /HP/);
  savePlayerSave(loaded);
  assert.deepEqual(loadPlayerSave().storedPets, loaded.storedPets);
}));

test('rejects new invalid grants and keeps a recovery copy if an unreadable save is replaced', () => withStorage((values) => {
  const save = createPlayerSave();
  assert.equal(receivePet(save, { petId: 0, level: 5, hp: 0, maxHp: 0, exp: 0 }), undefined);
  values.set(saveKey, '{broken save');
  savePlayerSave(save);
  savePlayerSave(save);
  assert.equal(readSaveRecovery(), '{broken save');
}));

test('validates imported catalogs and repairs legacy zero species HP without discarding local mods', () => withStorage(() => {
  const oldMods = { ...mods, pets: [{ ...defaults.pets[0], hp: 0 }, { ...species, hp: 0 }] };
  saveStudioMods(oldMods);
  const loaded = loadStudioMods(db);
  assert.equal(loaded.pets.length, originalCount + 1);
  assert.equal(loaded.pets[0].hp, defaults.pets[0].hp);
  assert.equal(loaded.pets.find((pet) => pet.id === species.id).hp, 1);
  assert.deepEqual(loaded.npcs, defaults.npcs);
  assert.throws(() => parseStudioMods(JSON.stringify(oldMods)), /HP/);
  assert.throws(() => parseStudioMods(JSON.stringify({ ...mods, pets: [...mods.pets, species] })), /trùng/);
  const npc = addStudioQuestExample(defaults).npcs[0];
  assert.throws(() => parseStudioMods(JSON.stringify({ ...mods, npcs: [{ ...npc, challenge: { petId: 999, level: 5 } }] })), /NPC/);
}));

test('updates and archives a shared species without changing individual HP, skill order or remaining uses', () => {
  const save = parsePlayerSave(JSON.stringify(twoOwned()));
  const references = petReferences(species.id, save, mods);
  assert.deepEqual([references.party, references.bank, references.trainers.length], [1, 1, 0]);
  const updated = { ...species, name: 'Mới', hp: 250, archived: true };
  const after = replacePetCatalog(mods, { ...mods, pets: [...defaults.pets, updated] }, save, originalCount);
  assert.deepEqual(initializePetSkillbooks(save, db, after), save);
  for (const pet of [save.party[2], save.storedPets[0]]) {
    assert.deepEqual(learnedPetSkills(db, updated, pet), learnedPetSkills(db, species, pet));
  }
  assert.throws(() => replacePetCatalog(mods, defaults, save, originalCount), /thiếu loài/);
  assert.deepEqual(missingOwnedSpecies(save, defaults), [species.id]);
  assert.throws(() => replacePetCatalog(mods, { ...mods, pets: [...defaults.pets, { ...species, element: 1 }] }, save, originalCount), /đổi hệ/);
  assert.throws(() => replacePetCatalog(mods, { ...mods, pets: [...defaults.pets, { ...species, speciesKey: 'other' }] }, save, originalCount), /đang được dùng/);
});

test('keeps deleted IDs retired after replacing the mod package', () => {
  const save = createPlayerSave();
  const after = replacePetCatalog({ ...defaults, deletedPetIds: [species.id] }, defaults, save, originalCount);
  assert.equal(nextSpeciesId(after, save, originalCount), species.id + 1);
  assert.throws(() => replacePetCatalog(after, mods, save, originalCount), /đã xóa/);
});
