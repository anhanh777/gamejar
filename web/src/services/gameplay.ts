import { CustomItem, CustomNpc, GameMap, PartyPetSlot, PlayerSaveState } from '../types/game';

export const PARTY_LIMIT = 6;
export const STORAGE_LIMIT = 100;
export const LEVEL_LIMIT = 50;
export const SURVEY_NPC_ID = 'npc-1';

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

export function advanceNpcQuest(save: PlayerSaveState, npc: CustomNpc) {
  if (!npc.quest) return;
  const current = save.questProgress?.[npc.id];
  if (current === 'active' || current === 'complete') return;
  const complete = current === 'ready';
  return {
    ...save,
    gold: save.gold + (complete ? npc.quest.gold : 0),
    medal: (save.medal ?? 0) + (complete ? 1 : 0),
    questProgress: {
      ...save.questProgress,
      [npc.id]: complete ? 'complete' as const : 'active' as const,
    },
  };
}

export function receivePet(save: PlayerSaveState, pet: PartyPetSlot): PlayerSaveState | undefined {
  if (save.party.length < PARTY_LIMIT) return { ...save, party: [...save.party, pet] };
  const stored = save.storedPets ?? [];
  if (stored.length < STORAGE_LIMIT) return { ...save, storedPets: [...stored, pet] };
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
