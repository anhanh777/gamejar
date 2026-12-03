import {
  CustomItem,
  CustomPet,
  GameDatabase,
  GameEntry,
  GameMap,
  PlayerSaveState,
  StudioModState,
  TileDef,
} from '../types/game';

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

const MOD_STORAGE_KEY = 'vqsv_studio_mods_v1';
const SAVE_STORAGE_KEY = 'vqsv_player_save_v1';

let cachedDb: GameDatabase | null = null;
const mapCache = new Map<number, GameMap>();
const modTileCache = new Map<number, TileDef[]>();

export async function loadGameDatabase(): Promise<GameDatabase> {
  if (cachedDb) return cachedDb;
  const [chs, npcDialog, db, modInfo, mapIndex] = await Promise.all([
    fetch('/assets/script/chs.json').then((r) => r.json()),
    fetch('/assets/script/npcDialog.json').then((r) => r.json()),
    fetch('/assets/script/db.json').then((r) => r.json()),
    fetch('/assets/mod/modInfo.json').then((r) => r.json()),
    fetch('/assets/map/index.json').then((r) => r.json()),
  ]);
  cachedDb = { chs, npcDialog, db, modInfo, mapIndex };
  return cachedDb;
}

export async function loadMap(mapId: number): Promise<GameMap> {
  if (mapCache.has(mapId)) return mapCache.get(mapId)!;
  const data: GameMap = await fetch(`/assets/map/map_${mapId}.json`).then((r) => r.json());
  mapCache.set(mapId, data);
  return data;
}

export async function loadModTiles(tilesetId: number): Promise<TileDef[]> {
  if (modTileCache.has(tilesetId)) return modTileCache.get(tilesetId)!;
  const data: TileDef[] = await fetch(`/assets/mod/mod_${tilesetId}.json`).then((r) => r.json());
  modTileCache.set(tilesetId, data);
  return data;
}

export function extractDefaultItems(gameDb: GameDatabase): CustomItem[] {
  const { chs, db } = gameDb;
  const items: CustomItem[] = [];
  let nextId = 1;

  // Table 3: Consumables
  (db[3] || []).forEach((row) => {
    items.push({
      id: nextId++,
      category: 'consumable',
      name: chs[row[0]] || `Vật phẩm #${row[0]}`,
      description: chs[row[2]] || 'Hồi phục hoặc hỗ trợ sủng vật.',
      price: row[6] ?? row[5] ?? 50,
      power: row[4] ?? 20,
      iconIdx: row[1] >= 0 && row[1] < 56 ? row[1] : 32,
    });
  });

  // Table 4: Capture balls
  (db[4] || []).forEach((row) => {
    items.push({
      id: nextId++,
      category: 'capture',
      name: chs[row[0]] || `Cầu bắt #${row[0]}`,
      description: chs[row[2]] || 'Dùng để thu phục sủng vật.',
      price: row[6] ?? 100,
      power: row[3] ?? 10,
      iconIdx: row[1] >= 0 && row[1] < 56 ? row[1] : 25,
    });
  });

  // Table 6: Equipment
  (db[6] || []).forEach((row, idx) => {
    items.push({
      id: nextId++,
      category: 'equipment',
      name: chs[row[0]] || `Trang bị #${row[0]}`,
      description: chs[row[1]] || 'Trang bị tăng sức mạnh cho sủng vật.',
      price: row[4] ?? 150,
      power: row[3] ?? 15,
      iconIdx: 12 + (idx % 8),
    });
  });

  // Table 7: Key items
  (db[7] || []).forEach((row, idx) => {
    items.push({
      id: nextId++,
      category: 'key',
      name: chs[row[0]] || `Đạo cụ #${row[0]}`,
      description: chs[row[1]] || 'Vật phẩm nhiệm vụ quan trọng.',
      price: 0,
      power: row[2] ?? 0,
      iconIdx: 48 + (idx % 8),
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

export function loadStudioMods(gameDb: GameDatabase): StudioModState {
  try {
    const raw = localStorage.getItem(MOD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioModState;
      if (parsed.items && parsed.pets) return parsed;
    }
  } catch {
    // fallback to defaults
  }
  return {
    items: extractDefaultItems(gameDb),
    pets: extractDefaultPets(gameDb),
    portals: [
      {
        id: 'p-0-1',
        fromMapId: 0,
        x: 10,
        y: 8,
        toMapId: 1,
        toX: 5,
        toY: 5,
        label: 'Sang Map 1',
      },
    ],
    npcs: [
      {
        id: 'npc-1',
        mapId: 0,
        x: 8,
        y: 6,
        name: 'Giáo Sư Hỏa Diệm',
        spriteId: 0,
        dialog: 'Chào mừng bạn đến với Vương Quốc Sủng Vật phiên bản Web Studio!',
      },
    ],
    editedMaps: {},
    editedDialogs: {},
    customAssets: {},
  };
}

export function saveStudioMods(state: StudioModState): void {
  localStorage.setItem(MOD_STORAGE_KEY, JSON.stringify(state));
}

export function resetStudioMods(): void {
  localStorage.removeItem(MOD_STORAGE_KEY);
}

export function loadPlayerSave(): PlayerSaveState {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as PlayerSaveState;
  } catch {
    // ignore
  }
  return {
    playerName: 'Liệt Hỏa Sư',
    mapId: 0,
    x: 7,
    y: 7,
    direction: 'down',
    gold: 1500,
    steps: 0,
    party: [
      { petId: 0, level: 5, hp: 120, maxHp: 120, exp: 0 },
      { petId: 4, level: 5, hp: 135, maxHp: 135, exp: 0 },
    ],
    inventory: [
      { itemId: 1, qty: 5 },
      { itemId: 19, qty: 3 },
    ],
    savedAt: new Date().toISOString(),
  };
}

export function savePlayerSave(save: PlayerSaveState): void {
  const next = { ...save, savedAt: new Date().toISOString() };
  localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(next));
}
