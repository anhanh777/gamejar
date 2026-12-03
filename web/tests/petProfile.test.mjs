import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createPlayerSave, createStudioMods, parsePlayerSave, parseStudioMods } from '../src/services/gameData.ts';
import { evolvePet, speciesEvolutions, speciesProfileError } from '../src/services/petProfile.ts';
import { encounterSkills, initializePetSkillbooks, learnedPetSkills, speciesSkills } from '../src/services/petSkillbook.ts';

const asset = (name) => JSON.parse(readFileSync(new URL('../public/assets/script/' + name + '.json', import.meta.url)));
const db = { db: asset('db'), chs: asset('chs') };
const base = createStudioMods(db);
const source = { ...base.pets[0], id: 100, isCustom: true, hp: 100 };
const target = { ...base.pets[4], id: 101, isCustom: true, hp: 140 };
const branch = { targetId: 101, level: 12, kind: 'mutation', quantity: 2, itemId: 20 };
const catalog = (...pets) => ({ ...base, pets: [...base.pets, ...pets] });

test('reads original JAR evolutions and mutations without requiring new profile data', () => {
  assert.deepEqual(speciesEvolutions(db, base.pets[6]), [
    { targetId: 7, level: 12, itemId: 13, quantity: 1, kind: 'evolution' },
  ]);
  const mutation = base.pets.flatMap((pet) => speciesEvolutions(db, pet)).find((entry) => entry.kind === 'mutation');
  assert.equal(mutation.level, 5);
  assert.deepEqual(speciesEvolutions(db, source), []);
});

test('validates branches, detects loops, and rejects invalid effects or malformed imports', () => {
  const pet = { ...source, evolutions: [branch], skillLevels: { 0: 0, 1: 12 }, starterSkillId: 1, skillEffects: { 1: 10 }, portraitSpriteId: 87 };
  const mods = catalog(pet, target);
  assert.equal(speciesProfileError(db, mods, pet), undefined);
  assert.deepEqual(parseStudioMods(JSON.stringify(mods)).pets.at(-2), pet);
  const cyclic = catalog(pet, { ...target, evolutions: [{ ...branch, targetId: source.id }] });
  assert.match(speciesProfileError(db, cyclic, pet), /vòng lặp/);
  assert.match(speciesProfileError(db, mods, { ...pet, skillEffects: { 1: 999 } }), /Hiệu ứng/);
  assert.throws(() => parseStudioMods(JSON.stringify(catalog({ ...pet, skillEffects: { 1: '10' } }, target))));
});

test('applies learning settings to new skills while preserving existing order and remaining uses per individual', () => {
  const pet = { ...source, starterSkillId: 2, skillLevels: { 0: 0, 1: 5 }, skillEffects: { 1: 18 } };
  const slot = { instanceId: 'A', petId: pet.id, level: 30, hp: 50, maxHp: 100, exp: 10,
    learnedSkillIds: [1, 0], skillUses: { 0: 4, 1: 1 } };
  const other = { ...slot, instanceId: 'B', learnedSkillIds: [0], skillUses: { 0: 2 } };
  const save = parsePlayerSave(JSON.stringify({ ...createPlayerSave(), party: [slot], storedPets: [other] }));
  assert.deepEqual(initializePetSkillbooks(save, db, catalog(pet)), save);
  assert.deepEqual(learnedPetSkills(db, pet, slot).map(({ id, remaining }) => [id, remaining]),
    [[1, db.db[1][1][5] - 1], [0, db.db[1][0][5] - 4]]);
  assert.equal(learnedPetSkills(db, pet, other)[0].remaining, db.db[1][0][5] - 2);
  assert.equal(speciesSkills(db, pet).find(({ id }) => id === 0).requiredLevel, undefined);
  assert.deepEqual(encounterSkills(db, pet, 10, () => 0), [2, 1]);
});

test('evolves one individual, consumes materials, preserves health ratio, and retains spent skill uses across system changes', () => {
  const pet = { ...source, evolutions: [branch] };
  const different = { ...target, element: 1, starterSkillId: 11 };
  const slot = { instanceId: 'one', petId: pet.id, level: 12, hp: 50, maxHp: 100, exp: 42,
    learnedSkillIds: [1, 0], skillUses: { 0: 4, 1: 1, 11: 2 }, equippedItemId: 1 };
  const other = { ...slot, instanceId: 'two' };
  const save = { ...createPlayerSave(), party: [slot, other] };
  const mods = catalog(pet, different);
  const evolved = evolvePet(save, db, mods, slot.instanceId, target.id);
  assert.deepEqual(evolved.party[0], { ...slot, petId: target.id, hp: 70, maxHp: 140,
    learnedSkillIds: [11], legacySkillIds: [1, 0] });
  assert.deepEqual(evolved.party[1], other);
  assert.equal(evolved.inventory.find((item) => item.itemId === 20).qty, 1);
  assert.equal(save.inventory.find((item) => item.itemId === 20).qty, 3);
  assert.equal(evolvePet({ ...save, inventory: [] }, db, mods, slot.instanceId, target.id), undefined);
});
