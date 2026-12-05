import type { CustomItem, CustomNpc, CustomPet, GameMap, PartyPetSlot, PlayerSaveState } from '../types/game';
import { speciesStarterSkills } from './petSkillbook.ts';

export const PARTY_LIMIT = 6;
export const STORAGE_LIMIT = 100;
export const LEVEL_LIMIT = 50;
export const SURVEY_NPC_ID = 'npc-1';

export function encounterMaxHp(baseHp: number, level: number) {
  return Math.max(40, Math.round(baseHp * level / 10));
}

export function hasWaterAccess(save: PlayerSaveState) {
  return save.questProgress?.[SURVEY_NPC_ID] === 'complete';
}

export function isWaterTile(map: GameMap, x: number, y: number) {
  return map.layers[0]?.grid?.[y]?.[x] === 2;
}

export function canEnterTile(map: GameMap, x: number, y: number, waterAccess = false) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
  const terrain = map.layers[0]?.grid?.[y]?.[x];
  return terrain !== 1 && (terrain !== 2 || waterAccess);
}

export function findSpawn(map: GameMap, x: number, y: number, npcs: CustomNpc[], waterAccess = false) {
  let best: { x: number; y: number } | undefined;
  let nearest = Infinity;
  for (let row = 0; row < map.height; row++) {
    for (let column = 0; column < map.width; column++) {
      const distance = Math.abs(x - column) + Math.abs(y - row);
      if (distance >= nearest || !canEnterTile(map, column, row, waterAccess)) continue;
      if (npcs.some((npc) => npc.mapId === map.id && npc.x === column && npc.y === row)) continue;
      best = { x: column, y: row };
      nearest = distance;
      if (distance === 0) return best;
    }
  }
  return best;
}

export function visitMap(save: PlayerSaveState, npcs: CustomNpc[]): PlayerSaveState {
  const progress = { ...save.questProgress };
  for (const npc of npcs) {
    if (progress[npc.id] === 'active' && npc.quest?.targetMapId === save.mapId) {
      progress[npc.id] = 'ready';
    }
  }
  return { ...save, questProgress: progress };
}

export function npcQuestDeliveryIssue(save: PlayerSaveState, npc: CustomNpc, pets: readonly CustomPet[]) {
  const quest = npc.quest;
  if (!quest) return;
  const required = quest.requiredPetId;
  if (required !== undefined) {
    const index = save.party.findIndex((slot) => slot.petId === required);
    if (index < 0) return 'Cần mang ' + (pets.find(({ id }) => id === required)?.name ?? 'Pet #' + required) + ' trong đội hình.';
    if (!save.party.some((slot, position) => position !== index && slot.hp > 0)) {
      return 'Đội hình cần còn ít nhất một sủng vật có HP sau khi giao.';
    }
  }
  if (quest.petReward) {
    if (!pets.some(({ id }) => id === quest.petReward?.petId)) return 'Không tìm thấy sủng vật phần thưởng.';
    if (required === undefined && save.party.length >= PARTY_LIMIT && (save.storedPets?.length ?? 0) >= STORAGE_LIMIT) {
      return 'Đội hình và ngân hàng đã đầy. Hãy chừa chỗ cho sủng vật phần thưởng.';
    }
  }
}

export function advanceNpcQuest(save: PlayerSaveState, npc: CustomNpc, pets: readonly CustomPet[] = []) {
  if (!npc.quest) return;
  const current = save.questProgress?.[npc.id];
  if (current === 'active' || current === 'complete') return;
  const complete = current === 'ready';
  if (complete && (npcQuestDeliveryIssue(save, npc, pets) || npc.challenge && !save.defeatedTrainers?.includes(npc.id))) return;
  let next = save;
  if (complete && npc.quest.requiredPetId !== undefined) {
    const party = [...save.party];
    party.splice(party.findIndex((slot) => slot.petId === npc.quest?.requiredPetId), 1);
    const lead = party.findIndex((slot) => slot.hp > 0);
    if (lead > 0) party.unshift(...party.splice(lead, 1));
    next = { ...next, party };
  }
  if (complete && npc.quest.petReward) {
    const { petId, level } = npc.quest.petReward;
    const pet = pets.find(({ id }) => id === petId);
    if (!pet) return;
    const received = receivePet(next, { petId, level, hp: pet.hp, maxHp: pet.hp, exp: 0, learnedSkillIds: speciesStarterSkills(pet) });
    if (!received) return;
    next = received;
  }
  return {
    ...next,
    gold: save.gold + (complete ? npc.quest.gold : 0),
    medal: (save.medal ?? 0) + (complete ? 1 : 0),
    questProgress: {
      ...save.questProgress,
      [npc.id]: complete ? 'complete' as const : 'active' as const,
    },
  };
}

export function assignPetInstanceIds(save: PlayerSaveState): PlayerSaveState {
  const seen = new Set<string>();
  const reserved = new Set([...save.party, ...(save.storedPets ?? [])].map((pet) => pet.instanceId).filter(Boolean));
  let sequence = 1;
  const identify = (pet: PartyPetSlot) => {
    if (pet.instanceId && !seen.has(pet.instanceId)) {
      seen.add(pet.instanceId);
      return pet;
    }
    while (reserved.has(`pet-${sequence}`)) sequence++;
    return { ...pet, instanceId: `pet-${sequence++}` };
  };
  return { ...save, party: save.party.map(identify),
    ...(save.storedPets ? { storedPets: save.storedPets.map(identify) } : {}) };
}

export function receivePet(save: PlayerSaveState, pet: Omit<PartyPetSlot, 'instanceId'>, destination: 'auto' | 'bank' = 'auto'): PlayerSaveState | undefined {
  if (!Number.isSafeInteger(pet.maxHp) || pet.maxHp < 1 ||
    !Number.isSafeInteger(pet.hp) || pet.hp < 0 || pet.hp > pet.maxHp) return;
  const used = new Set([...save.party, ...(save.storedPets ?? [])].map((entry) => entry.instanceId));
  let sequence = 1;
  while (used.has(`pet-${sequence}`)) sequence++;
  const identified = { ...pet, instanceId: `pet-${sequence}` };
  if (destination === 'auto' && save.party.length < PARTY_LIMIT) return { ...save, party: [...save.party, identified] };
  const stored = save.storedPets ?? [];
  if (stored.length < STORAGE_LIMIT) return { ...save, storedPets: [...stored, identified] };
}

export function reorderParty(save: PlayerSaveState, instanceId: string, position: number) {
  const index = save.party.findIndex((pet) => pet.instanceId === instanceId);
  if (index < 0 || position < 0 || position >= save.party.length || index === position) return;
  const party = [...save.party];
  const [pet] = party.splice(index, 1);
  party.splice(position, 0, pet);
  if (!party[0].hp) return;
  return { ...save, party };
}

export function storePartyPet(save: PlayerSaveState, instanceId: string) {
  const stored = save.storedPets ?? [];
  const pet = save.party.find((entry) => entry.instanceId === instanceId);
  if (!pet || stored.length >= STORAGE_LIMIT) return;
  const party = save.party.filter((entry) => entry.instanceId !== instanceId);
  const lead = party.findIndex((entry) => entry.hp > 0);
  if (lead < 0) return;
  if (lead > 0 && !party[0].hp) party.unshift(...party.splice(lead, 1));
  return { ...save, party, storedPets: [...stored, { ...pet, equippedItemId: undefined }] };
}

export function withdrawStoredPet(save: PlayerSaveState, instanceId: string) {
  const stored = save.storedPets ?? [];
  const pet = stored.find((entry) => entry.instanceId === instanceId);
  if (!pet || save.party.length >= PARTY_LIMIT) return;
  return { ...save, party: [...save.party, pet], storedPets: stored.filter((entry) => entry.instanceId !== instanceId) };
}

export function availableEquipment(save: PlayerSaveState, itemId: number) {
  const owned = save.inventory.find((entry) => entry.itemId === itemId)?.qty ?? 0;
  const equipped = [...save.party, ...(save.storedPets ?? [])].filter((pet) => pet.equippedItemId === itemId).length;
  return Math.max(0, owned - equipped);
}

export function setPetEquipment(save: PlayerSaveState, instanceId: string, item?: CustomItem) {
  const pet = save.party.find((entry) => entry.instanceId === instanceId);
  if (!pet || (item && (item.category !== 'equipment' || item.id === pet.equippedItemId || !availableEquipment(save, item.id)))) return;
  return { ...save, party: save.party.map((entry) => entry.instanceId === instanceId
    ? { ...entry, equippedItemId: item?.id } : entry) };
}

export const experienceToNextLevel = (level: number) => level * 50;

export function applyPetConsumable(save: PlayerSaveState, instanceId: string, item: CustomItem, skillRows: number[][]) {
  const active = save.party.find((pet) => pet.instanceId === instanceId);
  const effect = item.effect ?? 'heal';
  if (!active || item.category !== 'consumable' || ['repel', 'hatch', 'support'].includes(effect)) return;
  const revive = effect === 'revive' || effect === 'fullRevive';
  if ((active.hp === 0) !== revive) return;
  const inventory = consumeItem(save, item.id);
  if (!inventory) return;
  const energyOnly = effect === 'energy' || effect === 'fullEnergy';
  const fullHp = ['fullHeal', 'fullRestore', 'fullRevive'].includes(effect);
  const restoresEnergy = energyOnly || revive || effect === 'restore' || effect === 'fullRestore';
  const fullEnergy = ['fullEnergy', 'fullRestore', 'fullRevive'].includes(effect);
  const hp = energyOnly ? active.hp : fullHp ? active.maxHp : Math.min(active.maxHp, active.hp + item.power);
  const skillUses = restoresEnergy && active.skillUses
    ? Object.fromEntries(Object.entries(active.skillUses).map(([id, used]) => [id, fullEnergy ? 0 : Math.max(0,
      used - Math.max(1, Math.ceil((skillRows[Number(id)]?.[5] ?? 0) * (energyOnly ? item.power : 20) / 100)))]))
    : active.skillUses;
  if (hp === active.hp && !Object.keys(active.skillUses ?? {}).some((id) =>
    skillUses?.[Number(id)] !== active.skillUses?.[Number(id)])) return;
  return { ...save, inventory, party: save.party.map((pet) => pet.instanceId === instanceId ? { ...pet, hp, skillUses } : pet) };
}

export function captureChance(item: CustomItem, hp: number, maxHp: number, level: number) {
  if (item.guaranteedCapture) return 1;
  const ratio = Math.min(1, Math.max(0, hp / Math.max(1, maxHp)));
  return Math.min(0.95, Math.max(0.01, (0.20 + (1 - ratio) * 0.55) * item.power / 100 - (level - 1) * 0.003));
}

export function consumeItem(save: PlayerSaveState, id: number) {
  if (!save.inventory.some((entry) => entry.itemId === id && entry.qty > 0)) return;
  return save.inventory
    .map((entry) => entry.itemId === id ? { ...entry, qty: entry.qty - 1 } : entry)
    .filter((entry) => entry.qty > 0);
}

export const eggWinsNeeded = (save: PlayerSaveState) => (save.hatchedEggs ?? 0) === 0 ? 10 : 30;

const advantage = [1, 2, 3, 0, 5, 6, 4];

export function elementalMultiplier(attacker: number, defender: number) {
  if (advantage[attacker] === defender) return 1.3;
  if (advantage[defender] === attacker) return 0.75;
  return 1;
}

export function petStats(attack: number, defense: number, slot: PartyPetSlot, equipment?: CustomItem) {
  let atk = attack + slot.level * 3 + (slot.bonusAtk ?? 0);
  let def = defense + slot.level + (slot.bonusDef ?? 0);
  if (equipment?.category === 'equipment') {
    if (equipment.isCustom) atk += equipment.power;
    else if (equipment.id === 2 || (equipment.id === 1 && slot.hp * 10 < slot.maxHp * 3)) {
      atk = Math.round(atk * (1 + equipment.power / 100));
    } else if (equipment.id === 3 || equipment.id === 4) {
      def = Math.round(def * (1 + equipment.power / 100));
    }
  }
  return { atk, def };
}
