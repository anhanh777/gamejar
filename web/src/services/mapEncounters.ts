import type { EncounterConfig, EncounterRoll, EncounterRoom, EncounterTerrain, GameDatabase, StudioModState } from '../types/game.ts';

export const encounterTerrains: { id: EncounterTerrain; name: string }[] = [
  { id: 0, name: 'Đất' }, { id: 2, name: 'Nước' }, { id: 1, name: 'Địa hình 1' }, { id: 4, name: 'Địa hình 4' },
];
export const encounterQualityFactors = [90, 95, 100, 110, 125];
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const inRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

export function isEncounterTerrain(value: unknown): value is EncounterTerrain {
  return encounterTerrains.some(({ id }) => id === value);
}

export function isEncounterConfig(value: unknown): value is EncounterConfig {
  if (!isRecord(value)) return false;
  const { enabled, minLevel, maxLevel, species } = value;
  return typeof enabled === 'boolean' && inRange(minLevel, 1, 50) && inRange(maxLevel, Number(minLevel), 50) &&
    Array.isArray(species) && species.length <= 8190 && (!enabled || species.length > 0) &&
    species.every((entry: unknown) => isRecord(entry) && inRange(entry.petId, 0, 32767) &&
      isEncounterTerrain(entry.terrain) && inRange(entry.minQuality, 1, 5) && inRange(entry.maxQuality, Number(entry.minQuality), 5));
}

export function isEncounterEdits(value: unknown): value is NonNullable<StudioModState['editedEncounters']> {
  return isRecord(value) && Object.entries(value).every(([id, config]) => /^(0|[1-9]\d*)$/.test(id) &&
    inRange(Number(id), 0, 32767) && isEncounterConfig(config));
}

export function encounterEditError(gameDb: GameDatabase, mods: StudioModState) {
  for (const [id, config] of Object.entries(mods.editedEncounters ?? {})) {
    if (!gameDb.encounterRooms?.some((room) => room.id === Number(id))) return 'Không tìm thấy phòng JAR #' + id + '.';
    if (config.species.some(({ petId }) => !mods.pets.some((pet) => pet.id === petId))) return 'Phòng #' + id + ' có mã sủng vật không tồn tại.';
  }
}

export function roomEncounters(room: EncounterRoom, mods: StudioModState) {
  return mods.editedEncounters?.[room.id] ?? room.original;
}

export function mapEncounterRoom(gameDb: GameDatabase, mapId: number, roomId?: number) {
  const rooms = gameDb.encounterRooms?.filter((room) => room.mapId === mapId) ?? [];
  if (roomId !== undefined) return rooms.find((room) => room.id === roomId);
  return rooms.length === 1 ? rooms[0] : undefined;
}

export function encounterPool(config: EncounterConfig, mods: StudioModState, terrain: EncounterTerrain) {
  return config.species.filter((entry) => entry.terrain === terrain &&
    mods.pets.some((pet) => pet.id === entry.petId && !pet.archived));
}

export function rollEncounter(config: EncounterConfig, mods: StudioModState, terrain: EncounterTerrain,
  petId?: number, random = Math.random): EncounterRoll | undefined {
  if (!isEncounterConfig(config) || (!config.enabled && petId === undefined)) return;
  const pool = encounterPool(config, mods, terrain).filter((entry) => petId === undefined || entry.petId === petId);
  const entry = pool[Math.floor(random() * pool.length)];
  if (!entry) return;
  const range = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  return { petId: entry.petId, level: range(config.minLevel, config.maxLevel), quality: range(entry.minQuality, entry.maxQuality) };
}

export function encounterDistance(room: EncounterRoom, random = Math.random) {
  return room.scene === 4 && room.room === 1 ? 4 + Math.floor(random() * 5) : 40 + Math.floor(random() * 61);
}
