import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Maximize2,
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
import { createPlayerSave, loadMap, loadModTiles, parsePlayerSave, savePlayerSave } from '../services/gameData';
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
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const movingBetweenMaps = useRef(false);
  const battleAction = useRef(false);
  const battleTimer = useRef<ReturnType<typeof setTimeout>>();
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();

  const [gameScreen, setGameScreen] = useState<GameScreen>('title');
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
  const [menuBgImg, setMenuBgImg] = useState<HTMLImageElement | null>(null);
  const [goldImg, setGoldImg] = useState<HTMLImageElement | null>(null);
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
  const [showShop, setShowShop] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showBattleSwitch, setShowBattleSwitch] = useState(false);
  const [showBattleSkills, setShowBattleSkills] = useState(false);
  const [showPauseMenu, setShowPauseMenu] = useState(false);
  const [showQuests, setShowQuests] = useState(false);
  const [battleInventory, setBattleInventory] = useState<'capture' | 'consumable'>();
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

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

    const mImg = new Image();
    mImg.onload = () => setMenuBgImg(mImg);
    mImg.src = '/assets/tex/menu.png';

    const gImg = new Image();
    gImg.onload = () => setGoldImg(gImg);
    gImg.src = '/assets/tex/gold.png';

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

    if (gameScreen === 'title') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, NATIVE_W, NATIVE_H);
      if (menuBgImg) {
        ctx.drawImage(menuBgImg, 0, 0, NATIVE_W, NATIVE_H);
      }
      // Classic J2ME Menu Box
      const options = ['Tiếp tục', 'Chơi mới', 'Hướng dẫn'];
      const boxW = 148;
      const boxH = 92;
      const bx = (NATIVE_W - boxW) / 2;
      const by = 196;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, boxW, boxH);

      options.forEach((opt, idx) => {
        const y = by + 26 + idx * 24;
        const selected = titleMenuIdx === idx;
        if (selected) {
          ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
          ctx.fillRect(bx + 8, y - 15, boxW - 16, 20);
        }
        ctx.fillStyle = selected ? '#fde047' : '#f8fafc';
        ctx.font = selected ? 'bold 12px sans-serif' : '12px sans-serif';
        ctx.fillText(selected ? `▶ ${opt}` : `   ${opt}`, bx + 20, y);
      });
      return;
    }

    if (gameScreen === 'help') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, NATIVE_W, NATIVE_H);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 14, NATIVE_W - 20, NATIVE_H - 28);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('HƯỚNG DẪN CHƠI', 58, 40);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '11px sans-serif';
      const lines = [
        '• Mũi tên / WASD: Di chuyển',
        '• Enter / OK: Nói chuyện NPC',
        '• Đi vào ô xanh: Qua Map mới',
        '• Đi trên map để gặp Sủng Vật',
        '• Esc: Mở Túi đồ & Đội hình',
        '• Dùng các Tab Studio ở trên để',
        '  thêm vật phẩm, sủng vật, map!',
      ];
      lines.forEach((l, i) => ctx.fillText(l, 22, 74 + i * 24));
      ctx.fillStyle = '#fde047';
      ctx.fillText('Nhấn OK / Enter để quay lại', 42, 286);
      return;
    }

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

    // Top J2ME Status Bar with real Vietnamese area name
    const mapTitle = gameDb.chs[384 + currentMap.id] || `Khu vực #${currentMap.id}`;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(0, 0, NATIVE_W, 20);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(mapTitle.slice(0, 24), 6, 13);
    if (goldImg) {
      ctx.drawImage(goldImg, NATIVE_W - 64, 3, 13, 13);
    }
    ctx.fillStyle = '#fde047';
    ctx.fillText(`${playerSave.gold}`, NATIVE_W - 48, 13);

    // Bottom J2ME Softkey Bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.fillRect(0, NATIVE_H - 22, NATIVE_W, 22);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, NATIVE_H - 22);
    ctx.lineTo(NATIVE_W, NATIVE_H - 22);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('Menu (Esc)', 8, NATIVE_H - 7);
    ctx.fillText('Tương tác (OK)', NATIVE_W - 92, NATIVE_H - 7);
  }, [
    gameScreen,
    titleMenuIdx,
    menuBgImg,
    goldImg,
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
        onUpdateSave(createPlayerSave());
        setGameScreen('overworld');
      } else {
        setGameScreen('help');
      }
    },
    [onUpdateSave]
  );

  const changeMap = useCallback(async (
    mapId: number, x: number, y: number, save: PlayerSaveState, countForQuest: boolean
  ) => {
    if (movingBetweenMaps.current || !gameDb.mapIndex.some((map) => map.id === mapId)) return;
    movingBetweenMaps.current = true;
    try {
      const map = mods.editedMaps[mapId] ?? await loadMap(mapId);
      const spawn = findSpawn(map, x, y, mods.npcs, hasWaterAccess(save));
      if (!spawn) throw new Error('Không có ô trống');
      const next = { ...save, mapId, ...spawn };
      onUpdateSave(countForQuest ? visitMap(next, mods.npcs) : next);
    } catch {
      setStatusToast('Không thể chuyển bản đồ.');
    } finally {
      movingBetweenMaps.current = false;
    }
  }, [gameDb.mapIndex, mods.editedMaps, mods.npcs, onUpdateSave]);

  const movePlayer = useCallback(
    (dx: number, dy: number, dir: PlayerSaveState['direction']) => {
      if (gameScreen === 'title') {
        if (dy < 0) setTitleMenuIdx((i) => (i + 2) % 3);
        if (dy > 0) setTitleMenuIdx((i) => (i + 1) % 3);
        return;
      }
      if (gameScreen !== 'overworld' || !currentMap || currentMap.id !== playerSave.mapId || movingBetweenMaps.current ||
        battle || dialogText || showBag || showShop || showUpgrade || showQuests || showPauseMenu) {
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
      showPauseMenu,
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
        showUpgrade || showQuests || showPauseMenu || movingBetweenMaps.current) return;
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
    showBag, showShop, showUpgrade, showQuests, showPauseMenu,
  ]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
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
          setShowPauseMenu((v) => !v);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movePlayer, handleActionA, gameScreen, battle]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * NATIVE_W;
    const y = ((e.clientY - rect.top) / rect.height) * NATIVE_H;

    if (gameScreen === 'title') {
      if (y >= 205 && y < 230) confirmTitleOption(0);
      else if (y >= 230 && y < 254) confirmTitleOption(1);
      else if (y >= 254 && y < 285) confirmTitleOption(2);
    } else if (gameScreen === 'help') {
      setGameScreen('title');
    } else if (gameScreen === 'overworld' && y >= NATIVE_H - 22) {
      if (x < NATIVE_W / 2) setShowPauseMenu((v) => !v);
      else handleActionA();
    }
  };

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
    reader.onload = () => {
      try {
        const parsed = parsePlayerSave(String(reader.result));
        if (!gameDb.mapIndex.some((map) => map.id === parsed.mapId)) throw new Error('Map không tồn tại');
        void changeMap(parsed.mapId, parsed.x, parsed.y, parsed, false);
      } catch {
        showToast('File save không hợp lệ!');
      }
    };
    reader.readAsText(file);
  };

  const scaleStyle: React.CSSProperties =
    scaleMode === '1x'
      ? { width: 240, height: 320 }
      : scaleMode === '2x'
        ? { width: 480, height: 640 }
        : scaleMode === '3x'
          ? { width: 720, height: 960 }
          : { width: 'min(92vw, 540px)', aspectRatio: '3 / 4' };

  const activePet = playerSave.party[0];
  const activePetInfo = mods.pets.find((p) => p.id === activePet?.petId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background: 'var(--bg-panel)',
          padding: '12px 16px',
          borderRadius: 12,
          border: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginRight: 4 }}>
            Kích cỡ màn hình:
          </span>
          {(['1x', '2x', '3x', 'fit'] as ScreenScaleMode[]).map((mode) => (
            <button
              key={mode}
              className={`btn ${scaleMode === mode ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setScaleMode(mode)}
              style={{ padding: '6px 12px' }}
            >
              {mode === 'fit' ? 'Fit' : mode.toUpperCase()}
            </button>
          ))}
          <button
            className="btn btn-secondary"
            onClick={() => stageRef.current?.requestFullscreen?.()}
            style={{ padding: '6px 12px' }}
          >
            <Maximize2 size={14} /> Fullscreen
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary"
            onClick={() => {
              setGameScreen('overworld');
              setShowUpgrade((v) => !v);
              setShowBag(false);
              setShowShop(false);
            }}
          >
            Nâng cấp Pet
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => {
              setGameScreen('overworld');
              setShowBag((v) => !v);
              setShowUpgrade(false);
              setShowShop(false);
            }}
          >
            <Backpack size={15} /> Túi đồ ({playerSave.inventory.length})
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              savePlayerSave(playerSave);
              showToast('Đã lưu tiến trình vào trình duyệt!');
            }}
          >
            <Save size={15} /> Lưu Game
          </button>
          <button className="btn btn-secondary" onClick={handleExportSave}>
            <Download size={15} /> Xuất Save
          </button>
          <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Nạp Save
            <input type="file" accept=".json" hidden disabled={!!battle} onChange={handleImportSave} />
          </label>
          <button
            className="btn btn-danger"
            onClick={() => {
              localStorage.removeItem('vqsv_player_save_v1');
              window.location.reload();
            }}
            title="Chơi lại từ đầu"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {/* Main Stage + Virtual Controls */}
      <div
        ref={stageRef}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: 24,
          background: '#090d16',
          padding: 24,
          borderRadius: 14,
          border: '1px solid var(--border)',
        }}
      >
        {/* Game Screen */}
        <div
          style={{
            position: 'relative',
            ...scaleStyle,
            borderRadius: 10,
            overflow: 'hidden',
            border: '3px solid #334155',
            boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            background: '#000',
          }}
        >
          <canvas
            ref={canvasRef}
            width={NATIVE_W}
            height={NATIVE_H}
            onClick={handleCanvasClick}
            className="pixel-canvas"
            style={{ width: '100%', height: '100%', display: 'block', cursor: 'pointer' }}
          />

          {/* Toast */}
          {mapError && <p role="alert">Không tải được bản đồ. Hãy chọn lại bản đồ hoặc nạp save khác.</p>}
          {statusToast && (
            <div
              style={{
                position: 'absolute',
                top: 26,
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'rgba(15, 23, 42, 0.92)',
                border: '1px solid var(--accent)',
                color: '#fff',
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 12,
                whiteSpace: 'nowrap',
              }}
            >
              {statusToast}
            </div>
          )}

          {/* J2ME Pause Menu */}
          {showPauseMenu && gameScreen === 'overworld' && !battle && (
            <div
              style={{
                position: 'absolute',
                inset: '36px 28px',
                background: 'rgba(15, 23, 42, 0.95)',
                border: '2px solid #f59e0b',
                borderRadius: 10,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ textAlign: 'center', color: '#fde047', fontSize: 14 }}>
                MENU GAME
              </strong>
              <button
                className="btn btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  setShowPauseMenu(false);
                  setShowBag(true);
                }}
              >
                Đội hình &amp; Túi đồ
              </button>
              <button
                className="btn btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  setShowPauseMenu(false);
                  setShowUpgrade(true);
                }}
              >
                Nâng cấp &amp; Tiến hóa
              </button>
              <button
                className="btn btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  setShowPauseMenu(false);
                  setShowShop(true);
                }}
              >
                Cửa hàng (Shop)
              </button>
              <button
                className="btn btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  savePlayerSave(playerSave);
                  setShowPauseMenu(false);
                  showToast('Đã lưu tiến trình!');
                }}
              >
                Lưu Tiến Trình
              </button>
              <button
                className="btn btn-secondary"
                style={{ justifyContent: 'center' }}
                onClick={() => {
                  setShowPauseMenu(false);
                  setGameScreen('title');
                }}
              >
                Về Màn Hình Chính
              </button>
              <button
                className="btn btn-primary"
                style={{ justifyContent: 'center', marginTop: 'auto' }}
                onClick={() => setShowPauseMenu(false)}
              >
                Tiếp tục chơi
              </button>
            </div>
          )}

          {/* NPC Dialog Overlay */}
          {dialogText && (
            <div
              onClick={() => setDialogText(null)}
              style={{
                position: 'absolute',
                inset: 'auto 8px 26px 8px',
                background: 'rgba(15, 23, 42, 0.95)',
                border: '2px solid #facc15',
                borderRadius: 8,
                padding: 12,
                fontSize: 13,
                lineHeight: 1.5,
                cursor: 'pointer',
              }}
            >
              <p style={{ whiteSpace: 'pre-line' }}>{dialogText}</p>
              {dialogTrainer?.challenge && <button className="btn btn-primary" onClick={(event) => {
                event.stopPropagation();
                const pet = mods.pets.find((entry) => entry.id === dialogTrainer.challenge?.petId);
                if (!pet || !dialogTrainer.challenge) return showToast('Không tìm thấy sủng vật đấu tập.');
                setDialogText(null);
                beginBattle(pet, Math.max(1, Math.min(LEVEL_LIMIT, dialogTrainer.challenge.level)), dialogTrainer);
              }}>Đấu tập</button>}
              <div style={{ textAlign: 'right', fontSize: 11, color: '#facc15', marginTop: 6 }}>
                Nhấn Enter hoặc click để đóng ▼
              </div>
            </div>
          )}

          {/* Bag Overlay */}
          {showBag && !battle && (
            <div
              style={{
                position: 'absolute',
                inset: 12,
                background: 'rgba(15, 23, 42, 0.96)',
                border: '2px solid var(--info)',
                borderRadius: 10,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>Đội hình &amp; Túi đồ</strong>
                <button className="btn btn-secondary" onClick={() => setShowBag(false)}>
                  Đóng
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Sủng vật ({playerSave.party.length}):
              </div>
              {playerSave.party.map((slot, idx) => {
                const pet = mods.pets.find((p) => p.id === slot.petId);
                return (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--bg-card)',
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {pet && <SpritePreview spriteId={pet.spriteId} size={28} />}
                      <div>
                        <div>
                          {pet?.name || `Pet #${slot.petId}`} (Lv.{slot.level})
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--success)' }}>
                          HP {slot.hp}/{slot.maxHp}
                        </div>
                      </div>
                    </div>
                    {idx === 0 ? (
                      <span className="badge">Ra trận</span>
                    ) : (
                      <button
                        className="btn btn-primary"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => switchActivePet(idx)}
                      >
                        Đổi ra
                      </button>
                    )}
                  </div>
                );
              })}
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  marginTop: 6,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>Vật phẩm ({playerSave.inventory.length}):</span>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={() => {
                    setShowBag(false);
                    setShowShop(true);
                  }}
                >
                  Mua thêm ở Shop
                </button>
              </div>
              {playerSave.inventory.length === 0 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 0' }}>
                  Túi đồ đang trống. Hãy vào Shop mua thêm Cầu hoặc Thuốc!
                </div>
              )}
              {playerSave.inventory.map((slot) => {
                const item = mods.items.find((i) => i.id === slot.itemId);
                return (
                  <div
                    key={slot.itemId}
                    style={{
                      background: 'var(--bg-card)',
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {item && <ItemIcon {...resolveItemIconProps(item, mods)} size={26} />}
                      <span>
                        {item?.name || `Item #${slot.itemId}`} (x{slot.qty})
                      </span>
                    </div>
                    {item?.category === 'consumable' && (
                      <button
                        className="btn btn-primary"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={() => useItemOutOfBattle(slot.itemId)}
                      >
                        Dùng
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Shop Overlay */}
          {showShop && !battle && (
            <div
              style={{
                position: 'absolute',
                inset: 12,
                background: 'rgba(15, 23, 42, 0.97)',
                border: '2px solid #f59e0b',
                borderRadius: 10,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14, color: '#fde047' }}>
                  Cửa Hàng ({playerSave.gold}G)
                </strong>
                <button className="btn btn-secondary" onClick={() => setShowShop(false)}>
                  Đóng
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                <span>{playerSave.gold} vàng · {playerSave.medal ?? 0} huy chương</span>
                <button className="btn btn-secondary" onClick={recoverParty}>Hồi phục đội (100 vàng)</button>
              </div>
              <strong>Bán vật phẩm</strong>
              {playerSave.inventory.flatMap((entry) => {
                const item = mods.items.find((candidate) => candidate.id === entry.itemId);
                if (!item || item.category === 'key' || (item.currency && item.currency !== 'gold') || item.price < 2) return [];
                return [<button key={entry.itemId} className="btn btn-secondary" onClick={() => sellItem(entry.itemId)}>
                  Bán {item.name} · {Math.floor(item.price / 2)} vàng
                </button>];
              })}
              <strong>Mua vật phẩm</strong>
              {mods.items
                .filter(
                  (i) => i.currency !== 'unavailable' && (
                    i.category === 'consumable' ||
                    i.category === 'capture' ||
                    i.category === 'equipment')
                )
                .map((item) => (
                  <div
                    key={item.id}
                    style={{
                      background: 'var(--bg-card)',
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ItemIcon {...resolveItemIconProps(item, mods)} size={26} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{item.name}</div>
                        <div style={{ fontSize: 10, color: '#fde047' }}>{item.price} {item.currency === 'medal' ? 'huy chương' : 'vàng'}</div>
                      </div>
                    </div>
                    <button
                      className="btn btn-primary"
                      style={{ padding: '4px 10px', fontSize: 11 }}
                      onClick={() => buyItem(item.id)}
                    >
                      Mua
                    </button>
                  </div>
                ))}
            </div>
          )}

          {/* Pet Upgrade & Evolution Overlay */}
          {showUpgrade && !battle && (
            <PetUpgradeOverlay
              gameDb={gameDb}
              mods={mods}
              playerSave={playerSave}
              onUpdateSave={onUpdateSave}
              onClose={() => setShowUpgrade(false)}
              onToast={showToast}
            />
          )}

          {/* Turn-Based Battle Overlay with Real Pixel-Art Sprites */}
          {battle && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(180deg, #1e3a5f 0%, #0f172a 100%)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: 12,
              }}
            >
              <div
                style={{
                  background: 'rgba(0,0,0,0.55)',
                  padding: 8,
                  borderRadius: 8,
                  border: '1px solid #f59e0b',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                  <strong>{battle.enemyName}</strong>
                  <span>Lv.{battle.enemyLevel}</span>
                </div>
                <div
                  style={{
                    height: 6,
                    background: '#334155',
                    borderRadius: 4,
                    marginTop: 5,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${(battle.enemyHp / battle.enemyMaxHp) * 100}%`,
                      height: '100%',
                      background: 'var(--danger)',
                    }}
                  />
                </div>
              </div>

              <canvas
                ref={battleCanvasRef}
                width={240}
                height={155}
                className="pixel-canvas"
                style={{ width: '100%', height: 'auto' }}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <p
                  style={{
                    fontSize: 11,
                    color: '#e2e8f0',
                    background: 'rgba(0,0,0,0.55)',
                    padding: '6px 8px',
                    borderRadius: 6,
                    border: '1px solid #475569',
                  }}
                >
                  {battle.log}
                </p>
                {activePet && (
                  <div style={{ fontSize: 11, color: 'var(--success)' }}>
                    {activePetInfo?.name || 'Sủng vật'}: HP {activePet.hp}/{activePet.maxHp}
                  </div>
                )}
                {battleInventory ? (
                  <div style={{ display: 'grid', gap: 4, maxHeight: 110, overflowY: 'auto' }}>
                    <button className="btn btn-secondary" onClick={() => setBattleInventory(undefined)}>Quay lại</button>
                    {playerSave.inventory.flatMap(({ itemId, qty }) => {
                      const item = mods.items.find((entry) => entry.id === itemId && entry.category === battleInventory);
                      if (!item || qty < 1) return [];
                      const chance = battleInventory === 'capture'
                        ? ` · ${Math.round(captureChance(item, battle.enemyHp, battle.enemyMaxHp, battle.enemyLevel) * 100)}%` : '';
                      return [<button key={itemId} className="btn btn-secondary" disabled={!!battleEffect}
                        onClick={() => handleUseItemInBattle(itemId)}>{item.name} ×{qty}{chance}</button>];
                    })}
                  </div>
                ) : showBattleSwitch ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      maxHeight: 110,
                      overflowY: 'auto',
                      background: 'rgba(15,23,42,0.9)',
                      padding: 6,
                      borderRadius: 6,
                      border: '1px solid #f59e0b',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <strong>Chọn Sủng Vật:</strong>
                      <button
                        style={{ color: '#fde047', fontSize: 11 }}
                        onClick={() => setShowBattleSwitch(false)}
                      >
                        Quay lại
                      </button>
                    </div>
                    {playerSave.party.map((slot, idx) => {
                      const p = mods.pets.find((x) => x.id === slot.petId);
                      return (
                        <button
                          key={idx}
                          className="btn btn-secondary"
                          style={{
                            justifyContent: 'space-between',
                            padding: '4px 8px',
                            fontSize: 11,
                          }}
                          disabled={idx === 0 || slot.hp <= 0 || !!battleEffect}
                          onClick={() => switchActivePet(idx)}
                        >
                          <span>
                            {p?.name || `Pet #${slot.petId}`} (Lv.{slot.level})
                          </span>
                          <span>
                            {idx === 0 ? 'Đang đánh' : `HP ${slot.hp}/${slot.maxHp}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : showBattleSkills ? (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      maxHeight: 115,
                      overflowY: 'auto',
                      background: 'rgba(15,23,42,0.92)',
                      padding: 6,
                      borderRadius: 6,
                      border: '1px solid #f59e0b',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <strong>Chọn Kỹ năng ({activePetInfo?.name || 'Pet'}):</strong>
                      <button
                        style={{ color: '#fde047', fontSize: 11 }}
                        onClick={() => setShowBattleSkills(false)}
                      >
                        Quay lại
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
                      {availableSkills(activePet?.petId ?? -1, activePet?.level ?? 0)
                        .map(({ row, id, name }) => {
                          const remaining = row[5] - (activePet?.skillUses?.[id] ?? 0);
                          return (
                            <button
                              key={id}
                              className="btn btn-primary"
                              style={{ padding: '5px 6px', fontSize: 11, justifyContent: 'space-between' }}
                              disabled={remaining <= 0 || !!battleEffect}
                              onClick={() => handleUseSkill(id)}
                            >
                              <span>{name}</span>
                              <span style={{ opacity: 0.85 }}>{Math.max(0, remaining)}/{row[5]}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button className="btn btn-primary" style={{ fontSize: 12, padding: '6px' }} disabled={!!battleEffect} onClick={() => handleUseSkill()}>
                      Tấn công
                    </button>
                    <button
                      className="btn btn-primary"
                      style={{ fontSize: 12, padding: '6px', background: '#7c3aed' }}
                      onClick={() => setShowBattleSkills(true)}
                    >
                      Kỹ năng
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '6px' }}
                      disabled={!!battleEffect || !!battle.trainerId}
                      onClick={() => setBattleInventory('capture')}
                    >
                      Bắt Sủng Vật
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '6px' }}
                      disabled={!!battleEffect}
                      onClick={() => setBattleInventory('consumable')}
                    >
                      Dùng Thuốc
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '6px' }}
                      onClick={() => setShowBattleSwitch(true)}
                    >
                      Đổi Pet ({playerSave.party.length})
                    </button>
                    <button
                      className="btn btn-danger"
                      style={{ fontSize: 12, padding: '6px' }}
                      disabled={!!battleEffect || !!battle.trainerId}
                      onClick={fleeBattle}
                    >
                      Chạy trốn
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Side Info & Virtual Gamepad */}
        <div
          style={{
            width: 240,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Điều khiển</h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Dùng phím <strong>Mũi tên / WASD</strong> hoặc bấm nút bên dưới để di chuyển,{' '}
              <strong>OK / Enter</strong> để chọn hoặc nói chuyện NPC.
            </p>
          </div>

          <button className="btn btn-secondary" disabled={!!battle} onClick={() => setShowQuests((open) => !open)}>
            {showQuests ? 'Đóng nhật ký' : 'Nhật ký nhiệm vụ'}
          </button>
          {showQuests && <div>
            {mods.npcs.some((npc) => playerSave.questProgress?.[npc.id] && npc.quest)
              ? mods.npcs.map((npc) => {
                const status = playerSave.questProgress?.[npc.id];
                if (!status || !npc.quest) return null;
                return <p key={npc.id}><strong>{npc.quest.title}</strong><br />
                  {status === 'active' ? `Đến Map #${npc.quest.targetMapId}`
                    : status === 'ready' ? `Quay lại gặp ${npc.name} tại Map #${npc.mapId}`
                      : npc.id === SURVEY_NPC_ID ? 'Đã hoàn thành · Đã mở khóa đi dưới nước' : 'Đã hoàn thành'}
                </p>;
              })
              : <p>Chưa nhận nhiệm vụ.</p>}
          </div>}

          {/* Virtual D-Pad */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 48px)', gap: 6, justifyContent: 'center' }}>
            <div />
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(0, -1, 'up')}
            >
              <ChevronUp size={18} />
            </button>
            <div />
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(-1, 0, 'left')}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="btn btn-primary"
              style={{ height: 44, justifyContent: 'center', fontSize: 12 }}
              onClick={handleActionA}
            >
              OK
            </button>
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(1, 0, 'right')}
            >
              <ChevronRight size={18} />
            </button>
            <div />
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(0, 1, 'down')}
            >
              <ChevronDown size={18} />
            </button>
            <div />
          </div>

          <button
            className="btn btn-primary"
            style={{ justifyContent: 'center' }}
            disabled={!!battle || showQuests || showBag || showShop || showUpgrade}
            onClick={() => {
              setGameScreen('overworld');
              startWildBattle();
            }}
          >
            <Swords size={15} /> Gặp Quái Ngay (Test)
          </button>

          {/* Quick Teleport */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
              Chuyển nhanh Map (Test):
            </label>
            <select
              value={playerSave.mapId}
              disabled={!!battle}
              onChange={(e) => {
                setGameScreen('overworld');
                const nextId = Number(e.target.value);
                void changeMap(nextId, 5, 5, playerSave, false);
              }}
              style={{ width: '100%' }}
            >
              {gameDb.mapIndex.map((m) => (
                <option key={m.id} value={m.id}>
                  Map #{m.id} ({m.width}×{m.height})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
