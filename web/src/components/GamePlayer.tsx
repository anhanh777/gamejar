import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Maximize2,
  BookOpen, Coins, Compass, Flame, Hand, MapPin, Menu, Settings2, Shield, ShoppingBag, X,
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
  PlayerSaveState,
  ScreenScaleMode,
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

interface GamePlayerProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  testing?: boolean;
  onUpdateSave: (save: PlayerSaveState) => void;
}

const NATIVE_W = 240;
const NATIVE_H = 320;

type GameScreen = 'title' | 'overworld' | 'help';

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
  const [scaleMode, setScaleMode] = useState<ScreenScaleMode>('2x');
  const [currentMap, setCurrentMap] = useState<GameMap | null>(null);
  const [mapError, setMapError] = useState(false);
  const [tiles, setTiles] = useState<TileDef[]>([]);
  const [tileImages, setTileImages] = useState<HTMLImageElement[]>([]);
  const [playerSprite, setPlayerSprite] = useState<LoadedSprite | null>(null);
  const [npcSprites, setNpcSprites] = useState<Record<number, LoadedSprite | null>>({});
  const [enemySprite, setEnemySprite] = useState<LoadedSprite | null>(null);
  const [myPetSprite, setMyPetSprite] = useState<LoadedSprite | null>(null);
  const [skillEffectSprite, setSkillEffectSprite] = useState<LoadedSprite | null>(null);
  const [itemSheetImg, setItemSheetImg] = useState<HTMLImageElement | null>(null);
  const [fxImgs, setFxImgs] = useState<{ fire: HTMLImageElement[]; star: HTMLImageElement[] }>({
    fire: [],
    star: [],
  });
  const [battleEffect, setBattleEffect] = useState<{
    type: 'attack' | 'capture' | 'heal';
    step: number;
    caught?: boolean;
  } | null>(null);
  const [animTick, setAnimTick] = useState(0);

  const [dialogText, setDialogText] = useState<string | null>(null);
  const [dialogTrainer, setDialogTrainer] = useState<CustomNpc>();
  const [showBag, setShowBag] = useState(false);
  const [bagView, setBagView] = useState<'items' | 'party'>('items');
  const [battleHistory, setBattleHistory] = useState<string[]>([]);
  const [showShop, setShowShop] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showBattleSwitch, setShowBattleSwitch] = useState(false);
  const [showBattleSkills, setShowBattleSkills] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showGameMenu, setShowGameMenu] = useState(false);
  const [showQuests, setShowQuests] = useState(false);
  const [battleInventory, setBattleInventory] = useState<'capture' | 'consumable'>();
  const [battle, setBattle] = useState<BattleState | null>(null);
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
      setBattleEffect({ type: 'attack', step: 0 });
      const result = counterattack(nextSave, battle);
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
    Promise.all([
      Promise.all(['fire0', 'fire1', 'fire2'].map((n) => loadTex(`/assets/tex/${n}.png`))),
      Promise.all(['star0', 'star1', 'star2', 'star3'].map((n) => loadTex(`/assets/tex/${n}.png`))),
    ]).then(([fire, star]) => setFxImgs({ fire, star }));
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

  // Draw Title Screen or Overworld frame on main 240x320 canvas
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

    let camX = playerSave.x * ts + ts / 2 - NATIVE_W / 2;
    let camY = playerSave.y * ts + ts / 2 - NATIVE_H / 2;
    camX = Math.max(0, Math.min(Math.max(0, mapPxW - NATIVE_W), camX));
    camY = Math.max(0, Math.min(Math.max(0, mapPxH - NATIVE_H), camY));

    renderMapToCanvas(ctx, currentMap, tiles, tileImages, camX, camY, NATIVE_W, NATIVE_H);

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

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.ellipse(175, 78, 36, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(65, 138, 40, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (enemySprite) {
      const shakeX =
        battleEffect?.type === 'attack' && battleEffect.step >= 3 && battleEffect.step <= 7
          ? (battleEffect.step % 2 === 0 ? -4 : 4)
          : 0;
      const hideForCapture = battleEffect?.type === 'capture' && battleEffect.caught && battleEffect.step >= 6;
      if (!hideForCapture) {
        drawSpriteFrame(ctx, enemySprite, animTick % 4, 175 + shakeX, 76);
      }
    }
    if (myPetSprite) {
      drawSpriteFrame(ctx, myPetSprite, animTick % 4, 65, 136, true);
    }

    // Draw Battle Effects (attack fire, capture ball throw, heal stars)
    if (battleEffect) {
      const s = battleEffect.step;
      if (battleEffect.type === 'attack') {
        if (skillEffectSprite && skillEffectSprite.def.frames && skillEffectSprite.def.frames.length > 0) {
          const frameCount = skillEffectSprite.def.frames.length;
          // Skill sprites (262..268) are anchored with negative oy (~ -90), so draw anchored at y=118 to center over enemy at y=76
          drawSpriteFrame(ctx, skillEffectSprite, s % frameCount, 175, 118);
        } else {
          const fireImg = fxImgs.fire[s % Math.max(1, fxImgs.fire.length)];
          if (fireImg) {
            ctx.drawImage(fireImg, 148, 32, 54, 54);
          }
          const starImg = fxImgs.star[s % Math.max(1, fxImgs.star.length)];
          if (starImg && s >= 2) {
            ctx.drawImage(starImg, 162, 46, 28, 28);
          }
        }
      } else if (battleEffect.type === 'capture') {
        const icon = battle.captureIcon ?? 25;
        const ballSx = (icon % 8) * 14;
        const ballSy = Math.floor(icon / 8) * 14;
        if (s <= 5) {
          // Parabolic ball throw from (65, 118) -> (175, 60)
          const t = s / 5;
          const bx = 65 + (175 - 65) * t;
          const by = 118 + (60 - 118) * t - Math.sin(t * Math.PI) * 42;
          if (itemSheetImg) {
            ctx.drawImage(itemSheetImg, ballSx, ballSy, 14, 14, bx - 10, by - 10, 20, 20);
          }
        } else {
          // Impact & capture wobble stars
          const wobble = s % 2 === 0 ? -4 : 4;
          if (itemSheetImg) {
            ctx.drawImage(itemSheetImg, ballSx, ballSy, 14, 14, 175 - 10 + wobble, 56, 20, 20);
          }
          const spark = fxImgs.star[s % Math.max(1, fxImgs.star.length)];
          if (spark) {
            ctx.drawImage(spark, 152, 38, 18, 18);
            ctx.drawImage(spark, 184, 42, 18, 18);
          }
        }
      } else if (battleEffect.type === 'heal') {
        const starImg = fxImgs.star[s % Math.max(1, fxImgs.star.length)];
        if (starImg) {
          ctx.drawImage(starImg, 50, 118 - s * 3, 24, 24);
          ctx.drawImage(starImg, 72, 125 - s * 3, 20, 20);
        }
      }
    }
  }, [battle, enemySprite, myPetSprite, animTick, battleEffect, fxImgs, itemSheetImg, skillEffectSprite]);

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
        battle || dialogText || showBag || showShop || showUpgrade || showQuests || showGameMenu || showSettings) {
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
      showBag,
      showShop,
      showUpgrade,
      showQuests,
      showGameMenu,
      showSettings,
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
    if (!currentMap || currentMap.id !== playerSave.mapId || battle || showBag || showShop ||
        showUpgrade || showQuests || showGameMenu || showSettings || movingBetweenMaps.current) return;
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
    showBag, showShop, showUpgrade, showQuests, showGameMenu, showSettings,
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
        if (gameScreen === 'overworld' && !battle && !showBag && !showShop && !showUpgrade && !showQuests && !showSettings) {
          if (dialogText) setDialogText(null);
          else setShowGameMenu((open) => !open);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movePlayer, handleActionA, gameScreen, battle, dialogText, showBag, showShop, showUpgrade, showQuests, showSettings]);

  const ELEMENT_SKILL_SPRITES: Record<number, number> = {
    0: 262, // Hỏa
    1: 265, // Mộc
    2: 264, // Thổ
    3: 266, // Thủy
    4: 267, // Điện
    5: 268, // Quỷ
    6: 263, // Phong
  };

  const finishBattle = (message: string, delay = 0) => {
    battleAction.current = true;
    const finish = () => {
      battleTimer.current = undefined;
      setBattle(null);
      setBattleEffect(null);
      setBattleInventory(undefined);
      setShowBattleSkills(false);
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

  const availableSkills = (petId: number, level: number) => {
    const element = mods.pets.find((pet) => pet.id === petId)?.element;
    return gameDb.db[1].flatMap((row, id) => row[0] === element && level >= 1 + row[4] * 10
      ? [{ id, row, name: gameDb.chs[row[1]] ?? 'Kỹ năng' }] : []);
  };

  const handleUseSkill = (skillId?: number) => {
    if (!battle || battleEffect || battleAction.current) return;
    const active = playerSave.party[0];
    if (!active?.hp) return;
    const myPet = mods.pets.find((pet) => pet.id === active.petId);
    const enemy = mods.pets.find((pet) => pet.id === battle.enemyPetId);
    const skill = skillId === undefined ? undefined
      : availableSkills(active.petId, active.level).find((entry) => entry.id === skillId);
    if (skillId !== undefined && (!skill || (active.skillUses?.[skill.id] ?? 0) >= skill.row[5])) return;
    setShowBattleSkills(false);
    setSkillEffectSprite(null);
    setBattleEffect({ type: 'attack', step: 0 });
    const effect = ELEMENT_SKILL_SPRITES[myPet?.element ?? 0] ?? 262;
    void loadFullSprite(effect).then(setSkillEffectSprite);

    const guard = skill?.row[3] === 0;
    const ailmentTypes = { 0: 'burn', 1: 'stun', 2: 'bind', 10: 'stun' } as const;
    const ailmentType = skill?.row[6] === 2 ? ailmentTypes[skill.row[7] as keyof typeof ailmentTypes] : undefined;
    const ailment = ailmentType && (ailmentType !== 'stun' || Math.random() * 100 < (skill?.row[8] ?? 0))
      ? { type: ailmentType, rounds: ailmentType === 'stun' ? 1 : 3 }
      : battle.ailment;
    const faster = (myPet?.spd ?? 0) + active.level >= (enemy?.spd ?? 0) + battle.enemyLevel;
    let save = playerSave;
    let counter = 0;
    if (!faster && battle.ailment?.type !== 'stun') {
      const result = counterattack(save, battle, guard);
      save = result.save;
      counter = result.damage;
      if (save.party[0].hp === 0) {
        commitTurn(save, battle, 'Địch ra đòn trước.');
        return;
      }
    }
    if (skill) {
      const slot = save.party[0];
      save = { ...save, party: [{ ...slot, skillUses: { ...slot.skillUses, [skill.id]: (slot.skillUses?.[skill.id] ?? 0) + 1 } }, ...save.party.slice(1)] };
    }
    const item = mods.items.find((entry) => entry.id === active.equippedItemId && entry.category === 'equipment');
    const { atk } = petStats(myPet?.atk ?? 20, myPet?.def ?? 0, active, item);
    const defense = (enemy?.def ?? 0) / 3;
    const damage = guard ? 0 : Math.max(1, Math.round((atk * (skill?.row[3] ?? 75) / 100 - defense)
      * elementalMultiplier(myPet?.element ?? -1, enemy?.element ?? -1)));
    const burn = ailment?.type === 'burn' ? Math.max(1, Math.floor(battle.enemyMaxHp * 0.05)) : 0;
    const enemyHp = Math.max(0, battle.enemyHp - damage - burn);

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
    setBattleEffect({ type: 'attack', step: 0 });
    const result = counterattack(playerSave, battle);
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
          setShowSettings(false);
          showToast('Đã nạp tiến trình.');
        }
      } catch {
        showToast('File save không hợp lệ!');
      }
    };
    reader.readAsText(file);
  };

  const activePet = playerSave.party[0];
  const activePetInfo = mods.pets.find((pet) => pet.id === activePet?.petId);
  const areaName = gameDb.chs[384 + playerSave.mapId] ?? 'Map #' + playerSave.mapId;
  const quests = mods.npcs.flatMap((npc) => {
    const status = playerSave.questProgress?.[npc.id];
    return npc.quest && status ? [{ npc, quest: npc.quest, status }] : [];
  });
  const selectedBattleItems = playerSave.inventory.flatMap(({ itemId, qty }) => {
    const item = mods.items.find((entry) => entry.id === itemId);
    return item && qty > 0 && item.category === battleInventory ? [{ item, qty }] : [];
  });
  const inGameMenuOpen = showBag || showShop || showUpgrade || showQuests || showGameMenu;
  useEffect(() => {
    if (gameBodyRef.current) gameBodyRef.current.inert = inGameMenuOpen;
  }, [inGameMenuOpen]);
  const gameModalOpen = inGameMenuOpen || showSettings;
  const interactionBlocked = Boolean(battle || gameModalOpen);
  const mapSelectionBlocked = interactionBlocked || Boolean(dialogText);
  const sceneStyle = { '--scene-limit': { '1x': '240px', '2x': '480px', '3x': '720px', fit: '540px' }[scaleMode] } as React.CSSProperties;

  const openBag = (view: 'items' | 'party') => {
    setShowSettings(false);
    setShowGameMenu(false);
    setBagView(view);
    setShowBag(true);
  };

  const openShop = () => {
    setShowBag(false);
    setShowSettings(false);
    setShowGameMenu(false);
    setShowShop(true);
  };

  const openPetCare = () => {
    setShowBag(false);
    setShowSettings(false);
    setShowGameMenu(false);
    setShowUpgrade(true);
  };

  const selectMap = (mapId: number) => {
    if (mapSelectionBlocked) return;
    setGameScreen('overworld');
    void changeMap(mapId, 5, 5, playerSave, false);
  };

  return (
    <div ref={stageRef} className="play-shell" data-scale={scaleMode} style={sceneStyle}>
      <div className="screen-column">
      <div className="play-toolbar panel" aria-label="Công cụ màn hình">
        <div className="screen-scale" role="group" aria-label="Kích cỡ màn hình">
          {(['1x', '2x', '3x', 'fit'] as const).map((mode) => (
            <button className="btn btn-secondary" type="button" key={mode} aria-pressed={scaleMode === mode}
              onClick={() => setScaleMode(mode)}>{mode === 'fit' ? 'Vừa màn hình' : mode.replace('x', '×')}</button>
          ))}
        </div>
        <div className="play-header-actions">
          <button className="btn btn-icon desktop-control" type="button" aria-label="Toàn màn hình"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void stageRef.current?.requestFullscreen?.().catch(() => showToast('Trình duyệt không hỗ trợ toàn màn hình.'));
            }}><Maximize2 size={18} /></button>
          <button className="btn btn-icon" type="button" aria-label="Cài đặt và lưu game" disabled={Boolean(battle || inGameMenuOpen)}
            onClick={() => setShowSettings(true)}><Settings2 size={20} /></button>
        </div>
      </div>

      <section className="game-console panel" aria-label="Màn hình game">
        <div ref={gameBodyRef}>
          <header className="play-heading">
            <div className="play-location">
              <Compass size={20} aria-hidden="true" />
              <div><span>{battle ? 'Chiến đấu' : 'Khám phá'}</span><h1>{areaName}</h1></div>
            </div>
            <span className="wallet" aria-label={playerSave.gold.toLocaleString('vi-VN') + ' vàng'}>
              <Coins size={16} aria-hidden="true" /><strong>{playerSave.gold.toLocaleString('vi-VN')}</strong>
            </span>
          </header>
      {battle ? (
        <div className="battle-layout">
          <section className="battle-field" aria-label="Sân đấu">
            <div className="fighter fighter-enemy">
              <div className="fighter-name"><strong>{battle.enemyName}</strong><span>Cấp {battle.enemyLevel}</span></div>
              <span className="fighter-context">{battle.trainerId ? 'Đấu tập với NPC' : 'Sủng vật hoang dã'}</span>
              <HealthBar label={'HP ' + battle.enemyName} hp={battle.enemyHp} max={battle.enemyMaxHp} enemy />
            </div>
            <canvas ref={battleCanvasRef} width={240} height={155} className="battle-canvas pixel-canvas" aria-label="Hiệu ứng trận đấu" />
            {activePet && <div className="fighter">
              <div className="fighter-name"><strong>{activePetInfo?.name ?? 'Sủng vật'}</strong><span>Cấp {activePet.level}</span></div>
              <span className="fighter-context">Đang xuất trận</span>
              <HealthBar label={'HP ' + (activePetInfo?.name ?? 'sủng vật')} hp={activePet.hp} max={activePet.maxHp} />
            </div>}
          </section>

          <aside className="battle-sidebar" aria-label="Điều khiển trận đấu">
            <div className="section-heading">
              <h2>{battleInventory === 'capture' ? 'Chọn cầu bắt' : battleInventory === 'consumable' ? 'Chọn vật phẩm'
                : showBattleSkills ? 'Chọn kỹ năng' : showBattleSwitch ? 'Chọn sủng vật' : 'Chọn hành động'}</h2>
              {(battleInventory || showBattleSkills || showBattleSwitch) &&
                <button className="btn btn-quiet" onClick={() => {
                  setBattleInventory(undefined);
                  setShowBattleSkills(false);
                  setShowBattleSwitch(false);
                }}>Quay lại</button>}
            </div>
            {battleInventory ? (
              <div className="game-list">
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
              <div className="game-list">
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
            ) : showBattleSkills ? (
              <div className="game-list">
                {availableSkills(activePet?.petId ?? -1, activePet?.level ?? 0).map(({ row, id, name }) => {
                  const remaining = Math.max(0, row[5] - (activePet?.skillUses?.[id] ?? 0));
                  return <button key={id} className="play-list-button" disabled={!remaining || Boolean(battleEffect)}
                    onClick={() => handleUseSkill(id)}><span><strong>{name}</strong><small>{gameDb.chs[row[2]]}</small></span>
                    <b>{remaining}/{row[5]}</b></button>;
                })}
                {!availableSkills(activePet?.petId ?? -1, activePet?.level ?? 0).length && <p className="muted">Sủng vật chưa có kỹ năng khả dụng.</p>}
              </div>
            ) : (
              <div className="battle-controls">
                <div className="action-grid">
                  <button className="btn btn-primary" disabled={Boolean(battleEffect)} onClick={() => handleUseSkill()}><Swords size={17} /> Tấn công</button>
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect)} onClick={() => setShowBattleSkills(true)}><Flame size={17} /> Kỹ năng</button>
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect || battle.trainerId)} onClick={() => setBattleInventory('capture')}>Bắt sủng vật</button>
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect)} onClick={() => setBattleInventory('consumable')}>Dùng vật phẩm</button>
                  <button className="btn btn-secondary" disabled={Boolean(battleEffect)} onClick={() => setShowBattleSwitch(true)}>Đổi sủng vật</button>
                  <button className="btn btn-quiet" disabled={Boolean(battleEffect || battle.trainerId)} onClick={fleeBattle}>Chạy trốn</button>
                </div>
                {battle.trainerId && <p className="muted">Trận đấu tập khóa bắt thú và chạy trốn.</p>}
              </div>
            )}
            <div className="battle-log">
              <p role="status">{battle.log}</p>
              {battleHistory.length > 1 && <details><summary>Nhật ký trận đấu</summary>
                <ol>{battleHistory.map((line, index) => <li key={index}>{line}</li>)}</ol>
              </details>}
            </div>
          </aside>
        </div>
      ) : (
          <section className="world-panel" aria-label="Bản đồ và điều khiển">
            <div className="world-stage">
              <div className="world-frame">
                {gameScreen === 'overworld' ? (
                  <canvas ref={canvasRef} width={NATIVE_W} height={NATIVE_H} className="pixel-canvas world-canvas"
                    aria-label={areaName + '. Vị trí ' + playerSave.x + ', ' + playerSave.y} />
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
            <div className="game-dock">
              <div className="dpad" aria-label="Di chuyển">
                <button className="dpad-up btn btn-icon" aria-label="Lên" onClick={() => movePlayer(0, -1, 'up')}><ChevronUp /></button>
                <button className="dpad-left btn btn-icon" aria-label="Trái" onClick={() => movePlayer(-1, 0, 'left')}><ChevronLeft /></button>
                <button className="dpad-right btn btn-icon" aria-label="Phải" onClick={() => movePlayer(1, 0, 'right')}><ChevronRight /></button>
                <button className="dpad-down btn btn-icon" aria-label="Xuống" onClick={() => movePlayer(0, 1, 'down')}><ChevronDown /></button>
              </div>
              <div className="dock-actions">
                <button className="btn btn-secondary" onClick={() => setShowGameMenu(true)} disabled={mapSelectionBlocked}><Menu size={17} /> Menu</button>
                <button className="btn btn-primary" onClick={handleActionA} disabled={interactionBlocked}><Hand size={18} /> Tương tác <kbd>Enter</kbd></button>
                <button className="btn btn-secondary" onClick={() => openBag('items')} disabled={Boolean(dialogText || interactionBlocked)}><Backpack size={18} /> Túi đồ</button>
                <button className="btn btn-secondary" onClick={() => setShowQuests(true)} disabled={Boolean(dialogText || interactionBlocked)}><BookOpen size={18} /> Nhiệm vụ</button>
              </div>
            </div>
          </section>
      )}
        </div>

      {statusToast && !gameModalOpen && <p className="game-toast" role="status">{statusToast}</p>}

      {showBag && <GameSheet inside status={statusToast} title="Hành trang" onClose={() => setShowBag(false)}>
        <nav className="mode-switch sheet-tabs" aria-label="Hành trang">
          <button className="mode-button" aria-pressed={bagView === 'items'} onClick={() => setBagView('items')}>Vật phẩm</button>
          <button className="mode-button" aria-pressed={bagView === 'party'} onClick={() => setBagView('party')}>Đội hình ({playerSave.party.length})</button>
        </nav>
        <div className="game-list">
          {bagView === 'party' ? playerSave.party.map((slot, index) => {
            const pet = mods.pets.find((p) => p.id === slot.petId);
            return <div className="game-row" key={index}>
              {pet && <SpritePreview spriteId={pet.spriteId} size={48} />}
              <div><strong>{pet?.name ?? 'Sủng vật'} · Cấp {slot.level}</strong><HealthBar label={'HP ' + (pet?.name ?? 'sủng vật')} hp={slot.hp} max={slot.maxHp} /></div>
              {index ? <button className="btn btn-secondary" disabled={slot.hp <= 0} onClick={() => switchActivePet(index)}>Ra trận</button> : <span className="badge">Dẫn đầu</span>}
            </div>;
          }) : playerSave.inventory.map((slot) => {
            const item = mods.items.find((entry) => entry.id === slot.itemId);
            return <div className="game-row" key={slot.itemId}>
              {item && <ItemIcon {...resolveItemIconProps(item, mods)} size={34} />}
              <div><strong>{item?.name ?? 'Vật phẩm #' + slot.itemId} ×{slot.qty}</strong><small>{item?.description}</small></div>
              {item?.category === 'consumable' && <button className="btn btn-primary" onClick={() => useItemOutOfBattle(item.id)}>Dùng</button>}
            </div>;
          })}
          {bagView === 'items' && !playerSave.inventory.length && <p className="muted">Túi đồ đang trống.</p>}
        </div>
        <div className="sheet-actions">
          <button className="btn btn-secondary" onClick={openShop}><ShoppingBag size={17} /> Cửa hàng</button>
          <button className="btn btn-secondary" onClick={openPetCare}><Shield size={17} /> Chăm sóc sủng vật</button>
        </div>
      </GameSheet>}

      {showQuests && <GameSheet inside status={statusToast} title="Nhật ký nhiệm vụ" onClose={() => setShowQuests(false)}>
        <div className="game-list">
          {quests.map(({ npc, quest, status }) => <article className="quest-row" key={npc.id}>
            <h3>{quest.title}</h3>
            <span className="badge">{status === 'active' ? 'Đang thực hiện' : status === 'ready' ? 'Có thể trả nhiệm vụ' : 'Đã hoàn thành'}</span>
            <p>{status === 'active' ? 'Đến Map #' + quest.targetMapId : status === 'ready'
              ? 'Gặp ' + npc.name + ' tại Map #' + npc.mapId : npc.id === SURVEY_NPC_ID ? 'Đã mở khóa đi dưới nước.' : 'Đã nhận phần thưởng.'}</p>
          </article>)}
          {!quests.length && <p className="muted">Chưa nhận nhiệm vụ. Hãy trò chuyện với một NPC trên bản đồ.</p>}
        </div>
      </GameSheet>}

      {showShop && <GameSheet inside status={statusToast} title="Cửa hàng" onClose={() => setShowShop(false)}>
        <div className="sheet-actions"><span>{playerSave.gold} vàng · {playerSave.medal ?? 0} huy chương</span>
          <button className="btn btn-secondary" onClick={recoverParty}>Hồi phục đội · 100 vàng</button></div>
        <h3>Mua vật phẩm</h3>
        <div className="game-list">
          {mods.items.filter((item) => item.category !== 'key' && item.currency !== 'unavailable').map((item) => (
            <div className="game-row" key={item.id}>
              <ItemIcon {...resolveItemIconProps(item, mods)} size={32} />
              <div><strong>{item.name}</strong><small>{item.price} {item.currency === 'medal' ? 'huy chương' : 'vàng'}</small></div>
              <button className="btn btn-secondary" onClick={() => buyItem(item.id)}>Mua</button>
            </div>
          ))}
        </div>
        <h3>Bán vật phẩm</h3>
        <div className="sheet-actions">
          {playerSave.inventory.flatMap(({ itemId }) => {
            const item = mods.items.find((entry) => entry.id === itemId);
            return item && item.category !== 'key' && (!item.currency || item.currency === 'gold') && item.price >= 2
              ? [<button key={itemId} className="btn btn-secondary" onClick={() => sellItem(itemId)}>Bán {item.name} · {Math.floor(item.price / 2)} vàng</button>] : [];
          })}
        </div>
      </GameSheet>}

      {showUpgrade && <GameSheet inside status={statusToast} title="Chăm sóc sủng vật" onClose={() => setShowUpgrade(false)}>
        <PetUpgradeOverlay gameDb={gameDb} mods={mods} playerSave={playerSave}
          onUpdateSave={onUpdateSave} onToast={showToast} />
      </GameSheet>}

      {showGameMenu && <GameSheet inside status={statusToast} title="Menu game" onClose={() => setShowGameMenu(false)}>
        <div className="game-menu-actions">
          <button className="btn btn-secondary" onClick={() => openBag('items')}><Backpack size={17} /> Túi đồ</button>
          <button className="btn btn-secondary" onClick={() => openBag('party')}><Shield size={17} /> Đội hình</button>
          <button className="btn btn-secondary" onClick={() => {
            setShowGameMenu(false);
            setShowQuests(true);
          }}><BookOpen size={17} /> Nhiệm vụ</button>
          <button className="btn btn-secondary" onClick={openShop}><ShoppingBag size={17} /> Cửa hàng</button>
          <button className="btn btn-secondary" onClick={openPetCare}><Flame size={17} /> Chăm sóc sủng vật</button>
          <button className="btn btn-primary" onClick={() => setShowGameMenu(false)}>Tiếp tục</button>
        </div>
      </GameSheet>}
      </section>
      </div>

      <aside className="map-selector panel" aria-label="Chọn bản đồ">
        <h2><MapPin size={19} aria-hidden="true" /> Chọn bản đồ</h2>
        <label>Bản đồ
          <select value={playerSave.mapId} disabled={mapSelectionBlocked} onChange={(event) => selectMap(Number(event.target.value))}>
            {gameDb.mapIndex.map((map) => <option key={map.id} value={map.id}>
              Map #{map.id} · {gameDb.chs[384 + map.id] ?? map.width + '×' + map.height}
            </option>)}
          </select>
        </label>
        <p className="muted">Đang ở Map #{playerSave.mapId} · {areaName}</p>
        {testing && <div className="map-test-options">
          <button className="btn btn-secondary" disabled={mapSelectionBlocked} onClick={startWildBattle}><Swords size={17} /> Gặp quái ngay</button>
          <p className="muted">Tiến trình chơi thử được lưu riêng trong phiên này.</p>
        </div>}
      </aside>

      {showSettings && <GameSheet status={statusToast} title="Cài đặt và lưu game" onClose={() => setShowSettings(false)}>
        {!testing && <div className="sheet-actions">
          <button className="btn btn-primary" onClick={() => {
            onUpdateSave(playerSave);
            setShowSettings(false);
            showToast('Đã lưu tiến trình.');
          }}><Save size={17} /> Lưu game</button>
          <button className="btn btn-secondary" onClick={handleExportSave}><Download size={17} /> Xuất save</button>
          <label className="btn btn-secondary file-button"><Upload size={17} /> Nạp save
            <input type="file" accept=".json" aria-label="Nạp save" onChange={(event) => {
              handleImportSave(event);
              event.target.value = '';
            }} />
          </label>
        </div>}
        <button className="btn btn-quiet" onClick={() => { setShowSettings(false); setGameScreen('title'); }}>
          <RotateCcw size={16} /> Về màn hình bắt đầu
        </button>
      </GameSheet>}
    </div>
  );
};


function HealthBar({ label, hp, max, enemy = false }: { label: string; hp: number; max: number; enemy?: boolean }) {
  return <div className={enemy ? 'health health-enemy' : 'health'}>
    <progress aria-label={label} max={max} value={hp} /><span>{hp}/{max} HP</span>
  </div>;
}

function GameSheet({ title, status, inside = false, onClose, children }: React.PropsWithChildren<{
  title: string;
  status: string | null;
  inside?: boolean;
  onClose: () => void;
}>) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (inside) {
      const previous = document.activeElement;
      dialog.querySelector('button')?.focus();
      return () => {
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      };
    }
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [inside]);
  return (
    <dialog ref={ref} open={inside || undefined}
      className={inside ? 'game-sheet game-sheet-inside' : 'game-sheet'} aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (inside && event.key === 'Escape') {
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
