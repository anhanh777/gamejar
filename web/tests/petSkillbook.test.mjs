import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { encounterSkills, initializePetSkillbooks, learnedPetSkills, learnPetSkill, movePetSkill,
  skillCapacityAt, speciesSkills } from '../src/services/petSkillbook.ts';

const db = JSON.parse(readFileSync(new URL('../public/assets/script/db.json', import.meta.url)));
const chs = JSON.parse(readFileSync(new URL('../public/assets/script/chs.json', import.meta.url)));
const gameDb = { db, chs };
const mods = { pets: db[0].map((row, id) => ({ id, element: row[1] })) };
const fox = mods.pets[4];
const slot = (attributes) => ({ instanceId: 'pet-1', petId: fox.id, level: 10,
  hp: 90, maxHp: 135, exp: 5, ...attributes });

test('original species groups and level milestones determine learning and capacity', () => {
  assert.deepEqual([1, 9, 10, 20, 30, 40, 50].map(skillCapacityAt), [1, 1, 2, 3, 4, 5, 5]);
  const byId = (pet, id) => speciesSkills(gameDb, pet).find((skill) => skill.id === id)?.requiredLevel;
  assert.equal(byId(fox, 0), 1);
  assert.equal(byId(fox, 3), 20);
  assert.equal(byId(fox, 6), 40);
  assert.equal(byId(fox, 8), undefined);
  assert.equal(byId(mods.pets[5], 8), 30);
  assert.equal(learnPetSkill(gameDb, fox, slot({ learnedSkillIds: [0] }), 3), undefined);
  assert.equal(learnPetSkill(gameDb, fox, slot({ learnedSkillIds: [0, 1] }), 2), undefined);
  assert.equal(learnPetSkill(gameDb, fox, slot({ learnedSkillIds: [0], level: 50 }), 8), undefined);
  assert.equal(learnPetSkill(gameDb, fox, slot({ learnedSkillIds: [0] }), 10), undefined);
});

test('save migration keeps counters of all skills and allows overflow to be restored', () => {
  const first = slot({ level: 41, skillUses: { 0: 5, 1: 6, 2: 3, 3: 2, 6: 7, 8: 2 } });
  const second = slot({ instanceId: 'pet-2', skillUses: { 1: 2 } });
  const save = { party: [first], storedPets: [second] };
  const migrated = initializePetSkillbooks(save, gameDb, mods);
  const [migratedFirst] = migrated.party;
  assert.deepEqual(migratedFirst.learnedSkillIds, [0, 1, 2, 3, 6]);
  assert.equal(migratedFirst.skillUses, first.skillUses);
  assert.equal(migrated.storedPets[0].skillUses, second.skillUses);
  assert.deepEqual(migrated.storedPets[0].learnedSkillIds, [0, 1, 2]);
  assert.equal(learnPetSkill(gameDb, fox, migratedFirst, 8), undefined);
  const swapped = learnPetSkill(gameDb, fox, migratedFirst, 8, 0);
  assert.deepEqual(swapped.learnedSkillIds, [8, 1, 2, 3, 6]);
  assert.equal(learnedPetSkills(gameDb, fox, swapped)[0].remaining, 13);
  assert.equal(learnedPetSkills(gameDb, fox, learnPetSkill(gameDb, fox, swapped, 0, 8))[0].remaining, 40);
  assert.equal(initializePetSkillbooks(migrated, gameDb, mods), migrated);
});

test('learning and reordering preserve uses and affect only the chosen individual', () => {
  const first = slot({ learnedSkillIds: [0], skillUses: { 0: 4 } });
  const second = slot({ instanceId: 'pet-2', learnedSkillIds: [0, 2], skillUses: { 2: 8 } });
  const learned = learnPetSkill(gameDb, fox, first, 1);
  assert.deepEqual(learned.learnedSkillIds, [0, 1]);
  assert.equal(learnPetSkill(gameDb, fox, learned, 1), undefined);
  const moved = movePetSkill(gameDb, fox, learned, 1, -1);
  assert.deepEqual(learnedPetSkills(gameDb, fox, moved).map(({ id, remaining }) => [id, remaining]), [[1, 45], [0, 41]]);
  assert.equal(movePetSkill(gameDb, fox, moved, 1, -1), undefined);
  assert.deepEqual(learnedPetSkills(gameDb, fox, second).map(({ id, remaining }) => [id, remaining]), [[0, 45], [2, 37]]);
});

test('encounters use a level-appropriate book of unique learnable skills', () => {
  assert.deepEqual(encounterSkills(gameDb, fox, 5), [0]);
  const learned = encounterSkills(gameDb, fox, 40, () => 0);
  assert.equal(new Set(learned).size, 5);
  assert.equal(learned[0], 0);
  assert(learned.every((id) => speciesSkills(gameDb, fox).some((entry) => entry.id === id && entry.requiredLevel <= 40)));
});
