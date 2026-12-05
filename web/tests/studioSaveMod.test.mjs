import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createPlayerSave, createStartingSave, createStudioMods, parsePlayerSave, parseStudioMods } from '../src/services/gameData.ts';
import { applySaveModChanges, modItemQuantity } from '../src/services/studioSaveMod.ts';
import { advanceNpcQuest, npcQuestDeliveryIssue, receivePet, STORAGE_LIMIT, visitMap } from '../src/services/gameplay.ts';

const asset = (name) => JSON.parse(readFileSync(new URL('../public/assets/script/' + name + '.json', import.meta.url)));
const mods = createStudioMods({ db: asset('db'), chs: asset('chs') });
const addItem = (itemId, quantity) => ({ category: 'item', itemId, quantity, mode: 'add' });
const setItem = (itemId, quantity) => ({ category: 'item', itemId, quantity, mode: 'set' });
const deposit = (petId, level) => ({ category: 'pet', petId, level });

test('NPC quest waits for the requested pet and a win before an atomic one-time reward', () => {
  const npc = { id: 'quest-pet', quest: { title: 'Giao pet', targetMapId: 5, gold: 200,
    requiredPetId: 4, petReward: { petId: 48, level: 7 } }, challenge: { petId: 0, level: 1 } };
  const original = createPlayerSave();
  const started = advanceNpcQuest(original, npc, mods.pets);
  assert.equal(started.questProgress[npc.id], 'active');
  const ready = visitMap({ ...started, mapId: 5 }, [npc]);
  assert.equal(ready.questProgress[npc.id], 'ready');
  const absent = { ...ready, party: ready.party.slice(0, 1), defeatedTrainers: [npc.id] };
  assert.match(npcQuestDeliveryIssue(absent, npc, mods.pets), /Cần mang/);
  assert.equal(advanceNpcQuest(absent, npc, mods.pets), undefined);
  const only = { ...absent, party: ready.party.slice(1) };
  assert.match(npcQuestDeliveryIssue(only, npc, mods.pets), /ít nhất một/);
  assert.equal(advanceNpcQuest(ready, npc, mods.pets), undefined);
  const won = { ...ready, defeatedTrainers: [npc.id] };
  const completed = advanceNpcQuest(won, npc, mods.pets);
  assert.deepEqual(completed.party.map(({ petId, level }) => [petId, level]), [[0, 5], [48, 7]]);
  assert.equal(completed.party[0], ready.party[0]);
  assert.equal(completed.gold, original.gold + 200);
  assert.equal(completed.medal, (original.medal ?? 0) + 1);
  assert.equal(advanceNpcQuest(completed, npc, mods.pets), undefined);
  assert.deepEqual(original.party.map(({ petId }) => petId), [0, 4]);
});

test('NPC reward goes to the bank or waits for capacity without consuming the reward', () => {
  const npc = { id: 'gift', quest: { title: 'Tặng pet', targetMapId: 5, gold: 10, petReward: { petId: 48, level: 5 } } };
  const original = createPlayerSave();
  const ready = { ...original, party: Array.from({ length: 6 }, (_, index) => ({ ...original.party[0], instanceId: 'team-' + index })),
    questProgress: { gift: 'ready' } };
  const completed = advanceNpcQuest(ready, npc, mods.pets);
  assert.equal(completed.party.length, 6);
  assert.equal(completed.storedPets[0].petId, 48);
  const full = { ...ready, storedPets: Array.from({ length: STORAGE_LIMIT }, (_, index) => ({
    ...original.party[0], instanceId: 'bank-' + index,
  })) };
  assert.match(npcQuestDeliveryIssue(full, npc, mods.pets), /đã đầy/);
  assert.equal(advanceNpcQuest(full, npc, mods.pets), undefined);
  assert.equal(full.questProgress.gift, 'ready');
});

test('adds two separate instances directly to the bank while keeping the active party and skill uses', () => {
  const save = createPlayerSave();
  save.party[0].skillUses = { 0: 6 };
  const oldStored = receivePet(save, { petId: 0, level: 5, hp: 30, maxHp: 40, exp: 12,
    learnedSkillIds: [0], skillUses: { 0: 8 } }, 'bank');
  const { save: next } = applySaveModChanges(oldStored, mods, [deposit(0, 27), deposit(0, 28)]);
  assert.equal(next.party, save.party);
  assert.deepEqual(next.storedPets.slice(0,1), oldStored.storedPets);
  assert.notEqual(next.storedPets[1].instanceId, next.storedPets[2].instanceId);
  assert.deepEqual(next.storedPets.slice(1).map(pet => [pet.level, pet.hp, pet.learnedSkillIds]), [[27, 40, [0]], [28, 40, [0]]]);
  assert.deepEqual(parsePlayerSave(JSON.stringify(next)), next);
});

test('changes quantities without duplicating slots, altering other items, or stripping equipment', () => {
  const save = createPlayerSave();
  save.party[0].equippedItemId = 1;
  save.inventory.push({ itemId: 1, qty: 1 });
  assert.match(applySaveModChanges(save, mods, [setItem(1, 0)]).error, /đang được trang bị/);
  const { save: edited } = applySaveModChanges(save, mods, [addItem(23, 18), setItem(20, 0)]);
  assert.equal(edited.inventory.find(item => item.itemId === 23).qty, 23);
  assert.equal(edited.inventory.filter(item => item.itemId === 23).length, 1);
  assert.equal(edited.inventory.some(item => item.itemId === 20), false);
  assert.equal(edited.party[0].equippedItemId, 1);
  assert.equal(save.inventory.find(item => item.itemId === 23).qty, 5);
  assert.match(applySaveModChanges(save, mods, [addItem(23, Number.MAX_SAFE_INTEGER)]).error, /giới hạn/);
});

test('edits eggs through the hatching counter and preserves in-progress wins when adding eggs', () => {
  const egg = mods.items.find(item => item.id === 1000);
  const save = { ...createPlayerSave(), eggs: 1, eggWins: 7 };
  const { save: added } = applySaveModChanges(save, mods, [addItem(1000, 2)]);
  assert.equal(modItemQuantity(added, egg), 3);
  assert.equal(added.eggWins, 7);
  assert.equal(added.inventory, save.inventory);
  const { save: removed } = applySaveModChanges(added, mods, [setItem(1000, 0)]);
  assert.equal(removed.eggWins, 0);
});

test('rejects an invalid queued operation without updating the original save', () => {
  const save = createPlayerSave();
  save.storedPets = Array.from({ length: STORAGE_LIMIT }, (_, i) => ({ ...save.party[0], instanceId: 'original-' + i }));
  assert.match(applySaveModChanges(save, mods, [addItem(23, 2), deposit(0, 5)]).error, /đã đầy/);
  assert.equal(save.inventory[0].qty, 5);
  assert.equal(save.storedPets.length, STORAGE_LIMIT);
  assert.match(applySaveModChanges(save, mods, [deposit(0, 51)]).error, /phải từ 1 đến 50/);
});

test('stages gold and medals independently, preserving other legacy save fields', () => {
  const save = { ...createPlayerSave(), questProgress: { 'npc-1': 'complete' }, defeatedTrainers: ['trainer-1'] };
  save.party[0].skillUses = { 0: 7 };
  const { save: changed } = applySaveModChanges(save, mods, [
    { category: 'currency', currency: 'gold', mode: 'add', quantity: 5000 },
    { category: 'currency', currency: 'medal', mode: 'add', quantity: 15 },
    { category: 'currency', currency: 'medal', mode: 'set', quantity: 7 },
  ]);
  assert.deepEqual(changed, { ...save, gold: save.gold + 5000, medal: 7 });
  assert.deepEqual(parsePlayerSave(JSON.stringify(changed)), changed);
  assert.equal(save.medal, undefined);
  const { save: cleared } = applySaveModChanges(changed, mods, [{ category: 'currency', currency: 'gold', mode: 'set', quantity: 0 }]);
  assert.equal(cleared.gold, 0);
  assert.equal(cleared.medal, 7);
  assert.match(applySaveModChanges(save, mods, [{ category: 'currency', currency: 'medal', mode: 'set', quantity: -1 }]).error, /nguyên hợp lệ/);
  assert.match(applySaveModChanges(save, mods, [{ category: 'currency', currency: 'gold', mode: 'add', quantity: Number.MAX_SAFE_INTEGER }]).error, /giới hạn/);
});

test('replays saved starter changes on independent new games and preserves the current save', () => {
  const current = { ...createPlayerSave(), gold: 8000, steps: 32, questProgress: { survey: 'complete' } };
  const change = { ...mods, newGameChanges: [
    { category: 'currency', currency: 'gold', mode: 'set', quantity: 25000 },
    { category: 'currency', currency: 'medal', mode: 'set', quantity: 15 },
    addItem(23, 10),
    { ...deposit(0, 12), destination: 'party' },
    { ...deposit(0, 13), destination: 'bank' },
  ] };
  const imported = parseStudioMods(JSON.stringify(change));
  assert.deepEqual(imported.newGameChanges, change.newGameChanges);
  const { save: first } = createStartingSave(imported);
  const { save: second } = createStartingSave(imported);
  assert.deepEqual([first.gold, first.medal, first.steps, first.questProgress], [25000, 15, 0, undefined]);
  assert.equal(first.inventory.find(({ itemId }) => itemId === 23).qty, 15);
  assert.equal(first.party.at(-1).level, 12);
  assert.equal(first.storedPets[0].level, 13);
  assert.notEqual(first.party.at(-1).instanceId, first.storedPets[0].instanceId);
  first.party.at(-1).level = 50;
  assert.equal(second.party.at(-1).level, 12);
  assert.deepEqual([current.gold, current.steps, current.questProgress], [8000, 32, { survey: 'complete' }]);
  assert.equal(createStartingSave(mods).save.gold, 1000);
});

test('rejects an invalid saved starter plan before creating a new save', () => {
  const malformed = { ...mods, newGameChanges: [{ ...deposit(0, 5), destination: 'other' }] };
  assert.throws(() => parseStudioMods(JSON.stringify(malformed)), /Gói mod không hợp lệ/);
  const missing = { ...mods, newGameChanges: [addItem(99999, 1)] };
  assert.match(createStartingSave(missing).error, /Vật phẩm không còn/);
  const overfull = { ...mods, newGameChanges: Array.from({ length: 5 }, () => ({ ...deposit(0, 5), destination: 'party' })) };
  assert.match(createStartingSave(overfull).error, /Đội hình sủng vật đã đầy/);
});
