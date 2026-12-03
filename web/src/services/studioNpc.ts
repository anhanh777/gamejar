import type { CustomNpc, GameMap, PlayerSaveState, StudioModState } from '../types/game.ts';
import { canEnterTile, findSpawn, hasWaterAccess } from './gameplay.ts';
import type { StudioImages } from './studioArtwork.ts';

export function withNpcDraft(mods: StudioModState, npc: CustomNpc, images: StudioImages): StudioModState {
  return {
    ...mods,
    customAssets: { ...mods.customAssets, ...images },
    npcs: npc.id ? mods.npcs.map((entry) => entry.id === npc.id ? npc : entry)
      : [...mods.npcs, { ...npc, id: 'npc-' + crypto.randomUUID() }],
  };
}

export function npcTestSpawn(map: GameMap, npc: CustomNpc, mods: StudioModState, save: PlayerSaveState) {
  const waterAccess = hasWaterAccess(save);
  const neighbors = [
    { x: npc.x, y: npc.y + 1, direction: 'up' }, { x: npc.x, y: npc.y - 1, direction: 'down' },
    { x: npc.x + 1, y: npc.y, direction: 'left' }, { x: npc.x - 1, y: npc.y, direction: 'right' },
  ] as const;
  const face = neighbors.find(({ x, y }) => canEnterTile(map, x, y, waterAccess) &&
    !mods.npcs.some((entry) => entry.mapId === map.id && entry.x === x && entry.y === y));
  const spawn = face ?? findSpawn(map, npc.x, npc.y, mods.npcs, waterAccess);
  return spawn && { ...spawn, mapId: map.id, direction: face?.direction ?? 'down' as const };
}
