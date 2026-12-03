import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPetConsumable, assignPetInstanceIds, availableEquipment, PARTY_LIMIT, receivePet,
  reorderParty, setPetEquipment, STORAGE_LIMIT, storePartyPet, withdrawStoredPet } from '../src/services/gameplay.ts';

const pet = (fields) => ({ petId: 4, level: 5, hp: 85, maxHp: 135, exp: 16, ...fields });
const legacy = () => ({ playerName: 'Legacy', mapId: 1, gold: 550,
  party: [pet({ hp: 30, exp: 80, skillUses: { 1: 6 }, equippedItemId: 2 }), pet({ hp: 68 })],
  storedPets: [pet({ hp: 100, exp: 39, bonusAtk: 5 })], inventory: [{ itemId: 2, qty: 1 }, { itemId: 23, qty: 2 }],
});

test('assigns and preserves distinct identities across old saves, duplicates and JSON reloads', () => {
  const save = legacy();
  const migrated = assignPetInstanceIds(save);
  assert.equal(new Set([...migrated.party, ...migrated.storedPets].map((entry) => entry.instanceId)).size, 3);
  assert.deepEqual(migrated.party.map(({ instanceId, ...entry }) => entry), save.party);
  assert.deepEqual(migrated.storedPets.map(({ instanceId, ...entry }) => entry), save.storedPets);
  assert.deepEqual(assignPetInstanceIds(JSON.parse(JSON.stringify(migrated))), migrated);
  const corrupted = assignPetInstanceIds({ ...save, party: [pet({ instanceId: 'pet-2' }), pet({ instanceId: 'pet-2' })] });
  assert.equal(corrupted.party[0].instanceId, 'pet-2');
  assert.notEqual(corrupted.party[0].instanceId, corrupted.party[1].instanceId);
});

test('reorders, deposits and withdraws exactly the chosen pet of the same species', () => {
  const save = assignPetInstanceIds(legacy());
  const [first, second] = save.party;
  const reordered = reorderParty(save, second.instanceId, 0);
  assert.deepEqual(reordered.party, [second, first]);
  const deposited = storePartyPet(reordered, first.instanceId);
  assert.deepEqual(deposited.party, [second]);
  assert.equal(availableEquipment(deposited, 2), 1);
  assert.deepEqual(deposited.inventory, save.inventory);
  assert.deepEqual(deposited.storedPets[1], { ...first, equippedItemId: undefined });
  const withdrawn = withdrawStoredPet(deposited, first.instanceId);
  assert.deepEqual(withdrawn.party, [second, { ...first, equippedItemId: undefined }]);
  assert.deepEqual(withdrawn.storedPets, save.storedPets);
});

test('equipment accounting and medicine target the instance and leave the other pet alone', () => {
  const save = assignPetInstanceIds(legacy());
  const [first, second] = save.party;
  const gear = { id: 2, category: 'equipment' };
  const potion = { id: 23, category: 'consumable', effect: 'heal', power: 50 };
  assert.equal(setPetEquipment(save, second.instanceId, gear), undefined);
  const swapped = setPetEquipment(setPetEquipment(save, first.instanceId), second.instanceId, gear);
  assert.equal(swapped.party[0].equippedItemId, undefined);
  assert.equal(swapped.party[1].equippedItemId, 2);
  const healed = applyPetConsumable(swapped, second.instanceId, potion, []);
  assert.equal(healed.party[1].hp, 118);
  assert.deepEqual(healed.party[0], swapped.party[0]);
  assert.equal(healed.inventory.find((item) => item.itemId === potion.id).qty, 1);
  assert.equal(applyPetConsumable(healed, healed.storedPets[0].instanceId, potion, []), undefined);
});

test('protects the last living pet and honors party and bank capacity', () => {
  const save = assignPetInstanceIds({ ...legacy(), party: [pet(), pet({ hp: 0 })] });
  const [alive, fainted] = save.party;
  assert.equal(storePartyPet(save, alive.instanceId), undefined);
  assert.equal(reorderParty(save, fainted.instanceId, 0), undefined);
  const fullParty = assignPetInstanceIds({ ...save, party: Array.from({ length: PARTY_LIMIT }, () => pet()) });
  assert.equal(withdrawStoredPet(fullParty, fullParty.storedPets[0].instanceId), undefined);
  const received = receivePet(fullParty, pet());
  assert.equal(received.storedPets.length, fullParty.storedPets.length + 1);
  const fullBank = assignPetInstanceIds({ ...fullParty, storedPets: Array.from({ length: STORAGE_LIMIT }, () => pet()) });
  assert.equal(receivePet(fullBank, pet()), undefined);
  assert.equal(storePartyPet(fullBank, fullBank.party[0].instanceId), undefined);
});
