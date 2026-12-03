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
  GameMap,
  PlayerSaveState,
  ScreenScaleMode,
  StudioModState,
  TileDef,
} from '../types/game';
import { loadMap, loadModTiles, savePlayerSave } from '../services/gameData';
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

  const [gameScreen, setGameScreen] = useState<GameScreen>('title');
  const [titleMenuIdx, setTitleMenuIdx] = useState(0);
  const [scaleMode, setScaleMode] = useState<ScreenScaleMode>('2x');
  const [currentMap, setCurrentMap] = useState<GameMap | null>(null);
  const [tiles, setTiles] = useState<TileDef[]>([]);
  const [tileImages, setTileImages] = useState<HTMLImageElement[]>([]);
  const [playerSprite, setPlayerSprite] = useState<LoadedSprite | null>(null);
  const [npcSprite, setNpcSprite] = useState<LoadedSprite | null>(null);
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
  } | null>(null);
  const [animTick, setAnimTick] = useState(0);

  const [dialogText, setDialogText] = useState<string | null>(null);
  const [showBag, setShowBag] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showBattleSwitch, setShowBattleSwitch] = useState(false);
  const [showBattleSkills, setShowBattleSkills] = useState(false);
  const [showPauseMenu, setShowPauseMenu] = useState(false);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 2200);
  };

  const switchActivePet = (idx: number) => {
    if (idx <= 0 || idx >= playerSave.party.length) return;
    const nextParty = [...playerSave.party];
    const [chosen] = nextParty.splice(idx, 1);
    nextParty.unshift(chosen);
    const nextSave = { ...playerSave, party: nextParty };
    onUpdateSave(nextSave);
    savePlayerSave(nextSave);
    const petName = mods.pets.find((p) => p.id === chosen.petId)?.name || `Pet #${chosen.petId}`;
    showToast(`Đã đổi ${petName} ra trận!`);
    if (battle) {
      setShowBattleSwitch(false);
      setBattle({ ...battle, log: `Đổi sang ${petName}!` });
    }
  };

  const useItemOutOfBattle = (itemId: number) => {
    const item = mods.items.find((i) => i.id === itemId);
    if (!item || item.category !== 'consumable' || playerSave.party.length === 0) return;
    const active = playerSave.party[0];
    if (active.hp >= active.maxHp) {
      showToast('Sủng vật đang đầy máu!');
      return;
    }
    const heal = Math.max(30, item.power * 2);
    const nextParty = playerSave.party.map((p, idx) =>
      idx === 0 ? { ...p, hp: Math.min(p.maxHp, p.hp + heal) } : p
    );
    const nextInv = playerSave.inventory
      .map((s) => (s.itemId === itemId ? { ...s, qty: s.qty - 1 } : s))
      .filter((s) => s.qty > 0);
    const nextSave = { ...playerSave, party: nextParty, inventory: nextInv };
    onUpdateSave(nextSave);
    savePlayerSave(nextSave);
    showToast(`Đã dùng ${item.name} (+${heal} HP)`);
  };

  const buyItem = (itemId: number) => {
    const item = mods.items.find((i) => i.id === itemId);
    if (!item) return;
    if (playerSave.gold < item.price) {
      showToast('Không đủ Vàng!');
      return;
    }
    const existing = playerSave.inventory.find((s) => s.itemId === itemId);
    const nextInv = existing
      ? playerSave.inventory.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + 1 } : s))
      : [...playerSave.inventory, { itemId, qty: 1 }];
    const nextSave = {
      ...playerSave,
      gold: playerSave.gold - item.price,
      inventory: nextInv,
    };
    onUpdateSave(nextSave);
    savePlayerSave(nextSave);
    showToast(`Đã mua ${item.name} (-${item.price}G)`);
  };

  // Load UI textures & sprites once
  useEffect(() => {
    loadFullSprite(0).then(setPlayerSprite);
    loadFullSprite(1).then(setNpcSprite);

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

  // Load map & tileset whenever playerSave.mapId or mods.editedMaps changes
  useEffect(() => {
    let cancelled = false;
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
    load().catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [playerSave.mapId, mods.editedMaps, gameDb.modInfo]);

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

    if (!currentMap || tiles.length === 0 || tileImages.length === 0) return;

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
      if (npcSprite) {
        drawSpriteFrame(ctx, npcSprite, animTick % 2, nx, ny);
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
    npcSprite,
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
      const hideForCapture = battleEffect?.type === 'capture' && battleEffect.step >= 6;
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
        const ballSx = (25 % 8) * 14;
        const ballSy = Math.floor(25 / 8) * 14;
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

  const startWildBattle = useCallback(() => {
    if (mods.pets.length === 0) return;
    const pet = mods.pets[Math.floor(Math.random() * Math.min(mods.pets.length, 30))];
    const lv = Math.max(2, Math.floor(Math.random() * 6) + 2);
    const maxHp = Math.max(40, Math.round((pet.hp * lv) / 10));
    setBattle({
      enemyPetId: pet.id,
      enemyName: pet.name,
      enemyLevel: lv,
      enemyHp: maxHp,
      enemyMaxHp: maxHp,
      enemySpriteId: pet.spriteId,
      log: `${pet.name} hoang dã (Lv.${lv}) xuất hiện!`,
    });
  }, [mods.pets]);

  const confirmTitleOption = useCallback(
    (idx: number) => {
      if (idx === 0) {
        setGameScreen('overworld');
      } else if (idx === 1) {
        const fresh: PlayerSaveState = {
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
        onUpdateSave(fresh);
        savePlayerSave(fresh);
        setGameScreen('overworld');
      } else {
        setGameScreen('help');
      }
    },
    [onUpdateSave]
  );

  const movePlayer = useCallback(
    (dx: number, dy: number, dir: PlayerSaveState['direction']) => {
      if (gameScreen === 'title') {
        if (dy < 0) setTitleMenuIdx((i) => (i + 2) % 3);
        if (dy > 0) setTitleMenuIdx((i) => (i + 1) % 3);
        return;
      }
      if (gameScreen !== 'overworld' || !currentMap || battle || dialogText || showBag || showPauseMenu) {
        return;
      }
      const nx = Math.max(0, Math.min(currentMap.width - 1, playerSave.x + dx));
      const ny = Math.max(0, Math.min(currentMap.height - 1, playerSave.y + dy));

      const portal = mods.portals.find(
        (p) => p.fromMapId === currentMap.id && p.x === nx && p.y === ny
      );
      if (portal) {
        const next: PlayerSaveState = {
          ...playerSave,
          mapId: portal.toMapId,
          x: portal.toX,
          y: portal.toY,
          direction: dir,
          steps: playerSave.steps + 1,
        };
        onUpdateSave(next);
        savePlayerSave(next);
        showToast(`Dịch chuyển tới Map #${portal.toMapId}`);
        return;
      }

      const nextSave: PlayerSaveState = {
        ...playerSave,
        x: nx,
        y: ny,
        direction: dir,
        steps: playerSave.steps + 1,
      };
      onUpdateSave(nextSave);
      if (nextSave.steps % 5 === 0) {
        savePlayerSave(nextSave);
      }

      if ((nx !== playerSave.x || ny !== playerSave.y) && Math.random() < 0.12) {
        startWildBattle();
      }
    },
    [
      gameScreen,
      currentMap,
      battle,
      dialogText,
      showBag,
      showPauseMenu,
      playerSave,
      mods.portals,
      onUpdateSave,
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
    if (!currentMap || battle) return;
    const npc = mods.npcs.find(
      (n) =>
        n.mapId === currentMap.id &&
        Math.abs(n.x - playerSave.x) + Math.abs(n.y - playerSave.y) <= 1
    );
    if (npc) {
      setDialogText(`${npc.name}: "${npc.dialog}"`);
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
    playerSave.x,
    playerSave.y,
  ]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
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

  const handleUseSkill = async (
    skillId: number,
    skillName: string,
    skillPower: number,
    skillElement?: number
  ) => {
    if (!battle || battleEffect) return;
    setShowBattleSkills(false);
    const active = playerSave.party[0];
    const myPet = mods.pets.find((p) => p.id === active?.petId) ?? mods.pets[0];
    const el = skillElement ?? myPet?.element ?? 0;
    const fxSpriteId = ELEMENT_SKILL_SPRITES[el] ?? 262;
    const fxSprite = await loadFullSprite(fxSpriteId);
    setSkillEffectSprite(fxSprite);
    setBattleEffect({ type: 'attack', step: 0 });
    const baseAtk = (myPet?.atk ?? 20) + (active?.level ?? 1) * 3 + (active?.bonusAtk ?? 0);
    const dmg = Math.max(
      14,
      Math.round((baseAtk * Math.max(50, skillPower)) / 65 + Math.random() * 10)
    );
    const nextEnemyHp = Math.max(0, battle.enemyHp - dmg);

    if (nextEnemyHp === 0) {
      const rewardGold = battle.enemyLevel * 25;
      const rewardExp = battle.enemyLevel * 35;
      let leveledUp = false;
      const nextParty = playerSave.party.map((p, idx) => {
        if (idx !== 0) return p;
        let nextExp = p.exp + rewardExp;
        let nextLv = p.level;
        let nextMaxHp = p.maxHp;
        let nextHp = p.hp;
        while (nextExp >= nextLv * 50) {
          nextExp -= nextLv * 50;
          nextLv += 1;
          nextMaxHp += 18;
          nextHp = nextMaxHp;
          leveledUp = true;
        }
        return { ...p, level: nextLv, exp: nextExp, maxHp: nextMaxHp, hp: nextHp };
      });
      const nextSave: PlayerSaveState = {
        ...playerSave,
        gold: playerSave.gold + rewardGold,
        party: nextParty,
      };
      onUpdateSave(nextSave);
      savePlayerSave(nextSave);
      setTimeout(() => {
        showToast(
          leveledUp
            ? `Thắng! +${rewardGold}G, +${rewardExp}EXP · LÊN CẤP Lv.${nextParty[0].level}!`
            : `Thắng ${battle.enemyName}! +${rewardGold}G, +${rewardExp}EXP`
        );
        setBattle(null);
      }, 750);
      return;
    }

    const enemyDmg = Math.max(4, Math.round(battle.enemyLevel * 3));
    const nextParty = playerSave.party.map((p, idx) =>
      idx === 0 ? { ...p, hp: Math.max(1, p.hp - enemyDmg) } : p
    );
    onUpdateSave({ ...playerSave, party: nextParty });
    setBattle({
      ...battle,
      enemyHp: nextEnemyHp,
      log: `${myPet?.name || 'Sủng vật'} dùng ${skillName} gây ${dmg} ST! Địch phản công ${enemyDmg} ST.`,
    });
  };

  const handleAttack = () => {
    const active = playerSave.party[0];
    const myPet = mods.pets.find((p) => p.id === active?.petId) ?? mods.pets[0];
    const baseSkillId = Math.min(60, (myPet?.element ?? 0) * 10);
    handleUseSkill(baseSkillId, 'Đòn đánh thường', 75);
  };

  const handleUseItemInBattle = (itemId: number) => {
    const item = mods.items.find((i) => i.id === itemId);
    if (!item || !battle || battleEffect) return;

    const nextInv = playerSave.inventory
      .map((slot) => (slot.itemId === itemId ? { ...slot, qty: slot.qty - 1 } : slot))
      .filter((slot) => slot.qty > 0);

    if (item.category === 'capture') {
      setBattleEffect({ type: 'capture', step: 0 });
      setBattle({ ...battle, log: `Đang ném ${item.name}...` });
      const chance = Math.min(0.95, 0.4 + (1 - battle.enemyHp / battle.enemyMaxHp) * 0.5);
      const caught = Math.random() < chance;
      setTimeout(() => {
        if (caught) {
          const nextSave: PlayerSaveState = {
            ...playerSave,
            inventory: nextInv,
            party: [
              ...playerSave.party,
              {
                petId: battle.enemyPetId,
                level: battle.enemyLevel,
                hp: battle.enemyMaxHp,
                maxHp: battle.enemyMaxHp,
                exp: 0,
              },
            ],
          };
          onUpdateSave(nextSave);
          savePlayerSave(nextSave);
          showToast(`Thu phục thành công ${battle.enemyName}!`);
          setBattle(null);
        } else {
          onUpdateSave({ ...playerSave, inventory: nextInv });
          setBattle((prev) =>
            prev ? { ...prev, log: `Ném ${item.name} nhưng ${prev.enemyName} thoát ra!` } : null
          );
        }
      }, 850);
      return;
    }

    setBattleEffect({ type: 'heal', step: 0 });
    const heal = Math.max(30, item.power * 2);
    const nextParty = playerSave.party.map((p, idx) =>
      idx === 0 ? { ...p, hp: Math.min(p.maxHp, p.hp + heal) } : p
    );
    onUpdateSave({ ...playerSave, inventory: nextInv, party: nextParty });
    setBattle({ ...battle, log: `Dùng ${item.name}, hồi ${heal} HP!` });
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
        const parsed = JSON.parse(String(reader.result)) as PlayerSaveState;
        onUpdateSave(parsed);
        savePlayerSave(parsed);
        showToast('Đã nạp file save!');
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
            <input type="file" accept=".json" hidden onChange={handleImportSave} />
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
              <p>{dialogText}</p>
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
              {mods.items
                .filter(
                  (i) =>
                    i.category === 'consumable' ||
                    i.category === 'capture' ||
                    i.category === 'equipment'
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
                        <div style={{ fontSize: 10, color: '#fde047' }}>{item.price} Vàng</div>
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
                {showBattleSwitch ? (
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
                          disabled={idx === 0}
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
                      {gameDb.db[1]
                        .map((row, idx) => ({ row, idx }))
                        .filter(({ row }) => row[0] === (activePetInfo?.element ?? 0) && row[3] > 0)
                        .slice(0, 4)
                        .map(({ row, idx }) => {
                          const sName = gameDb.chs[row[1]] || `Skill #${idx}`;
                          return (
                            <button
                              key={idx}
                              className="btn btn-primary"
                              style={{ padding: '5px 6px', fontSize: 11, justifyContent: 'space-between' }}
                              onClick={() => handleUseSkill(idx, sName, row[3], row[0])}
                            >
                              <span>{sName}</span>
                              <span style={{ opacity: 0.85 }}>{row[3]}</span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    <button className="btn btn-primary" style={{ fontSize: 12, padding: '6px' }} onClick={handleAttack}>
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
                      onClick={() => {
                        const cap = playerSave.inventory.find(
                          (s) => mods.items.find((i) => i.id === s.itemId)?.category === 'capture'
                        );
                        if (cap) handleUseItemInBattle(cap.itemId);
                        else setBattle({ ...battle, log: 'Hết cầu bắt sủng vật!' });
                      }}
                    >
                      Bắt Sủng Vật
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '6px' }}
                      onClick={() => {
                        const heal = playerSave.inventory.find(
                          (s) => mods.items.find((i) => i.id === s.itemId)?.category === 'consumable'
                        );
                        if (heal) handleUseItemInBattle(heal.itemId);
                        else setBattle({ ...battle, log: 'Hết thuốc hồi máu!' });
                      }}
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
                      onClick={() => {
                        setShowBattleSwitch(false);
                        setShowBattleSkills(false);
                        setBattle(null);
                      }}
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
              onChange={(e) => {
                setGameScreen('overworld');
                const nextId = Number(e.target.value);
                onUpdateSave({ ...playerSave, mapId: nextId, x: 5, y: 5 });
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
