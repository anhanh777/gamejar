import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Maximize2,
  BookOpen, CircleDot, FlaskConical, Footprints, Hand, Heart, House,
  Menu, Minus, Play, Plus, Repeat2, ShoppingBag, X,
  Save,
  Upload,
  Download,
  RotateCcw,
  Backpack,
  Swords,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  GameDatabase,
  CustomNpc,
  CustomPet,
  GameMap,
  PartyPetSlot,
  PlayerSaveState,
  StudioModState,
  TileDef,
} from '../types/game';
import { createPlayerSave, loadMap, loadModTiles, parsePlayerSave } from '../services/gameData';
import { advanceNpcQuest, canEnterTile, captureChance, consumeItem, eggWinsNeeded, elementalMultiplier, findSpawn,
  hasWaterAccess, isWaterTile, LEVEL_LIMIT, petStats, receivePet, SURVEY_NPC_ID, visitMap } from '../services/gameplay';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';
import { drawSpriteFrame, LoadedSprite, loadFullSprite } from '../services/spriteRenderer';
import { resolveItemIconProps } from './ItemEditor';
import { ItemIcon, loadItemSheet } from './ItemIcon';
import { PetUpgradeOverlay } from './PetUpgradeOverlay';
import { SpritePreview } from './SpritePreview';
import { BattleMove, BattleMoveBar } from './BattleMoveBar';

interface GamePlayerProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  testing?: boolean;
  onUpdateSave: (save: PlayerSaveState) => void;
}

const SCREEN_FORMATS = [
  { label: 'Rộng 16:9', ratio: 16 / 9 },
  { label: 'Cân đối 16:10', ratio: 16 / 10 },
  { label: 'Siêu rộng 21:9', ratio: 21 / 9 },
];
const MAP_ZOOM = [60, 75, 100, 125, 150, 175, 200];
const BATTLE_WIDTH = 384;
const BATTLE_HEIGHT = 152;
const PLAYER_ANCHOR = { x: 105, y: 127 };
const ENEMY_ANCHOR = { x: 282, y: 113 };
const ELEMENT_SKILL_SPRITES = [262, 265, 264, 266, 267, 268, 263];
const ELEMENT_COLORS = ['#ff8c4b', '#a3ef76', '#e6b380', '#75dafd', '#ffe85e', '#d3a0fa', '#a2f5e4'];
const SKILL_AILMENTS = { 0: 'burn', 1: 'stun', 2: 'bind', 10: 'stun' } as const;
const skillAilment = (row?: number[]) => row?.[6] === 2 ? SKILL_AILMENTS[row[7] as keyof typeof SKILL_AILMENTS] : undefined;
const burnDamage = (maxHp: number) => Math.max(1, Math.floor(maxHp * 0.05));

type GameScreen = 'title' | 'overworld' | 'help';
const WORLD_MENU = [
  { id: 'menu', label: 'Menu', title: 'Menu (Esc)', Icon: Menu },
  { id: 'bag', label: 'Túi đồ', title: 'Đội hình & Túi đồ', Icon: Backpack },
  { id: 'quests', label: 'Nhiệm vụ', title: 'Nhật ký nhiệm vụ', Icon: BookOpen },
  { id: 'shop', label: 'Cửa hàng', title: 'Cửa hàng', Icon: ShoppingBag },
  { id: 'care', label: 'Chăm sóc', title: 'Chăm sóc sủng vật', Icon: Heart },
] as const;
type WorldMenu = typeof WORLD_MENU[number]['id'];

interface BattleState {
  enemyPetId: number;
  enemyName: string;
  enemyLevel: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemySpriteId: number;
  log: string;
  trainerId?: string;
  captureIcon?: number;
  ailment?: { type: 'burn' | 'bind' | 'stun'; rounds: number };
}

interface BattleHit {
  damage: number;
  guard?: boolean;
  color?: string;
  sprite?: LoadedSprite;
  status?: NonNullable<BattleState['ailment']>['type'];
  target: 'ally' | 'enemy';
}

export const GamePlayer: React.FC<GamePlayerProps> = ({
  gameDb,
  mods,
  playerSave,
  onUpdateSave,
  testing = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const gameBodyRef = useRef<HTMLDivElement>(null);
  const movingBetweenMaps = useRef(false);
  const battleAction = useRef(false);
  const battleTimer = useRef<ReturnType<typeof setTimeout>>();
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  const [gameScreen, setGameScreen] = useState<GameScreen>('overworld');
  const [titleMenuIdx, setTitleMenuIdx] = useState(0);
  const [format, setFormat] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(2);
  const [viewportRatio, setViewportRatio] = useState(SCREEN_FORMATS[0].ratio);
  const zoom = MAP_ZOOM[zoomIndex];
  const mapViewHeight = Math.round(21600 / zoom);
  const mapViewWidth = Math.round(mapViewHeight * viewportRatio);
  useEffect(() => {
    const viewport = gameBodyRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setViewportRatio(width / height);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  const [currentMap, setCurrentMap] = useState<GameMap | null>(null);
  const [mapError, setMapError] = useState(false);
  const [tiles, setTiles] = useState<TileDef[]>([]);
  const [tileImages, setTileImages] = useState<HTMLImageElement[]>([]);
  const [playerSprite, setPlayerSprite] = useState<LoadedSprite | null>(null);
  const [npcSprites, setNpcSprites] = useState<Record<number, LoadedSprite | null>>({});
  const [enemySprite, setEnemySprite] = useState<LoadedSprite | null>(null);
  const [myPetSprite, setMyPetSprite] = useState<LoadedSprite | null>(null);
  const [skillArt, setSkillArt] = useState<{ id: number; sprite: LoadedSprite }>();
  const [itemSheetImg, setItemSheetImg] = useState<HTMLImageElement | null>(null);
  const [stars, setStars] = useState<HTMLImageElement[]>([]);
  const [battleEffect, setBattleEffect] = useState<{
    type: 'attack' | 'capture' | 'heal';
    step: number;
    caught?: boolean;
    hit?: BattleHit;
  } | null>(null);
  const [animTick, setAnimTick] = useState(0);

  const [dialogText, setDialogText] = useState<string | null>(null);
  const [dialogTrainer, setDialogTrainer] = useState<CustomNpc>();
  const [worldMenu, setWorldMenu] = useState<WorldMenu | null>(null);
  const [battleHistory, setBattleHistory] = useState<string[]>([]);
  const [showBattleSwitch, setShowBattleSwitch] = useState(false);
  const [battleInventory, setBattleInventory] = useState<'capture' | 'consumable'>();
  const [battle, setBattle] = useState<BattleState | null>(null);
  const activePet = playerSave.party[0];
  const activePetInfo = mods.pets.find((pet) => pet.id === activePet?.petId);
  const skillArtId = battle ? ELEMENT_SKILL_SPRITES[activePetInfo?.element ?? -1] : undefined;
  const skillSprite = skillArt?.id === skillArtId ? skillArt?.sprite : undefined;
  useEffect(() => {
    if (skillArtId === undefined) return;
    let cancelled = false;
    void loadFullSprite(skillArtId).then((sprite) => {
      if (!cancelled && sprite) setSkillArt({ id: skillArtId, sprite });
    });
    return () => { cancelled = true; };
  }, [skillArtId]);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const battleLog = battle?.log;
  useEffect(() => {
    if (battleLog) setBattleHistory((lines) => [...lines, battleLog].slice(-8));
  }, [battleLog]);

  const showToast = useCallback((msg: string) => {
    clearTimeout(toastTimer.current);
    setStatusToast(msg);
    toastTimer.current = setTimeout(() => setStatusToast(null), 2200);
  }, []);

  const switchActivePet = (idx: number) => {
    if (battleAction.current || battleEffect || idx <= 0 || idx >= playerSave.party.length || playerSave.party[idx].hp <= 0) return;
    const nextParty = [...playerSave.party];
    const [chosen] = nextParty.splice(idx, 1);
    nextParty.unshift(chosen);
    const nextSave = { ...playerSave, party: nextParty };
    const petName = mods.pets.find((p) => p.id === chosen.petId)?.name || `Pet #${chosen.petId}`;
    showToast(`Đã đổi ${petName} ra trận!`);
    if (battle) {
      setShowBattleSwitch(false);
      const result = counterattack(nextSave, battle);
      setBattleEffect({ type: 'attack', step: 0, hit: { damage: Math.min(chosen.hp, result.damage), target: 'ally' } });
      commitTurn(result.save, battle, `Đổi sang ${petName}. Địch gây ${result.damage} sát thương.`);
    } else {
      onUpdateSave(nextSave);
    }
  };

  const useConsumable = (itemId: number) => {
    const item = mods.items.find((i) => i.id === itemId);
    const inventory = consumeItem(playerSave, itemId);
    if (!item || item.category !== 'consumable' || !inventory || !playerSave.party.length) return;
    const active = playerSave.party[0];
    const effect = item.effect ?? 'heal';
    if (effect === 'repel' || effect === 'hatch') {
      if (battle || (effect === 'hatch' && !playerSave.eggs)) return;
      return { ...playerSave, inventory,
        ...(effect === 'repel' ? { repelSteps: Math.max(playerSave.repelSteps ?? 0, item.power) }
          : { eggWins: eggWinsNeeded(playerSave) }),
      };
    }
    const revive = effect === 'revive' || effect === 'fullRevive';
    if ((active.hp === 0) !== revive || effect === 'support') return;
    const energyOnly = effect === 'energy' || effect === 'fullEnergy';
    const fullHp = ['fullHeal', 'fullRestore', 'fullRevive'].includes(effect);
    const restoresEnergy = energyOnly || revive || effect === 'restore' || effect === 'fullRestore';
    const fullEnergy = ['fullEnergy', 'fullRestore', 'fullRevive'].includes(effect);
    const hp = energyOnly ? active.hp : fullHp ? active.maxHp : Math.min(active.maxHp, active.hp + item.power);
    const skillUses = restoresEnergy && active.skillUses
      ? Object.fromEntries(Object.entries(active.skillUses).map(([id, used]) => [id, fullEnergy ? 0 : Math.max(0, used - Math.max(1, Math.ceil((gameDb.db[1][Number(id)]?.[5] ?? 0) * (energyOnly ? item.power : 20) / 100)))]))
      : active.skillUses;
    if (hp === active.hp && !Object.keys(active.skillUses ?? {}).some((id) =>
      skillUses?.[Number(id)] !== active.skillUses?.[Number(id)])) return;
    return { ...playerSave, inventory, party: [{ ...active, hp, skillUses }, ...playerSave.party.slice(1)] };
  };

  const useItemOutOfBattle = (itemId: number) => {
    const next = useConsumable(itemId);
    if (!next) return showToast('Không thể dùng vật phẩm lúc này.');
    onUpdateSave(next);
    showToast('Đã dùng vật phẩm.');
  };

  const buyItem = (itemId: number) => {
    const item = mods.items.find((i) => i.id === itemId);
    if (!item || item.currency === 'unavailable') return;
    const medal = item.currency === 'medal';
    if ((medal ? playerSave.medal ?? 0 : playerSave.gold) < item.price) {
      showToast(medal ? 'Không đủ huy chương!' : 'Không đủ vàng!');
      return;
    }
    const existing = playerSave.inventory.find((s) => s.itemId === itemId);
    const nextInv = existing
      ? playerSave.inventory.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + 1 } : s))
      : [...playerSave.inventory, { itemId, qty: 1 }];
    const nextSave = {
      ...playerSave,
      gold: playerSave.gold - (medal ? 0 : item.price),
      medal: (playerSave.medal ?? 0) - (medal ? item.price : 0),
      inventory: nextInv,
    };
    onUpdateSave(nextSave);
    showToast(`Đã mua ${item.name}.`);
  };

  const sellItem = (itemId: number) => {
    const item = mods.items.find((entry) => entry.id === itemId);
    const owned = playerSave.inventory.find((entry) => entry.itemId === itemId)?.qty ?? 0;
    const equipped = [...playerSave.party, ...(playerSave.storedPets ?? [])]
      .filter((slot) => slot.equippedItemId === itemId).length;
    if (!item || item.category === 'key' || (item.currency && item.currency !== 'gold') ||
        item.price < 2 || owned <= equipped) return;
    const inventory = consumeItem(playerSave, itemId);
    if (!inventory) return;
    const gain = Math.floor(item.price / 2);
    onUpdateSave({ ...playerSave, inventory, gold: playerSave.gold + gain });
    showToast(`Đã bán ${item.name} (+${gain} vàng).`);
  };

  const recoverParty = () => {
    if (!playerSave.party.some((slot) => slot.hp < slot.maxHp || Object.values(slot.skillUses ?? {}).some(Boolean))) {
      return showToast('Đội hình đã hồi phục đầy đủ.');
    }
    if (playerSave.gold < 100) return showToast('Cần 100 vàng để hồi phục.');
    const party = playerSave.party.map((slot) => ({ ...slot, hp: slot.maxHp, skillUses: undefined }));
    onUpdateSave({ ...playerSave, party, gold: playerSave.gold - 100 });
    showToast('Đã hồi phục HP và lượt dùng kỹ năng.');
  };

  // Load UI textures & sprites once
  useEffect(() => {
    loadFullSprite(0).then(setPlayerSprite);

    loadItemSheet().then(setItemSheetImg).catch(() => {});

    const loadTex = (src: string) =>
      new Promise<HTMLImageElement>((res) => {
        const i = new Image();
        i.onload = () => res(i);
        i.src = src;
      });
    Promise.all(['star0', 'star1', 'star2', 'star3'].map((n) => loadTex(`/assets/tex/${n}.png`))).then(setStars);
  }, []);

  // Animation ticker (~5.5 FPS like J2ME sprite anim)
  useEffect(() => {
    const id = setInterval(() => setAnimTick((t) => (t + 1) % 1000), 180);
    return () => clearInterval(id);
  }, []);

  // Battle effect ticker (85ms per step, 10 steps)
  useEffect(() => {
    if (!battleEffect) return;
    const id = setTimeout(() => {
      if (battleEffect.step >= 9) setBattleEffect(null);
      else setBattleEffect({ ...battleEffect, step: battleEffect.step + 1 });
    }, 85);
    return () => clearTimeout(id);
  }, [battleEffect]);

  useEffect(() => () => {
    clearTimeout(battleTimer.current);
    clearTimeout(toastTimer.current);
  }, []);

  // Load map & tileset whenever playerSave.mapId or mods.editedMaps changes
  useEffect(() => {
    let cancelled = false;
    setMapError(false);
    async function load() {
      const mapData = mods.editedMaps[playerSave.mapId] ?? (await loadMap(playerSave.mapId));
      const tileDefs = await loadModTiles(mapData.tilesetId);
      const imgIds = gameDb.modInfo[mapData.tilesetId] ?? [];
      const imgs = await loadTilesetImages(imgIds);
      if (!cancelled) {
        setCurrentMap(mapData);
        setTiles(tileDefs);
        setTileImages(imgs);
      }
    }
    load().catch(() => { if (!cancelled) setMapError(true); });
    return () => {
      cancelled = true;
    };
  }, [playerSave.mapId, mods.editedMaps, gameDb.modInfo]);

  useEffect(() => {
    let active = true;
    const ids = [...new Set(mods.npcs.map((npc) => npc.spriteId))];
    Promise.all(ids.map(async (id) => [id, await loadFullSprite(id)] as const)).then((sprites) => {
      if (active) setNpcSprites(Object.fromEntries(sprites));
    });
    return () => { active = false; };
  }, [mods.npcs]);

  // Load battle sprites when battle starts
  useEffect(() => {
    if (!battle) {
      setEnemySprite(null);
      return;
    }
    loadFullSprite(battle.enemySpriteId).then(setEnemySprite);
    const activePet = playerSave.party[0];
    const myPet = mods.pets.find((p) => p.id === activePet?.petId) ?? mods.pets[0];
    if (myPet) {
      loadFullSprite(myPet.spriteId).then(setMyPetSprite);
    }
  }, [battle?.enemyPetId, battle?.enemySpriteId, playerSave.party, mods.pets]);

  // The canvas backing size controls the amount of map shown at the current zoom.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    if (gameScreen !== 'overworld') return;
    if (!currentMap || currentMap.id !== playerSave.mapId || tiles.length === 0 || tileImages.length === 0) return;

    const ts = currentMap.tileSize || 16;
    const mapPxW = currentMap.width * ts;
    const mapPxH = currentMap.height * ts;

    const cameraOffset = (player: number, mapSize: number, viewSize: number) => Math.floor(
      mapSize < viewSize ? (mapSize - viewSize) / 2
        : Math.max(0, Math.min(mapSize - viewSize, player * ts + ts / 2 - viewSize / 2))
    );
    const camX = cameraOffset(playerSave.x, mapPxW, mapViewWidth);
    const camY = cameraOffset(playerSave.y, mapPxH, mapViewHeight);

    renderMapToCanvas(ctx, currentMap, tiles, tileImages, camX, camY, mapViewWidth, mapViewHeight);

    // Draw Portals on current map
    const mapPortals = mods.portals.filter((p) => p.fromMapId === currentMap.id);
    for (const p of mapPortals) {
      const px = p.x * ts - camX;
      const py = p.y * ts - camY;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.beginPath();
      ctx.arc(px + ts / 2, py + ts / 2, ts / 2 - 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw NPCs on current map
    const mapNpcs = mods.npcs.filter((n) => n.mapId === currentMap.id);
    for (const npc of mapNpcs) {
      const nx = npc.x * ts + ts / 2 - camX;
      const ny = npc.y * ts + ts - camY;
      const npcSprite = npcSprites[npc.spriteId];
      if (npcSprite) {
        drawSpriteFrame(ctx, npcSprite, animTick % 2, nx, ny);
      } else {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(nx - 3, ny - 8, 6, 6);
      }
    }

    // Draw Player using real spr_0
    const plX = playerSave.x * ts + ts / 2 - camX;
    const plY = playerSave.y * ts + ts - camY;
    if (playerSprite) {
      const dirFrameOffset =
        playerSave.direction === 'down' ? 0 : playerSave.direction === 'up' ? 2 : 4;
      const flip = playerSave.direction === 'right';
      drawSpriteFrame(ctx, playerSprite, dirFrameOffset + (animTick % 2), plX, plY, flip);
    }

  }, [
    gameScreen,
    mapViewWidth,
    mapViewHeight,
    currentMap,
    tiles,
    tileImages,
    playerSave,
    mods.portals,
    mods.npcs,
    playerSprite,
    npcSprites,
    animTick,
  ]);

  // Draw battle scene sprites
  useEffect(() => {
    const canvas = battleCanvasRef.current;
    if (!canvas || !battle) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const { x, y } of [PLAYER_ANCHOR, ENEMY_ANCHOR]) {
      ctx.beginPath();
      ctx.ellipse(x, y + 3, 43, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7,14,29,0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(187,220,244,0.27)';
      ctx.stroke();
    }

    if (enemySprite) {
      const shakeX =
        battleEffect?.hit?.target === 'enemy' && !battleEffect.hit.guard && battleEffect.step >= 3 && battleEffect.step <= 7
          ? (battleEffect.step % 2 === 0 ? -4 : 4)
          : 0;
      const hideForCapture = battleEffect?.type === 'capture' && battleEffect.caught && battleEffect.step >= 6;
      if (!hideForCapture) {
        drawSpriteFrame(ctx, enemySprite, animTick % 4, ENEMY_ANCHOR.x + shakeX, ENEMY_ANCHOR.y);
      }
    }
    if (myPetSprite) {
      const step = battleEffect?.step ?? 0;
      const lunging = battleEffect?.hit?.target === 'enemy' && !battleEffect.hit.guard && !battleEffect.hit.color;
      const shift = lunging && step <= 5 ? Math.round(Math.sin(Math.PI * step / 5) * 22) : 0;
      drawSpriteFrame(ctx, myPetSprite, animTick % 4, PLAYER_ANCHOR.x + shift, PLAYER_ANCHOR.y, true);
    }

    // Draw Battle Effects (attack fire, capture ball throw, heal stars)
    if (battleEffect) {
      const s = battleEffect.step;
      if (battleEffect.type === 'attack') {
        if (battleEffect.hit) drawBattleHit(ctx, battleEffect.hit, s);
      } else if (battleEffect.type === 'capture') {
        const icon = battle.captureIcon ?? 25;
        const ballSx = (icon % 8) * 14;
        const ballSy = Math.floor(icon / 8) * 14;
        if (s <= 5) {
          const t = s / 5;
          const bx = PLAYER_ANCHOR.x + (ENEMY_ANCHOR.x - PLAYER_ANCHOR.x) * t;
          const by = PLAYER_ANCHOR.y - 18 + (ENEMY_ANCHOR.y - PLAYER_ANCHOR.y) * t - Math.sin(t * Math.PI) * 42;
          if (itemSheetImg) {
            ctx.drawImage(itemSheetImg, ballSx, ballSy, 14, 14, bx - 10, by - 10, 20, 20);
          }
        } else {
          // Impact & capture wobble stars
          const wobble = s % 2 === 0 ? -4 : 4;
          if (itemSheetImg) {
            ctx.drawImage(itemSheetImg, ballSx, ballSy, 14, 14, ENEMY_ANCHOR.x - 10 + wobble, ENEMY_ANCHOR.y - 22, 20, 20);
          }
          const spark = stars[s % stars.length];
          if (spark) {
            ctx.drawImage(spark, ENEMY_ANCHOR.x - 23, ENEMY_ANCHOR.y - 38, 18, 18);
            ctx.drawImage(spark, ENEMY_ANCHOR.x + 9, ENEMY_ANCHOR.y - 34, 18, 18);
          }
        }
      } else if (battleEffect.type === 'heal') {
        const starImg = stars[s % stars.length];
        if (starImg) {
          ctx.drawImage(starImg, PLAYER_ANCHOR.x - 15, PLAYER_ANCHOR.y - 18 - s * 3, 24, 24);
          ctx.drawImage(starImg, PLAYER_ANCHOR.x + 7, PLAYER_ANCHOR.y - 11 - s * 3, 20, 20);
        }
      }
    }
  }, [battle, enemySprite, myPetSprite, animTick, battleEffect, stars, itemSheetImg]);

  const beginBattle = useCallback((pet: CustomPet, lv: number, trainer?: CustomNpc) => {
    if (battle || battleAction.current || movingBetweenMaps.current || !playerSave.party.some((slot) => slot.hp > 0)) return;
    if ((playerSave.party[0]?.hp ?? 0) <= 0) {
      const next = [...playerSave.party];
      const index = next.findIndex((slot) => slot.hp > 0);
      next.unshift(...next.splice(index, 1));
      onUpdateSave({ ...playerSave, party: next });
    }
    const maxHp = Math.max(40, Math.round((pet.hp * lv) / 10));
    setBattleHistory([]);
    setBattle({
      enemyPetId: pet.id,
      enemyName: pet.name,
      enemyLevel: lv,
      enemyHp: maxHp,
      enemyMaxHp: maxHp,
      enemySpriteId: pet.spriteId,
      trainerId: trainer?.id,
      log: trainer ? `${trainer.name} cử ${pet.name} (Lv.${lv}) đấu tập.` : `${pet.name} hoang dã (Lv.${lv}) xuất hiện!`,
    });
  }, [battle, playerSave, onUpdateSave]);

  const startWildBattle = useCallback(() => {
    const area = Math.max(0, gameDb.mapIndex.findIndex((map) => map.id === playerSave.mapId));
    const preferred = mods.pets.filter((pet) => pet.element === area % 7);
    const pool = preferred.length ? preferred : mods.pets;
    const pet = pool[Math.floor(Math.random() * pool.length)];
    if (pet) beginBattle(pet, Math.min(LEVEL_LIMIT, 2 + Math.floor(area / 2) + Math.floor(Math.random() * 5)));
  }, [beginBattle, mods.pets, gameDb.mapIndex, playerSave.mapId]);

  const confirmTitleOption = useCallback(
    (idx: number) => {
      if (idx === 0) {
        setGameScreen('overworld');
      } else if (idx === 1) {
        if (!testing && !window.confirm('Chơi mới sẽ thay thế tiến trình đang lưu. Bạn muốn tiếp tục?')) return;
        onUpdateSave(createPlayerSave());
        setGameScreen('overworld');
      } else {
        setGameScreen('help');
      }
    },
    [onUpdateSave, testing]
  );

  const changeMap = useCallback(async (
    mapId: number, x: number, y: number, save: PlayerSaveState, countForQuest: boolean
  ) => {
    if (movingBetweenMaps.current || !gameDb.mapIndex.some((map) => map.id === mapId)) return false;
    movingBetweenMaps.current = true;
    try {
      const map = mods.editedMaps[mapId] ?? await loadMap(mapId);
      const spawn = findSpawn(map, x, y, mods.npcs, hasWaterAccess(save));
      if (!spawn) throw new Error('Không có ô trống');
      const next = { ...save, mapId, ...spawn };
      onUpdateSave(countForQuest ? visitMap(next, mods.npcs) : next);
      return true;
    } catch {
      showToast('Không thể chuyển bản đồ.');
      return false;
    } finally {
      movingBetweenMaps.current = false;
    }
  }, [gameDb.mapIndex, mods.editedMaps, mods.npcs, onUpdateSave, showToast]);

  const movePlayer = useCallback(
    (dx: number, dy: number, dir: PlayerSaveState['direction']) => {
      if (gameScreen === 'title') {
        if (dy < 0) setTitleMenuIdx((i) => (i + 2) % 3);
        if (dy > 0) setTitleMenuIdx((i) => (i + 1) % 3);
        return;
      }
      if (gameScreen !== 'overworld' || !currentMap || currentMap.id !== playerSave.mapId || movingBetweenMaps.current ||
        battle || dialogText || worldMenu) {
        return;
      }
      const nx = playerSave.x + dx;
      const ny = playerSave.y + dy;
      const waterAccess = hasWaterAccess(playerSave);
      if (!canEnterTile(currentMap, nx, ny, waterAccess) ||
          mods.npcs.some((npc) => npc.mapId === currentMap.id && npc.x === nx && npc.y === ny)) {
        if (playerSave.direction !== dir) onUpdateSave({ ...playerSave, direction: dir });
        if (!waterAccess && isWaterTile(currentMap, nx, ny)) {
          showToast('Hoàn thành nhiệm vụ Khảo sát khu vực lân cận để đi xuống nước.');
        }
        return;
      }
      const moving = {
        ...playerSave,
        direction: dir,
        steps: playerSave.steps + 1,
        repelSteps: Math.max(0, (playerSave.repelSteps ?? 0) - 1),
      };

      const portal = mods.portals.find(
        (p) => p.fromMapId === currentMap.id && p.x === nx && p.y === ny
      );
      if (portal) {
        void changeMap(portal.toMapId, portal.toX, portal.toY, moving, true);
        return;
      }

      onUpdateSave({ ...moving, x: nx, y: ny });
      if (!playerSave.repelSteps && Math.random() < 0.09) {
        startWildBattle();
      }
    },
    [
      gameScreen,
      currentMap,
      battle,
      dialogText,
      worldMenu,
      playerSave,
      mods.portals,
      mods.npcs,
      changeMap,
      onUpdateSave,
      showToast,
      startWildBattle,
    ]
  );

  const handleActionA = useCallback(() => {
    if (gameScreen === 'title') {
      confirmTitleOption(titleMenuIdx);
      return;
    }
    if (gameScreen === 'help') {
      setGameScreen('title');
      return;
    }
    if (dialogText) {
      setDialogText(null);
      return;
    }
    if (!currentMap || currentMap.id !== playerSave.mapId || battle || worldMenu || movingBetweenMaps.current) return;
    const offsets = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const [dx, dy] = offsets[playerSave.direction];
    const npc = mods.npcs.find((n) => n.mapId === currentMap.id &&
      n.x === playerSave.x + dx && n.y === playerSave.y + dy);
    if (npc) {
      const lines = npc.dialogIndex === undefined ? undefined
        : (mods.editedDialogs[npc.dialogIndex] ?? gameDb.npcDialog[npc.dialogIndex]);
      const next = advanceNpcQuest(playerSave, npc);
      if (next) onUpdateSave(next);
      const status = next?.questProgress?.[npc.id];
      const waterReward = npc.id === SURVEY_NPC_ID;
      const extra = npc.quest && status === 'active'
        ? `\nNhiệm vụ: ${npc.quest.title}. Đến Map #${npc.quest.targetMapId} rồi quay lại.${waterReward ? ' Phần thưởng mở khóa đi dưới nước.' : ''}`
        : npc.quest && status === 'complete'
          ? `\nHoàn thành ${npc.quest.title}. +${npc.quest.gold} vàng, +1 huy chương.${waterReward ? ' Đã mở khóa đi dưới nước.' : ''}`
          : '';
      const defeated = playerSave.defeatedTrainers?.includes(npc.id);
      setDialogTrainer(npc.challenge && !defeated ? npc : undefined);
      setDialogText(`${npc.name}: ${lines?.join('\n') || npc.dialog}${extra}${defeated ? '\nĐã hoàn thành trận đấu tập.' : ''}`);
      return;
    }
    showToast('Không có NPC ở gần.');
  }, [
    gameScreen,
    titleMenuIdx,
    confirmTitleOption,
    dialogText,
    currentMap,
    battle,
    mods.npcs,
    playerSave,
    gameDb.npcDialog,
    mods.editedDialogs,
    onUpdateSave,
    worldMenu,
  ]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('dialog')) return;
      const tag = target?.tagName ?? '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) ||
          (tag === 'BUTTON' && (e.key === 'Enter' || e.key === ' '))) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        movePlayer(0, -1, 'up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        movePlayer(0, 1, 'down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        movePlayer(-1, 0, 'left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        movePlayer(1, 0, 'right');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleActionA();
      } else if (e.key === 'Escape') {
        if (gameScreen === 'overworld' && !battle) {
          if (dialogText) setDialogText(null);
          else setWorldMenu((open) => open ? null : 'menu');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movePlayer, handleActionA, gameScreen, battle, dialogText]);

  const finishBattle = (message: string, delay = 0) => {
    battleAction.current = true;
    const finish = () => {
      battleTimer.current = undefined;
      setBattle(null);
      setBattleEffect(null);
      setBattleInventory(undefined);
      setShowBattleSwitch(false);
      battleAction.current = false;
      showToast(message);
    };
    if (delay) battleTimer.current = setTimeout(finish, delay);
    else finish();
  };

  const counterattack = (save: PlayerSaveState, opponent: BattleState, guard = false) => {
    const active = save.party[0];
    if (!active) return { save, damage: 0 };
    const own = mods.pets.find((pet) => pet.id === active.petId);
    const enemy = mods.pets.find((pet) => pet.id === opponent.enemyPetId);
    const equipped = mods.items.find((entry) => entry.id === active.equippedItemId);
    const { def } = petStats(own?.atk ?? 20, own?.def ?? 0, active, equipped);
    const damage = Math.max(1, Math.round(((enemy?.atk ?? 12) / 2 + opponent.enemyLevel * 3 - def / 3)
      * elementalMultiplier(enemy?.element ?? -1, own?.element ?? -1)
      * (guard ? 0.5 : 1) * (opponent.ailment?.type === 'bind' ? 0.75 : 1)));
    return { save: { ...save, party: [{ ...active, hp: Math.max(0, active.hp - damage) }, ...save.party.slice(1)] }, damage };
  };

  const commitTurn = (save: PlayerSaveState, opponent: BattleState, log: string) => {
    if ((save.party[0]?.hp ?? 0) > 0) {
      onUpdateSave(save);
      setBattle({ ...opponent, log });
      return;
    }
    const next = save.party.findIndex((slot) => slot.hp > 0);
    if (next >= 0) {
      const party = [...save.party];
      party.unshift(...party.splice(next, 1));
      onUpdateSave({ ...save, party });
      setBattle({ ...opponent, log: log + ' Sủng vật gục. Đã đưa đồng đội vào trận.' });
      return;
    }
    onUpdateSave({ ...save, gold: Math.floor(save.gold * 0.9),
      party: save.party.map((slot) => ({ ...slot, hp: Math.max(1, Math.ceil(slot.maxHp / 4)) })) });
    finishBattle('Thua trận. Mất 10% vàng, đội hình được sơ cứu.', 850);
  };

  const skillsForElement = (element: number | undefined) => {
    return gameDb.db[1].flatMap((row, id) => row[0] === element
      ? [{ id, row, name: gameDb.chs[row[1]] ?? 'Kỹ năng', requiredLevel: 1 + row[4] * 10 }] : []);
  };

  const moveDamage = (slot: PartyPetSlot, own?: CustomPet, enemy?: CustomPet, power = 75) => {
    if (power === 0) return 0;
    const item = mods.items.find((entry) => entry.id === slot.equippedItemId && entry.category === 'equipment');
    const { atk } = petStats(own?.atk ?? 20, own?.def ?? 0, slot, item);
    return Math.max(1, Math.round((atk * power / 100 - (enemy?.def ?? 0) / 3)
      * elementalMultiplier(own?.element ?? -1, enemy?.element ?? -1)));
  };

  const handleUseSkill = (skillId?: number) => {
    if (!battle || battleEffect || battleAction.current) return;
    const active = playerSave.party[0];
    if (!active?.hp) return;
    const myPet = mods.pets.find((pet) => pet.id === active.petId);
    const enemy = mods.pets.find((pet) => pet.id === battle.enemyPetId);
    const skill = skillId === undefined ? undefined
      : skillsForElement(myPet?.element).find((entry) => entry.id === skillId && active.level >= entry.requiredLevel);
    if (skillId !== undefined && (!skill || (active.skillUses?.[skill.id] ?? 0) >= skill.row[5])) return;
    const guard = skill?.row[3] === 0;
    const ailmentType = skillAilment(skill?.row);
    const inflicted = ailmentType && (ailmentType !== 'stun' || Math.random() * 100 < (skill?.row[8] ?? 0))
      ? { type: ailmentType, rounds: ailmentType === 'stun' ? 1 : 3 } : undefined;
    const ailment = inflicted ?? battle.ailment;
    const faster = (myPet?.spd ?? 0) + active.level >= (enemy?.spd ?? 0) + battle.enemyLevel;
    let save = playerSave;
    let counter = 0;
    if (!faster && battle.ailment?.type !== 'stun') {
      const result = counterattack(save, battle, guard);
      save = result.save;
      counter = result.damage;
      if (save.party[0].hp === 0) {
        setBattleEffect({ type: 'attack', step: 0, hit: { damage: active.hp, target: 'ally' } });
        commitTurn(save, battle, 'Địch ra đòn trước.');
        return;
      }
    }
    if (skill) {
      const slot = save.party[0];
      save = { ...save, party: [{ ...slot, skillUses: { ...slot.skillUses, [skill.id]: (slot.skillUses?.[skill.id] ?? 0) + 1 } }, ...save.party.slice(1)] };
    }
    const damage = moveDamage(active, myPet, enemy, skill?.row[3]);
    const burn = ailment?.type === 'burn' ? burnDamage(battle.enemyMaxHp) : 0;
    const enemyHp = Math.max(0, battle.enemyHp - damage - burn);
    setBattleEffect({ type: 'attack', step: 0, hit: {
      target: guard ? 'ally' : 'enemy', guard, damage: battle.enemyHp - enemyHp,
      sprite: skill && !guard ? skillSprite : undefined,
      color: skill ? ELEMENT_COLORS[skill.row[0]] : undefined,
      status: inflicted?.type,
    } });

    if (enemyHp === 0) {
      const gold = battle.enemyLevel * 25;
      const exp = battle.enemyLevel * 35;
      const slot = save.party[0];
      let level = Math.min(slot.level, LEVEL_LIMIT);
      let remainingExp = slot.exp + exp;
      while (level < LEVEL_LIMIT && remainingExp >= level * 50) {
        remainingExp -= level * 50;
        level += 1;
      }
      const maxHp = slot.maxHp + Math.max(0, level - slot.level) * 18;
      const next = { ...slot, level, maxHp, hp: level > slot.level ? maxHp : slot.hp,
        exp: level === LEVEL_LIMIT ? 0 : remainingExp };
      const eggProgress = (save.eggs ?? 0) > 0 && battle.enemyLevel >= ((save.hatchedEggs ?? 0) === 0 ? 30 : 40);
      onUpdateSave({ ...save, gold: save.gold + gold, party: [next, ...save.party.slice(1)],
        medal: (save.medal ?? 0) + (battle.trainerId ? 1 : 0),
        defeatedTrainers: battle.trainerId ? [...(save.defeatedTrainers ?? []), battle.trainerId] : save.defeatedTrainers,
        eggWins: eggProgress ? Math.min(eggWinsNeeded(save), (save.eggWins ?? 0) + 1) : save.eggWins });
      setBattle({ ...battle, enemyHp, log: battle.trainerId ? 'Đã thắng trận đấu tập.' : 'Đã hạ sủng vật hoang dã.' });
      finishBattle('Thắng trận! +' + gold + ' vàng, +' + exp + ' EXP.', 850);
      return;
    }
    if (faster && ailment?.type !== 'stun') {
      const result = counterattack(save, { ...battle, ailment }, guard);
      save = result.save;
      counter = result.damage;
    }
    const nextAilment = ailment && ailment.rounds > 1 ? { ...ailment, rounds: ailment.rounds - 1 } : undefined;
    const action = guard ? 'Tăng phòng thủ.' : (skill?.name ?? 'Đòn đánh thường') + ' gây ' + damage + ' sát thương.';
    commitTurn(save, { ...battle, enemyHp, ailment: nextAilment }, action
      + (burn ? ' Bỏng: -' + burn + ' HP.' : '') + (counter ? ' Địch gây ' + counter + ' sát thương.' : ''));
  };

  const handleUseItemInBattle = (itemId: number) => {
    const item = mods.items.find((entry) => entry.id === itemId);
    if (!item || !battle || battleEffect || battleAction.current) return;
    const inventory = consumeItem(playerSave, itemId);
    if (!inventory) return;
    if (item.category === 'capture') {
      if (battle.trainerId) return;
      const pending = receivePet({ ...playerSave, inventory }, {
        petId: battle.enemyPetId, level: battle.enemyLevel,
        hp: Math.max(1, battle.enemyHp), maxHp: battle.enemyMaxHp, exp: 0,
      });
      if (!pending) {
        setBattle({ ...battle, log: 'Đội hình và ngân hàng đều đầy.' });
        return;
      }
      setBattleInventory(undefined);
      const caught = Math.random() < captureChance(item, battle.enemyHp, battle.enemyMaxHp, battle.enemyLevel);
      setBattleEffect({ type: 'capture', step: 0, caught });
      const nextBattle = { ...battle, captureIcon: item.iconIdx };
      if (caught) {
        onUpdateSave(pending);
        setBattle({ ...nextBattle, log: 'Đã thu phục ' + battle.enemyName + '!' });
        finishBattle('Thu phục thành công ' + battle.enemyName + '!', 850);
        return;
      }
      const result = counterattack({ ...playerSave, inventory }, battle);
      commitTurn(result.save, nextBattle, battle.enemyName + ' thoát khỏi cầu và gây ' + result.damage + ' sát thương.');
      return;
    }
    const next = useConsumable(itemId);
    if (!next) {
      setBattle({ ...battle, log: 'Không thể dùng vật phẩm lúc này.' });
      return;
    }
    setBattleInventory(undefined);
    setBattleEffect({ type: 'heal', step: 0 });
    const result = counterattack(next, battle);
    commitTurn(result.save, battle, 'Đã dùng ' + item.name + '. Địch gây ' + result.damage + ' sát thương.');
  };

  const fleeBattle = () => {
    if (!battle || battle.trainerId || battleEffect || battleAction.current) return;
    const active = playerSave.party[0];
    const own = mods.pets.find((pet) => pet.id === active?.petId);
    const enemy = mods.pets.find((pet) => pet.id === battle.enemyPetId);
    const chance = Math.min(0.9, Math.max(0.2, 0.65 + ((own?.spd ?? 0) - (enemy?.spd ?? 0)) / 100));
    if (Math.random() < chance) return finishBattle('Đã chạy thoát.');
    const result = counterattack(playerSave, battle);
    setBattleEffect({ type: 'attack', step: 0, hit: { damage: Math.min(active?.hp ?? 0, result.damage), target: 'ally' } });
    commitTurn(result.save, battle, 'Chạy trốn thất bại. Địch gây ' + result.damage + ' sát thương.');
  };

  const handleExportSave = () => {
    const blob = new Blob([JSON.stringify(playerSave, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vqsv-save-map${playerSave.mapId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSave = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = parsePlayerSave(String(reader.result));
        if (!gameDb.mapIndex.some((map) => map.id === parsed.mapId)) throw new Error('Map không tồn tại');
        if (await changeMap(parsed.mapId, parsed.x, parsed.y, parsed, false)) {
          setGameScreen('overworld');
          showToast('Đã nạp tiến trình.');
        }
      } catch {
        showToast('File save không hợp lệ!');
      }
    };
    reader.readAsText(file);
  };

  const battleSkills = battle ? skillsForElement(activePetInfo?.element) : [];
  const lockedBattleSkills = battleSkills.filter(({ requiredLevel }) => requiredLevel > (activePet?.level ?? 0));
  const enemyInfo = battle ? mods.pets.find((pet) => pet.id === battle.enemyPetId) : undefined;
  const battleMoves: BattleMove[] = battle && activePet ? [
    { name: 'Đánh thường', damage: Math.min(battle.enemyHp, moveDamage(activePet, activePetInfo, enemyInfo)), detail: 'Đòn đánh cơ bản, không dùng lượt kỹ năng.' },
    ...battleSkills.filter(({ requiredLevel }) => requiredLevel <= activePet.level).map(({ row, id, name }, index) => {
      const guard = row[3] === 0;
      const ailment = skillAilment(row);
      const effects = [];
      if (guard) effects.push('Giảm 50% sát thương khi bị đánh trong lượt này.');
      if (ailment === 'burn') effects.push(`Gây bỏng, trừ thêm ${burnDamage(battle.enemyMaxHp)} HP mỗi lượt trong 3 lượt, tính từ lượt trúng đòn.`);
      if (ailment === 'bind') effects.push('Trói trong 3 lượt, giảm 25% sát thương địch khi hiệu ứng có tác dụng.');
      if (ailment === 'stun') effects.push(`${row[8]}% cơ hội làm choáng trong lượt này khi ra đòn trước.`);
      return {
        id, name, guard, frame: index + 1,
        damage: Math.min(battle.enemyHp, moveDamage(activePet, activePetInfo, enemyInfo, row[3])),
        detail: effects.join(' ') || 'Gây sát thương trực tiếp lên đối thủ.',
        remaining: Math.max(0, row[5] - (activePet.skillUses?.[id] ?? 0)),
      };
    }),
  ] : [];
  const areaName = gameDb.chs[384 + playerSave.mapId] ?? 'Map #' + playerSave.mapId;
  const quests = mods.npcs.flatMap((npc) => {
    const status = playerSave.questProgress?.[npc.id];
    return npc.quest && status ? [{ npc, quest: npc.quest, status }] : [];
  });
  const selectedBattleItems = playerSave.inventory.flatMap(({ itemId, qty }) => {
    const item = mods.items.find((entry) => entry.id === itemId);
    return item && qty > 0 && item.category === battleInventory ? [{ item, qty }] : [];
  });
  const inGameMenuOpen = worldMenu !== null;
  useEffect(() => {
    if (gameBodyRef.current) gameBodyRef.current.inert = inGameMenuOpen;
  }, [inGameMenuOpen]);
  const interactionBlocked = Boolean(battle || inGameMenuOpen);
  const mapSelectionBlocked = interactionBlocked || Boolean(dialogText);
  const sceneStyle = { '--screen-ratio': SCREEN_FORMATS[format].ratio } as React.CSSProperties;

  const selectMap = (mapId: number) => {
    if (mapSelectionBlocked) return;
    setGameScreen('overworld');
    void changeMap(mapId, 5, 5, playerSave, false);
  };

  return (
    <div className="play-shell" style={sceneStyle}>
      <div className="play-toolbar panel" aria-label="Công cụ màn hình">
        <div className="screen-scale" role="group" aria-label="Tỷ lệ màn hình">
          {SCREEN_FORMATS.map(({ label }, index) => (
            <button className="btn btn-secondary" type="button" key={label} aria-pressed={format === index}
              onClick={() => setFormat(index)}>{label}</button>
          ))}
          <button className="btn btn-secondary" type="button" onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void stageRef.current?.requestFullscreen?.().catch(() => showToast('Trình duyệt không hỗ trợ toàn màn hình.'));
          }}><Maximize2 size={14} /> Fullscreen</button>
        </div>
        <div className="play-header-actions">
          {!testing && <>
            <button className="btn btn-primary" disabled={mapSelectionBlocked} onClick={() => {
              onUpdateSave(playerSave);
              showToast('Đã lưu tiến trình vào trình duyệt.');
            }}><Save size={15} /> Lưu Game</button>
            <button className="btn btn-secondary" onClick={handleExportSave}><Download size={15} /> Xuất Save</button>
            <label className="btn btn-secondary file-button"><Upload size={15} /> Nạp Save
              <input type="file" accept=".json" aria-label="Nạp Save" disabled={mapSelectionBlocked} onChange={(event) => {
                handleImportSave(event);
                event.target.value = '';
              }} />
            </label>
            <button className="btn btn-danger" title="Chơi lại từ đầu" aria-label="Chơi lại từ đầu" disabled={mapSelectionBlocked}
              onClick={() => { confirmTitleOption(1); }}><RotateCcw size={15} /></button>
          </>}
        </div>
      </div>

      <div ref={stageRef} className="game-stage panel">
      <section className={battle ? 'game-console game-console-battle' : 'game-console'} aria-label="Màn hình game">
        <div className="game-view">
        <div ref={gameBodyRef} className="game-screen">
      {battle ? (
        <div className="battle-layout">
          <section className="battle-field" aria-label="Sân đấu">
            <div className="battle-hud">
              {activePet && <div className="fighter fighter-ally">
                <div className="fighter-name"><strong>{activePetInfo?.name ?? 'Sủng vật'}</strong><span>Cấp {activePet.level}</span></div>
                <span className="fighter-context">Đang xuất trận</span>
                <HealthBar label={'HP ' + (activePetInfo?.name ?? 'sủng vật')} hp={activePet.hp} max={activePet.maxHp} />
              </div>}
              <div className="fighter fighter-enemy">
                <div className="fighter-name"><strong>{battle.enemyName}</strong><span>Cấp {battle.enemyLevel}</span></div>
                <span className="fighter-context">{battle.trainerId ? 'Đấu tập với NPC' : 'Sủng vật hoang dã'}</span>
                <HealthBar label={'HP ' + battle.enemyName} hp={battle.enemyHp} max={battle.enemyMaxHp} enemy />
              </div>
            </div>
            <canvas ref={battleCanvasRef} width={BATTLE_WIDTH} height={BATTLE_HEIGHT} className="battle-canvas pixel-canvas"
              aria-label="Hai sủng vật và hiệu ứng trận đấu" />
          </section>

          <aside className="battle-sidebar" aria-label="Điều khiển trận đấu">
            <div className="battle-log">
              <p role="status">{battle.log}</p>
              {battleHistory.length > 1 && <details><summary>Nhật ký trận đấu</summary>
                <ol>{battleHistory.map((line, index) => <li key={index}>{line}</li>)}</ol>
              </details>}
            </div>
            <div className="section-heading">
              <h2>{battleInventory === 'capture' ? 'Chọn cầu bắt' : battleInventory === 'consumable' ? 'Chọn vật phẩm'
                : showBattleSwitch ? 'Chọn sủng vật' : 'Ra đòn'}</h2>
              {(battleInventory || showBattleSwitch) &&
                <button className="btn btn-quiet" onClick={() => {
                  setBattleInventory(undefined);
                  setShowBattleSwitch(false);
                }}>Quay lại</button>}
            </div>
            {battleInventory ? (
              <div className="game-list game-card-grid">
                {selectedBattleItems.map(({ item, qty }) => (
                  <button className="play-list-button" key={item.id} disabled={Boolean(battleEffect)} onClick={() => handleUseItemInBattle(item.id)}>
                    <ItemIcon {...resolveItemIconProps(item, mods)} size={32} />
                    <span><strong>{item.name}</strong><small>Còn {qty}</small></span>
                    {battleInventory === 'capture' && <b>{Math.round(captureChance(item, battle.enemyHp, battle.enemyMaxHp, battle.enemyLevel) * 100)}%</b>}
                  </button>
                ))}
                {!selectedBattleItems.length && <p className="muted">Không có {battleInventory === 'capture' ? 'cầu bắt' : 'vật phẩm dùng trong trận'}.</p>}
              </div>
            ) : showBattleSwitch ? (
              <div className="game-list game-card-grid">
                {playerSave.party.map((pet, index) => {
                  const info = mods.pets.find((p) => p.id === pet.petId);
                  return <button key={index} className="play-list-button" disabled={!index || pet.hp <= 0 || Boolean(battleEffect)}
                    onClick={() => switchActivePet(index)}>
                    {info && <SpritePreview spriteId={info.spriteId} size={34} />}
                    <span><strong>{info?.name ?? 'Sủng vật'} · Cấp {pet.level}</strong>
                    <small>{index === 0 ? 'Đang xuất trận' : pet.hp + ' / ' + pet.maxHp + ' HP'}</small></span>
                  </button>;
                })}
              </div>
            ) : (
              <div className="battle-controls">
                <BattleMoveBar key={activePet?.petId} moves={battleMoves} sprite={skillSprite}
                  busy={Boolean(battleEffect || !activePet?.hp)} onAttack={handleUseSkill} />
                <div className="action-grid">
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect || battle.trainerId)} onClick={() => setBattleInventory('capture')}><CircleDot size={17} /> Bắt Sủng Vật</button>
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect)} onClick={() => setBattleInventory('consumable')}><FlaskConical size={17} /> Dùng Thuốc</button>
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect)} onClick={() => setShowBattleSwitch(true)}><Repeat2 size={17} /> Đổi Pet</button>
                  <button className="btn btn-quiet" disabled={Boolean(battleEffect || battle.trainerId)} onClick={fleeBattle}><Footprints size={17} /> Chạy trốn</button>
                </div>
                {!!lockedBattleSkills.length && <details className="locked-skills">
                  <summary>Kỹ năng chưa mở ({lockedBattleSkills.length})</summary>
                  <div className="game-list game-card-grid">
                    {lockedBattleSkills.map(({ id, name, requiredLevel }) => <div className="quest-row" key={id}>
                      <strong>{name}</strong><small>Mở ở cấp {requiredLevel}</small>
                    </div>)}
                  </div>
                </details>}
                {battle.trainerId && <p className="muted">Trận đấu tập khóa bắt thú và chạy trốn.</p>}
              </div>
            )}
          </aside>
        </div>
      ) : (
          <section className="world-panel" aria-label="Bản đồ và điều khiển">
            <div className="world-stage">
              <div className="world-frame">
                {gameScreen === 'overworld' ? (
                  <>
                    <canvas ref={canvasRef} width={mapViewWidth} height={mapViewHeight} className="pixel-canvas world-canvas"
                      aria-label={areaName + '. Vị trí ' + playerSave.x + ', ' + playerSave.y} />
                    <div className="retro-hud">
                      <strong title={areaName}>{areaName}</strong>
                      <span aria-label={playerSave.gold + ' vàng'}><img className="pixel-canvas" src="/assets/tex/gold.png" alt="" />{playerSave.gold}</span>
                      <div className="map-zoom" role="group" aria-label="Zoom bản đồ">
                        <button type="button" aria-label="Thu nhỏ bản đồ" disabled={zoomIndex === 0}
                          onClick={() => setZoomIndex(zoomIndex - 1)}><Minus size={16} /></button>
                        <button type="button" aria-label={'Đặt zoom về 100%, hiện tại ' + zoom + '%'} onClick={() => setZoomIndex(MAP_ZOOM.indexOf(100))}>{zoom}%</button>
                        <button type="button" aria-label="Phóng to bản đồ" disabled={zoomIndex === MAP_ZOOM.length - 1}
                          onClick={() => setZoomIndex(zoomIndex + 1)}><Plus size={16} /></button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="title-screen">
                    <img src="/assets/tex/menu.png" alt="" className="pixel-canvas" />
                    {gameScreen === 'title' ? <div className="title-actions">
                      {['Chơi tiếp', 'Chơi mới', 'Hướng dẫn'].map((label, index) => (
                        <button key={label} className={'btn ' + (index === titleMenuIdx ? 'btn-primary' : 'btn-secondary')}
                          onClick={() => confirmTitleOption(index)}>{label}</button>
                      ))}
                    </div> : <div className="title-actions">
                      <h2>Điều khiển</h2><p>Mũi tên hoặc WASD để di chuyển. Enter để tương tác. Esc mở menu.</p>
                      <button className="btn btn-primary" onClick={() => setGameScreen('overworld')}>Vào bản đồ</button>
                    </div>}
                  </div>
                )}
                {mapError && <p className="map-feedback" role="alert">Không tải được bản đồ. Bạn có thể nạp save khác trong Menu.</p>}
                {dialogText && (
                  <section className="npc-dialog" aria-label="Hội thoại NPC">
                    <p aria-live="polite">{dialogText}</p>
                    <div className="npc-actions">
                      {dialogTrainer?.challenge && <button className="btn btn-primary" onClick={() => {
                        const challenge = dialogTrainer.challenge;
                        const pet = mods.pets.find((entry) => entry.id === challenge?.petId);
                        if (!pet || !challenge) return showToast('Không tìm thấy sủng vật đấu tập.');
                        setDialogText(null);
                        beginBattle(pet, Math.max(1, Math.min(LEVEL_LIMIT, challenge.level)), dialogTrainer);
                      }}>Đấu tập</button>}
                      <button className="btn btn-secondary" onClick={() => setDialogText(null)}>Đóng hội thoại</button>
                    </div>
                  </section>
                )}
              </div>
            </div>
          </section>
      )}
        </div>

      {statusToast && !inGameMenuOpen && <p className="game-toast" role="status">{statusToast}</p>}

      {worldMenu === 'bag' && <GameSheet status={statusToast} title="Đội hình & Túi đồ" onClose={() => setWorldMenu(null)}>
        <p className="muted">Sủng vật ({playerSave.party.length})</p>
        <div className="game-card-grid">{playerSave.party.map((slot, index) => {
            const pet = mods.pets.find((p) => p.id === slot.petId);
            return <div className="game-row" key={index}>
              {pet && <SpritePreview spriteId={pet.spriteId} size={48} />}
              <div><strong>{pet?.name ?? 'Sủng vật'} · Cấp {slot.level}</strong><HealthBar label={'HP ' + (pet?.name ?? 'sủng vật')} hp={slot.hp} max={slot.maxHp} /></div>
              {index ? <button className="btn btn-secondary" disabled={slot.hp <= 0} onClick={() => switchActivePet(index)}>Ra trận</button> : <span className="badge">Dẫn đầu</span>}
            </div>;
          })}</div>
        <p className="muted">Vật phẩm</p>
        <div className="game-card-grid">{playerSave.inventory.map((slot) => {
            const item = mods.items.find((entry) => entry.id === slot.itemId);
            return <div className="game-row" key={slot.itemId}>
              {item && <ItemIcon {...resolveItemIconProps(item, mods)} size={34} />}
              <div><strong>{item?.name ?? 'Vật phẩm #' + slot.itemId} ×{slot.qty}</strong><small>{item?.description}</small></div>
              {item?.category === 'consumable' && <button className="btn btn-primary" onClick={() => useItemOutOfBattle(item.id)}>Dùng</button>}
            </div>;
          })}
          {!playerSave.inventory.length && <p className="muted">Túi đồ đang trống.</p>}
        </div>
      </GameSheet>}

      {worldMenu === 'quests' && <GameSheet status={statusToast} title="Nhật ký nhiệm vụ" onClose={() => setWorldMenu(null)}>
        <div className="game-card-grid">
          {quests.map(({ npc, quest, status }) => <article className="quest-row" key={npc.id}>
            <h3>{quest.title}</h3>
            <span className="badge">{status === 'active' ? 'Đang thực hiện' : status === 'ready' ? 'Có thể trả nhiệm vụ' : 'Đã hoàn thành'}</span>
            <p>{status === 'active' ? 'Đến Map #' + quest.targetMapId : status === 'ready'
              ? 'Gặp ' + npc.name + ' tại Map #' + npc.mapId : npc.id === SURVEY_NPC_ID ? 'Đã mở khóa đi dưới nước.' : 'Đã nhận phần thưởng.'}</p>
          </article>)}
          {!quests.length && <p className="muted">Chưa nhận nhiệm vụ. Hãy trò chuyện với một NPC trên bản đồ.</p>}
        </div>
      </GameSheet>}

      {worldMenu === 'shop' && <GameSheet status={statusToast} title="Cửa hàng" onClose={() => setWorldMenu(null)}>
        <div className="sheet-actions"><span>{playerSave.gold} vàng · {playerSave.medal ?? 0} huy chương</span>
          <button className="btn btn-secondary" onClick={recoverParty}>Hồi phục đội · 100 vàng</button></div>
        <h3>Mua vật phẩm</h3>
        <div className="game-card-grid">
          {mods.items.filter((item) => item.category !== 'key' && item.currency !== 'unavailable').map((item) => (
            <div className="game-row" key={item.id}>
              <ItemIcon {...resolveItemIconProps(item, mods)} size={32} />
              <div><strong>{item.name}</strong><small>{item.price} {item.currency === 'medal' ? 'huy chương' : 'vàng'}</small></div>
              <button className="btn btn-secondary" onClick={() => buyItem(item.id)}>Mua</button>
            </div>
          ))}
        </div>
        <h3>Bán vật phẩm</h3>
        <div className="game-card-grid">
          {playerSave.inventory.flatMap(({ itemId, qty }) => {
            const item = mods.items.find((entry) => entry.id === itemId);
            return item && item.category !== 'key' && (!item.currency || item.currency === 'gold') && item.price >= 2
              ? [<div className="game-row" key={itemId}>
                <ItemIcon {...resolveItemIconProps(item, mods)} size={32} />
                <div><strong>{item.name} ×{qty}</strong><small>{Math.floor(item.price / 2)} vàng</small></div>
                <button className="btn btn-secondary" onClick={() => sellItem(itemId)}>Bán</button>
              </div>] : [];
          })}
        </div>
      </GameSheet>}

      {worldMenu === 'care' && <GameSheet status={statusToast} title="Chăm sóc sủng vật" onClose={() => setWorldMenu(null)}>
        <PetUpgradeOverlay gameDb={gameDb} mods={mods} playerSave={playerSave}
          onUpdateSave={onUpdateSave} onToast={showToast} />
      </GameSheet>}

      {worldMenu === 'menu' && <GameSheet status={statusToast} title="Menu Game" onClose={() => setWorldMenu(null)}>
        <div className="game-menu-actions">
          {!testing && <button className="btn btn-secondary" onClick={() => {
            onUpdateSave(playerSave);
            setWorldMenu(null);
            showToast('Đã lưu tiến trình.');
          }}><Save size={24} /> Lưu tiến trình</button>}
          <button className="btn btn-secondary" onClick={() => {
            setWorldMenu(null);
            setGameScreen('title');
          }}><House size={24} /> Về màn hình chính</button>
          <button className="btn btn-primary" onClick={() => setWorldMenu(null)}><Play size={24} /> Tiếp tục chơi</button>
        </div>
      </GameSheet>}
        </div>
        {!battle && gameScreen === 'overworld' && <nav className="world-menu" aria-label="Menu dưới bản đồ">
          {WORLD_MENU.map(({ id, label, title, Icon }) => (
            <button key={id} type="button" className="world-menu-button" aria-label={title} title={title}
              aria-expanded={worldMenu === id} disabled={Boolean(dialogText)}
              onClick={() => setWorldMenu(worldMenu === id ? null : id)}>
              <Icon size={18} aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
          <button type="button" className="world-menu-button world-interact" aria-label="Tương tác (OK)" title="Tương tác (OK)"
            disabled={interactionBlocked} onClick={handleActionA}>
            <Hand size={18} aria-hidden="true" /><span>Tương tác</span>
          </button>
        </nav>}
      </section>
      <aside className="map-selector panel" aria-label="Điều khiển và chọn Map">
        <div className="side-help">
          <h2>Điều khiển</h2>
          <p>Dùng phím <strong>Mũi tên / WASD</strong> hoặc bấm nút bên dưới để di chuyển. <strong>OK / Enter</strong> để tương tác.</p>
        </div>
        <div className="dpad" aria-label="Di chuyển">
          <button className="dpad-up btn btn-secondary" aria-label="Lên" disabled={mapSelectionBlocked} onClick={() => movePlayer(0, -1, 'up')}><ChevronUp size={18} /></button>
          <button className="dpad-left btn btn-secondary" aria-label="Trái" disabled={mapSelectionBlocked} onClick={() => movePlayer(-1, 0, 'left')}><ChevronLeft size={18} /></button>
          <button className="dpad-ok btn btn-primary" disabled={interactionBlocked} onClick={handleActionA}>OK</button>
          <button className="dpad-right btn btn-secondary" aria-label="Phải" disabled={mapSelectionBlocked} onClick={() => movePlayer(1, 0, 'right')}><ChevronRight size={18} /></button>
          <button className="dpad-down btn btn-secondary" aria-label="Xuống" disabled={mapSelectionBlocked} onClick={() => movePlayer(0, 1, 'down')}><ChevronDown size={18} /></button>
        </div>
        <button className="btn btn-primary" disabled={mapSelectionBlocked} onClick={() => {
          setGameScreen('overworld');
          startWildBattle();
        }}><Swords size={15} /> Gặp Quái Ngay (Test)</button>
        <label className="map-select-field">Chuyển nhanh Map (Test):
          <select value={playerSave.mapId} disabled={mapSelectionBlocked} onChange={(event) => selectMap(Number(event.target.value))}>
            {gameDb.mapIndex.map((map) => <option key={map.id} value={map.id}>Map #{map.id} ({map.width}×{map.height})</option>)}
          </select>
        </label>
        {testing && <p className="muted">Tiến trình chơi thử được lưu riêng trong phiên này.</p>}
      </aside>
      </div>
    </div>
  );
};


function drawBattleHit(ctx: CanvasRenderingContext2D, { target, damage, guard, color, sprite, status }: BattleHit, step: number) {
  const { x, y } = target === 'ally' ? PLAYER_ANCHOR : ENEMY_ANCHOR;
  ctx.save();
  ctx.strokeStyle = color ?? '#d7efff';
  if (guard) {
    ctx.globalAlpha = 1 - step * 0.07;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y - 28, 29 + step, 36 + step, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (sprite?.def.frames?.length) {
    const frame = Math.floor(step * (sprite.def.frames.length - 1) / 9);
    drawSpriteFrame(ctx, sprite, frame, x, y + 30);
  } else if (step >= 2 && step <= 6) {
    ctx.globalAlpha = 1 - (step - 2) * 0.15;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 23, y - 17);
    ctx.lineTo(x + 19, y - 58);
    ctx.moveTo(x - 8, y - 14);
    ctx.lineTo(x + 24, y - 45);
    ctx.stroke();
  }
  if (step >= 3) {
    const text = guard ? 'Đỡ đòn' : `−${damage} HP`;
    const textY = y - 48 - step * 3;
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#151420';
    ctx.fillStyle = guard ? '#bfdbfe' : '#ffe4a3';
    ctx.strokeText(text, x, textY);
    ctx.fillText(text, x, textY);
  }
  if (status && step >= 4) {
    const statusLabel = { burn: 'Bỏng', stun: 'Choáng', bind: 'Trói' }[status];
    const statusColor = { burn: '#ffad70', stun: '#ffe579', bind: '#a7f3b7' }[status];
    const statusX = ENEMY_ANCHOR.x;
    const statusY = ENEMY_ANCHOR.y + 20;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#151420';
    ctx.lineWidth = 3;
    ctx.fillStyle = statusColor;
    ctx.strokeText(statusLabel, statusX, statusY);
    ctx.fillText(statusLabel, statusX, statusY);
  }
  ctx.restore();
}

function HealthBar({ label, hp, max, enemy = false }: { label: string; hp: number; max: number; enemy?: boolean }) {
  return <div className={enemy ? 'health health-enemy' : 'health'}>
    <progress aria-label={label} max={max} value={hp} /><span>{hp}/{max} HP</span>
  </div>;
}

function GameSheet({ title, status, onClose, children }: React.PropsWithChildren<{
  title: string;
  status: string | null;
  onClose: () => void;
}>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    dialog.querySelector('button')?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected &&
          (document.activeElement === document.body || dialog.contains(document.activeElement))) previous.focus();
    };
  }, []);
  return (
    <dialog ref={ref} open className="game-sheet game-sheet-inside" aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="sheet-body">
        <header className="section-heading"><h2 id={titleId}>{title}</h2>
          <button className="btn btn-icon" aria-label={'Đóng ' + title.toLowerCase()} onClick={onClose}><X size={21} /></button>
        </header>
        {status && <p className="sheet-status" role="status">{status}</p>}
        {children}
      </div>
    </dialog>
  );
}
