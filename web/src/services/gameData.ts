import type {
  CustomItem,
  CustomPet,
  GameDatabase,
  GameEntry,
  GameMap,
  PlayerSaveState,
  StudioModState,
  TileDef,
} from '../types/game.ts';
import { assignPetInstanceIds, SURVEY_NPC_ID } from './gameplay.ts';
import { petFieldError } from './petCatalog.ts';
import { CATALOG_ID_LIMIT, PET_ELEMENTS, catalogError } from './studioSkills.ts';
import { imageSource, referencedArtwork } from './studioArtwork.ts';
import { isNativeEdits } from './nativeEdits.ts';
import { isMountProfiles } from './mountProfiles.ts';
import { isSkillArtworkCatalog } from './skillArtwork.ts';
import { isBattleAnimations, isBattleFacing } from './battleAnimation.ts';
import { validBattleDetail, validBattleHeight } from './battleSpriteSheet.ts';
import { readStudioSnapshot, writeStudioSnapshot } from './studioStorage.ts';
import { applySaveModChanges, STARTING_CURRENCY_MAX } from './studioSaveMod.ts';
import { isEncounterEdits } from './mapEncounters.ts';

export const GAMES_CATALOG: GameEntry[] = [
  {
    id: 'vqsv-6',
    title: 'Vương Quốc Sủng Vật - Liệt Hỏa',
    subtitle: 'RPG Thu Phục & Tiến Hóa Sủng Vật',
    version: 'Web Studio v1.0',
    nativeWidth: 240,
    nativeHeight: 320,
    iconUrl: '/assets/icon.png',
    coverUrl: '/assets/logo/0.png',
    description:
      'Phiên bản tái dựng từ J2ME nguyên bản (240×320) với 100 sủng vật, 70 kỹ năng và 94 bản đồ. Hỗ trợ chơi nhiều kích cỡ, chỉnh sửa vật phẩm, map và cốt truyện.',
    playable: true,
  },
  {
    id: 'coming-soon',
    title: 'Thêm Game Mới (Template)',
    subtitle: 'Sẵn sàng mở rộng kho game của bạn',
    version: 'Slot mở rộng',
    nativeWidth: 240,
    nativeHeight: 320,
    iconUrl: '/assets/logo/cwalogo.png',
    coverUrl: '/assets/logo/cwalogo.png',
    description:
      'Bạn có thể giải mã thêm game .jar khác hoặc tự tạo game mới và gắn vào cổng Game Portal này.',
    playable: false,
  },
];

const SAVE_STORAGE_KEY = 'vqsv_player_save_v1';
const SAVE_RECOVERY_KEY = 'vqsv_player_save_recovery_v1';

let cachedDb: GameDatabase | null = null;
const mapCache = new Map<number, GameMap>();
const modTileCache = new Map<number, TileDef[]>();
async function fetchData<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Không thể tải ${url} (${response.status})`);
  return response.json() as Promise<T>;
}

export async function loadGameDatabase(): Promise<GameDatabase> {
  if (cachedDb) return cachedDb;
  const [chs, npcDialog, db, modInfo, mapIndex, routes, encounterRooms] = await Promise.all([
    fetchData<GameDatabase['chs']>('/assets/script/chs.json'),
    fetchData<GameDatabase['npcDialog']>('/assets/script/npcDialog.json'),
    fetchData<GameDatabase['db']>('/assets/script/db.json'),
    fetchData<GameDatabase['modInfo']>('/assets/mod/modInfo.json'),
    fetchData<GameDatabase['mapIndex']>('/assets/map/index.json'),
    fetchData<[number, number, number, number, number, number][]>('/assets/map/portals.json'),
    fetchData<GameDatabase['encounterRooms']>('/assets/map/encounters.json'),
  ]);
  const originalPortals = routes.map(([fromMapId, x, y, toMapId, toX, toY]) => ({
    id: `door-${fromMapId}-${x}-${y}`, fromMapId, x, y, toMapId, toX, toY, label: '',
  }));
  cachedDb = { chs, npcDialog, db, modInfo, mapIndex, originalPortals, encounterRooms };
  return cachedDb;
}

export async function loadMap(mapId: number): Promise<GameMap> {
  if (mapCache.has(mapId)) return mapCache.get(mapId)!;
  const data = await fetchData<GameMap>(`/assets/map/map_${mapId}.json`);
  mapCache.set(mapId, data);
  return data;
}

export async function loadModTiles(tilesetId: number): Promise<TileDef[]> {
  if (modTileCache.has(tilesetId)) return modTileCache.get(tilesetId)!;
  const data = await fetchData<TileDef[]>(`/assets/mod/mod_${tilesetId}.json`);
  modTileCache.set(tilesetId, data);
  return data;
}

export function extractDefaultItems(gameDb: GameDatabase): CustomItem[] {
  const { chs, db } = gameDb;
  const items: CustomItem[] = [];
  const currency = ['gold', 'medal', 'unavailable'] as const;
  (db[3] || []).forEach((row, idx) => {
    items.push({
      id: idx + 1,
      category: idx < 12 ? 'equipment' : 'key',
      name: chs[row[0]] || `Vật phẩm #${row[0]}`,
      description: chs[row[2]] ?? '',
      price: row[3],
      currency: currency[row[4]] ?? 'unavailable',
      power: row[5] ?? 0,
      iconIdx: row[1],
    });
  });

  const effects: CustomItem['effect'][] = [
    'heal', 'fullHeal', 'energy', 'fullEnergy', 'restore', 'fullRestore',
    'support', 'revive', 'fullRevive', 'repel', 'hatch',
  ];
  (db[4] || []).forEach((row, idx) => {
    items.push({
      id: 19 + idx,
      category: idx < 4 ? 'capture' : 'consumable',
      name: chs[row[0]] || `Vật phẩm #${row[0]}`,
      description: chs[row[2]] ?? '',
      price: row[3],
      currency: currency[row[4]] ?? 'unavailable',
      power: row[6] ?? 0,
      iconIdx: row[1],
      effect: effects[idx - 4],
      guaranteedCapture: idx === 0,
    });
  });

  (db[5] || []).forEach((row, idx) => {
    items.push({
      id: 1000 + idx,
      category: 'key',
      name: chs[row[0]] ?? `Đạo cụ #${row[0]}`,
      description: chs[row[2]] ?? '',
      price: 0,
      power: 0,
      iconIdx: row[1],
      currency: 'unavailable',
    });
  });

  return items;
}

export function extractDefaultPets(gameDb: GameDatabase): CustomPet[] {
  const { chs, db } = gameDb;
  return (db[0] || []).map((row, idx) => ({
    id: idx,
    name: chs[row[0]] || `Sủng vật #${idx}`,
    element: row[1] ?? 0,
    hp: (row[4] ?? 10) * 10,
    atk: (row[5] ?? 10) * 2,
    def: (row[6] ?? 10) * 2,
    spd: (row[8] ?? 5) * 3,
    spriteId: row[17] ?? 86 + idx,
  }));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const isInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isText = (value: unknown): value is string => typeof value === 'string';
const listOf = (value: unknown, check: (entry: unknown) => boolean) =>
  Array.isArray(value) && value.every(check);
const fields = (value: unknown, integers: string[], strings: string[]) =>
  isRecord(value) && integers.every((key) => isInt(value[key])) && strings.every((key) => isText(value[key]));

function isStartChange(value: unknown) {
  if (!isRecord(value)) return false;
  if (value.category === 'pet') return isInt(value.petId) && isInt(value.level) &&
    (value.destination === undefined || value.destination === 'party' || value.destination === 'bank');
  if (!isInt(value.quantity) || (value.mode !== 'add' && value.mode !== 'set')) return false;
  return value.category === 'item' ? isInt(value.itemId)
    : value.category === 'currency' && (value.currency === 'gold' || value.currency === 'medal');
}

export function parsePlayerSave(raw: string): PlayerSaveState {
  const value: unknown = JSON.parse(raw);
  const isPet = (entry: unknown) => isRecord(entry) &&
    fields(entry, ['petId', 'level', 'hp', 'maxHp', 'exp'], []) &&
    (entry.instanceId === undefined || typeof entry.instanceId === 'string') &&
    Number(entry.level) > 0 && Number(entry.hp) <= Number(entry.maxHp) &&
    (entry.quality === undefined || isInt(entry.quality) && entry.quality >= 1 && entry.quality <= 5) &&
    ['bonusAtk', 'bonusDef', 'bonusHp', 'equippedItemId'].every((key) => entry[key] === undefined || isInt(entry[key])) &&
    ['learnedSkillIds', 'legacySkillIds'].every((key) => entry[key] === undefined || listOf(entry[key], isInt)) &&
    (entry.skillUses === undefined || (isRecord(entry.skillUses) && Object.values(entry.skillUses).every(isInt)));
  if (!isRecord(value) || !fields(value, ['mapId', 'x', 'y', 'gold', 'steps'], ['playerName', 'savedAt']) ||
      !['up', 'down', 'left', 'right'].includes(String(value.direction)) ||
      !listOf(value.party, isPet) || !(value.party as unknown[]).length ||
      !listOf(value.inventory, (entry) => fields(entry, ['itemId', 'qty'], [])) ||
      (value.storedPets !== undefined && !listOf(value.storedPets, isPet)) ||
      (value.defeatedTrainers !== undefined && !listOf(value.defeatedTrainers, isText)) ||
      (value.questProgress !== undefined && (!isRecord(value.questProgress) ||
        !Object.values(value.questProgress).every((status) => ['active', 'ready', 'complete'].includes(String(status))))) ||
      !['eggs', 'medal', 'eggWins', 'hatchedEggs', 'repelSteps'].every((key) => value[key] === undefined || isInt(value[key]))) {
    throw new Error('Save không hợp lệ');
  }
  const save = value as unknown as PlayerSaveState;
  if (new Set(save.inventory.map((slot) => slot.itemId)).size !== save.inventory.length) {
    throw new Error('Save có mã vật phẩm trùng lặp');
  }
  // Older Studio versions could grant an individual with zero maximum HP.
  const repairHp = (pet: PlayerSaveState['party'][number]) => pet.maxHp === 0 ? { ...pet, hp: 1, maxHp: 1 } : pet;
  return assignPetInstanceIds({ ...save, party: save.party.map(repairHp),
    ...(save.storedPets ? { storedPets: save.storedPets.map(repairHp) } : {}) });
}

export function parseStudioMods(raw: string, legacyStorage = false): StudioModState {
  return validateStudioMods(JSON.parse(raw), legacyStorage);
}

export function validateStudioMods(value: unknown, legacyStorage = false): StudioModState {
  const inRange = (input: unknown, max: number) => isInt(input) && input <= max;
  const catalog = (input: unknown, check: (entry: Record<string, unknown>) => boolean) =>
    input === undefined || isRecord(input) && Object.entries(input).every(([id, entry]) =>
      /^(0|[1-9]\d*)$/.test(id) && Number(id) <= CATALOG_ID_LIMIT && isRecord(entry) &&
      typeof entry.name === 'string' && Boolean(entry.name.trim()) && entry.name.length <= 100 &&
      (entry.archived === undefined || typeof entry.archived === 'boolean') && check(entry));
  if (!isRecord(value) ||
      !listOf(value.items, (entry) => isRecord(entry) &&
        fields(entry, ['id', 'price', 'power'], ['name', 'description']) &&
        ['consumable', 'capture', 'equipment', 'key'].includes(String(entry.category))) ||
      !listOf(value.pets, (entry) => isRecord(entry) && fields(entry, ['id'], ['name']) &&
        ['element', 'hp', 'atk', 'def', 'spd', 'spriteId'].every((key) =>
          legacyStorage ? typeof entry[key] === 'number' : isInt(entry[key])) &&
        ['isCustom', 'wild', 'archived'].every((key) => entry[key] === undefined || typeof entry[key] === 'boolean') &&
        ['portraitAssetId', 'battleAssetId'].every((key) => entry[key] === undefined || isText(entry[key]) && entry[key].length > 0) &&
        (entry.battleAnimations === undefined || isBattleAnimations(entry.battleAnimations)) &&
        (entry.battleHeight === undefined || validBattleHeight(entry.battleHeight)) &&
        (entry.battleFacing === undefined || isBattleFacing(entry.battleFacing)) &&
        (entry.battleDetail === undefined || validBattleDetail(entry.battleDetail)) &&
        ['portraitSpriteId', 'starterSkillId'].every((key) => entry[key] === undefined || isInt(entry[key])) &&
        (entry.skillGroup === undefined || inRange(entry.skillGroup, 3)) &&
        ['skillLevels', 'skillEffects'].every((key) => entry[key] === undefined || (isRecord(entry[key]) &&
          Object.entries(entry[key]).every(([id, amount]) => /^(0|[1-9]\d*)$/.test(id) && isInt(amount)))) &&
        (entry.evolutions === undefined || listOf(entry.evolutions, (branch) => isRecord(branch) &&
          fields(branch, ['targetId', 'level', 'quantity'], ['kind']) && ['evolution', 'mutation'].includes(String(branch.kind)) &&
          (branch.itemId === undefined || isInt(branch.itemId)))) &&
        (entry.speciesKey === undefined || typeof entry.speciesKey === 'string' && entry.speciesKey.length > 0)) ||
      (value.nextPetId !== undefined && !isInt(value.nextPetId)) ||
      (value.deletedPetIds !== undefined && !listOf(value.deletedPetIds, isInt)) ||
      (value.newGameChanges !== undefined && !listOf(value.newGameChanges, isStartChange)) ||
      !listOf(value.portals, (entry) => fields(entry, ['fromMapId', 'toMapId', 'x', 'y', 'toX', 'toY'], ['id', 'label'])) ||
      !listOf(value.npcs, (entry) => isRecord(entry) &&
        fields(entry, ['mapId', 'x', 'y', 'spriteId'], ['id', 'name', 'dialog']) &&
        (entry.assetId === undefined || isText(entry.assetId) && entry.assetId.length > 0) &&
        (entry.dialogIndex === undefined || isInt(entry.dialogIndex)) &&
        (entry.quest === undefined || isRecord(entry.quest) && fields(entry.quest, ['targetMapId', 'gold'], ['title']) &&
          (entry.quest.requiredPetId === undefined || isInt(entry.quest.requiredPetId)) &&
          (entry.quest.petReward === undefined || isRecord(entry.quest.petReward) && fields(entry.quest.petReward, ['petId', 'level'], []) &&
            inRange(entry.quest.petReward.level, 50) && Number(entry.quest.petReward.level) > 0)) &&
        (entry.challenge === undefined || isRecord(entry.challenge) && fields(entry.challenge, ['petId', 'level'], []) &&
          inRange(entry.challenge.level, 50) && Number(entry.challenge.level) > 0)) ||
      !isRecord(value.editedMaps) ||
      !Object.entries(value.editedMaps).every(([id, map]) => isRecord(map) && map.id === Number(id) &&
        fields(map, ['id', 'version', 'width', 'height', 'tileSize', 'tilesetId'], []) &&
        Number(map.width) > 0 && Number(map.height) > 0 && Number(map.tileSize) > 0 &&
        listOf(map.layers, (layer) => layer === null || (isRecord(layer) && isInt(layer.type) &&
          (layer.grid === undefined || listOf(layer.grid, (row) => listOf(row, (tile) => Number.isSafeInteger(tile)))) &&
          (layer.objects === undefined || listOf(layer.objects, (object) => isRecord(object) &&
            fields(object, ['tileIdx', 'transform'], []) && Number.isSafeInteger(object.x) && Number.isSafeInteger(object.y)))))) ||
      !isRecord(value.editedDialogs) || !Object.values(value.editedDialogs).every((lines) => listOf(lines, isText)) ||
      (value.nativeEdits !== undefined && !isNativeEdits(value.nativeEdits)) ||
      (value.mountProfiles !== undefined && !isMountProfiles(value.mountProfiles)) ||
      !isRecord(value.customAssets) || !Object.values(value.customAssets).every(isText) ||
      (value.skillArtwork !== undefined && !isSkillArtworkCatalog(value.skillArtwork)) ||
      (value.editedEncounters !== undefined && !isEncounterEdits(value.editedEncounters)) ||
      !catalog(value.elements, () => true) ||
      !catalog(value.skills, (skill) => inRange(skill.element, CATALOG_ID_LIMIT) &&
        inRange(skill.templateId, 69) && inRange(skill.power, 1000) && inRange(skill.tier, 3) &&
        inRange(skill.uses, 999) && Number(skill.uses) >= 1)) {
    throw new Error('Gói mod không hợp lệ');
  }
  const mods = value as unknown as StudioModState;
  if (legacyStorage) return mods;
  const speciesIds = new Set(mods.pets.map((pet) => pet.id));
  if (speciesIds.size !== mods.pets.length) throw new Error('Gói mod có mã loài sủng vật trùng lặp.');
  for (const pet of mods.pets) {
    const error = petFieldError(pet);
    if (error) throw new Error(`Sủng vật #${pet.id}. ${error}`);
  }
  if (mods.npcs.some(({ challenge, quest }) => [challenge?.petId, quest?.requiredPetId, quest?.petReward?.petId]
    .some((id) => id !== undefined && !speciesIds.has(id)))) {
    throw new Error('Gói mod có NPC tham chiếu đến loài sủng vật bị thiếu.');
  }
  const missingArtwork = referencedArtwork(mods).filter((id) => !imageSource(mods.customAssets, id));
  if (missingArtwork.length) throw new Error('Gói mod thiếu ảnh đã gán: ' + missingArtwork.join(', '));
  return mods;
}

export function normalizeStudioMods(mods: StudioModState, gameDb: GameDatabase): StudioModState {
  if (mods.itemSchema === 2) return mods;
  const defaults = extractDefaultItems(gameDb);
  const oldItems = new Map(mods.items.map((item) => [item.id, item]));
  const items = defaults.flatMap((item) => {
    if (item.id >= 1000) return oldItems.has(item.id) ? [] : [item];
    const old = oldItems.get(item.id);
    return old && !old.isCustom
      ? [{ ...item, name: old.name, description: old.description, iconIdx: old.iconIdx, iconId: old.iconId }]
      : [];
  });
  items.push(...mods.items.filter((item) => item.isCustom || item.id >= 60));

  const oldPortal = mods.portals.find((portal) =>
    portal.id === 'p-0-1' && portal.fromMapId === 0 && portal.x === 10 && portal.y === 8 && portal.toMapId === 1);
  const portals = oldPortal
    ? mods.portals.map((portal) => portal === oldPortal ? { ...portal, x: 9, y: 7 } : portal)
    : mods.portals;
  const npcs = mods.npcs.map((npc) => npc.id === SURVEY_NPC_ID && !npc.quest && oldPortal
    ? { ...npc, quest: { title: 'Khảo sát khu vực lân cận', targetMapId: 1, gold: 200 } }
    : npc);
  return {
    ...mods,
    itemSchema: 2,
    items,
    portals: oldPortal && !portals.some((portal) => portal.id === 'p-1-0')
      ? [...portals, { id: 'p-1-0', fromMapId: 1, x: 5, y: 5, toMapId: 0, toX: 8, toY: 7, label: 'Quay về' }]
      : portals,
    npcs,
  };
}

export async function loadStudioMods(gameDb: GameDatabase): Promise<StudioModState> {
  return restoreStudioMods(gameDb, await readStudioSnapshot());
}

export function restoreStudioMods(gameDb: GameDatabase, raw: StudioModState | string | null): StudioModState {
  try {
    if (raw) {
      const value = typeof raw === 'string' ? parseStudioMods(raw, true) : validateStudioMods(raw, true);
      const mods = normalizeStudioMods(value, gameDb);
      if ((mods.skills || mods.elements) && catalogError(gameDb, mods)) throw new Error('Danh mục hệ và chiêu không hợp lệ.');
      const originals = extractDefaultPets(gameDb);
      const pets = new Map<number, CustomPet>();
      for (const pet of mods.pets) {
        if (pets.has(pet.id)) continue;
        const original = originals[pet.id];
        pets.set(pet.id, { ...pet, isCustom: !original,
          name: pet.name.trim() || original?.name || `Sủng vật #${pet.id}`,
          element: isInt(pet.element) && (PET_ELEMENTS[pet.element] !== undefined || mods.elements?.[pet.element])
            ? pet.element : original?.element ?? 0,
          hp: isInt(pet.hp) && pet.hp > 0 ? pet.hp : original?.hp ?? 1,
          atk: isInt(pet.atk) ? pet.atk : original?.atk ?? 0,
          def: isInt(pet.def) ? pet.def : original?.def ?? 0,
          spd: isInt(pet.spd) ? pet.spd : original?.spd ?? 0,
          spriteId: isInt(pet.spriteId) ? pet.spriteId : original?.spriteId ?? 86 });
      }
      for (const original of originals) if (!pets.has(original.id)) pets.set(original.id, original);
      return { ...mods, pets: [...pets.values()] };
    }
  } catch {
    // fallback to defaults
  }
  return createStudioMods(gameDb);
}

export function createStudioMods(gameDb: GameDatabase): StudioModState {
  return {
    itemSchema: 2,
    items: extractDefaultItems(gameDb),
    pets: extractDefaultPets(gameDb),
    portals: [],
    npcs: [],
    editedMaps: {},
    editedDialogs: {},
    customAssets: {},
  };
}

export function addStudioQuestExample(mods: StudioModState): StudioModState {
  const examplePortals: StudioModState['portals'] = [
    { id: 'p-0-1', fromMapId: 0, x: 9, y: 7, toMapId: 1, toX: 5, toY: 5, label: 'Sang Map 1' },
    { id: 'p-1-0', fromMapId: 1, x: 5, y: 5, toMapId: 0, toX: 8, toY: 7, label: 'Quay về' },
  ];
  const exampleNpcs: StudioModState['npcs'] = [
    {
      id: SURVEY_NPC_ID, mapId: 0, x: 8, y: 6, name: 'Giáo Sư Hỏa Diệm', spriteId: 1,
      dialog: 'Chào mừng bạn đến với Vương Quốc Sủng Vật phiên bản Web Studio!',
      quest: { title: 'Khảo sát khu vực lân cận', targetMapId: 1, gold: 200 },
    },
    {
      id: 'npc-survey-trainer', mapId: 1, x: 7, y: 5, name: 'Người gác đường', spriteId: 1,
      dialog: 'Bạn có muốn đấu tập trước khi quay về không?', challenge: { petId: 4, level: 4 },
    },
  ];
  return {
    ...mods,
    portals: [...mods.portals, ...examplePortals.filter((portal) => !mods.portals.some((existing) =>
      existing.id === portal.id || (existing.fromMapId === portal.fromMapId && existing.x === portal.x && existing.y === portal.y)))],
    npcs: [...mods.npcs, ...exampleNpcs.filter((npc) => !mods.npcs.some((existing) =>
      existing.id === npc.id || (existing.mapId === npc.mapId && existing.x === npc.x && existing.y === npc.y)))],
  };
}

export async function saveStudioMods(state: StudioModState, clearPetDraft = false): Promise<void> {
  await writeStudioSnapshot(state, clearPetDraft);
}

export function createPlayerSave(): PlayerSaveState {
  return {
    playerName: 'Liệt Hỏa Sư',
    mapId: 0,
    x: 7,
    y: 7,
    direction: 'down',
    gold: 1000,
    steps: 0,
    party: [
      { instanceId: 'pet-1', petId: 0, level: 5, hp: 120, maxHp: 120, exp: 0, learnedSkillIds: [0] },
      { instanceId: 'pet-2', petId: 4, level: 5, hp: 135, maxHp: 135, exp: 0, learnedSkillIds: [0] },
    ],
    inventory: [
      { itemId: 23, qty: 5 },
      { itemId: 20, qty: 3 },
    ],
    savedAt: new Date().toISOString(),
  };
}

export function createStartingSave(mods: StudioModState) {
  return applySaveModChanges(createPlayerSave(), mods, mods.newGameChanges ?? [], STARTING_CURRENCY_MAX);
}

export function loadPlayerSave(): PlayerSaveState {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (raw) return parsePlayerSave(raw);
  } catch {
    // Invalid local data stays in storage until the player saves again.
  }
  return createPlayerSave();
}

export function hasPlayerSave(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    return raw !== null && Boolean(parsePlayerSave(raw));
  } catch {
    return false;
  }
}

export function savePlayerSave(save: PlayerSaveState): void {
  if (save.party.some((pet) => pet.maxHp === 0) || save.storedPets?.some((pet) => pet.maxHp === 0)) {
    throw new Error('Không thể lưu cá thể có HP tối đa bằng 0.');
  }
  const next = { ...save, savedAt: new Date().toISOString() };
  const serialized = JSON.stringify(next);
  parsePlayerSave(serialized);
  const previous = localStorage.getItem(SAVE_STORAGE_KEY);
  if (previous !== null && localStorage.getItem(SAVE_RECOVERY_KEY) === null) {
    try {
      parsePlayerSave(previous);
    } catch {
      localStorage.setItem(SAVE_RECOVERY_KEY, previous);
    }
  }
  localStorage.setItem(SAVE_STORAGE_KEY, serialized);
}

export function readSaveRecovery(): string | null {
  try {
    return localStorage.getItem(SAVE_RECOVERY_KEY);
  } catch {
    return null;
  }
}
