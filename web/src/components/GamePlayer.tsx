import { describeSkill } from '../services/skillDescription';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Maximize2,
  BookOpen, CircleDot, DoorOpen, FlaskConical, Footprints, Hand, House, PawPrint,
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
  CustomPortal,
  EncounterRoll,
  GameMap,
  PartyPetSlot,
  PlayerSaveState,
  StudioModState,
  TileDef,
} from '../types/game';
import { createPlayerSave, loadMap, loadModTiles, parsePlayerSave } from '../services/gameData';
import type { createStartingSave } from '../services/gameData';
import { missingOwnedSpecies } from '../services/petCatalog';
import { advanceNpcQuest, applyPetConsumable, canEnterTile, captureChance, consumeItem, eggWinsNeeded, encounterMaxHp, experienceToNextLevel, findSpawn,
  hasWaterAccess, isWaterTile, LEVEL_LIMIT, npcQuestDeliveryIssue, receivePet, SURVEY_NPC_ID, visitMap } from '../services/gameplay';
import { encounterSkills, initializePetSkillbooks, learnedPetSkills, speciesStarterSkills } from '../services/petSkillbook';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';
import { drawEntitySprite, drawSpriteFrame, EntitySprite, LoadedSprite, loadEntitySprite, loadFullSprite } from '../services/spriteRenderer';
import { imageSource, petPortraitSource } from '../services/studioArtwork';
import { clipStepMs, HIT_START_STEP, poseDuringHit } from '../services/battleAnimation';
import { drawBattleArtwork, HIGH_DETAIL_DENSITY, loadBattleArtwork } from '../services/battleArtwork';
import type { BattleArtwork } from '../services/battleArtwork';
import { resolveItemIconProps } from './ItemEditor';
import { ItemIcon, loadItemSheet } from './ItemIcon';
import { PetRoster } from './PetRoster';
import { SpritePreview } from './SpritePreview';
import { BattleMove, BattleMoveBar } from './BattleMoveBar';
import { SkillPracticeReport, type PracticeEntry } from './SkillPracticeReport';
import { encounterDistance, encounterQualityFactors, isEncounterTerrain, mapEncounterRoom, rollEncounter, roomEncounters } from '../services/mapEncounters';
import { drawSkillEffect, loadSkillArt } from '../services/skillEffects';
import { skillEffectVisualId, skillVideoLength } from '../services/skillArtwork';
import { drawSkillVideo, loadedSkillVideo, loadSkillVideo } from '../services/skillVideoEffect';
import { advanceCombatant, blocksBattleAction, findStatus, getPetCombatant, previewSkillDamage,
  resolveBattleSkill, statusName, type BattleSkill, type BattleStatus, type Combatant } from '../services/battleRules';

interface GamePlayerProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  testing?: boolean;
  embeddedTest?: boolean;
  studioEncounter?: Omit<EncounterRoll, 'quality'> & { quality?: number };
  studioRoomId?: number;
  studioSkillId?: number;
  onPracticeReport?: (entries: PracticeEntry[]) => void;
  getStartingSave?: () => ReturnType<typeof createStartingSave>;
  onUpdateSave: (save: PlayerSaveState) => false | void;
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

type GameScreen = 'title' | 'overworld' | 'help';
const WORLD_MENU = [
  { id: 'menu', label: 'Menu', title: 'Menu (Esc)', Icon: Menu },
  { id: 'bag', label: 'Túi đồ', title: 'Túi đồ', Icon: Backpack },
  { id: 'quests', label: 'Nhiệm vụ', title: 'Nhật ký nhiệm vụ', Icon: BookOpen },
  { id: 'shop', label: 'Cửa hàng', title: 'Cửa hàng', Icon: ShoppingBag },
  { id: 'pets', label: 'Sủng vật', title: 'Quản lý sủng vật', Icon: PawPrint },
] as const;
type WorldMenu = typeof WORLD_MENU[number]['id'];

interface BattleState {
  enemyPetId: number;
  enemyName: string;
  enemyLevel: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyQuality?: number;
  enemySpriteId: number;
  log: string;
  trainerId?: string;
  captureIcon?: number;
  allyStatuses?: BattleStatus[];
  benchStatuses?: BattleStatus[][];
  enemyStatuses?: BattleStatus[];
  enemySkillUses?: Record<number, number>;
  enemyLearnedSkillIds: number[];
}

interface BattleHit {
  damage: number;
  guard?: boolean;
  skillId?: number;
  effectId?: number;
  status?: string;
  missed?: boolean;
  enemyCast?: boolean;
  delayed?: boolean;
  target: 'ally' | 'enemy';
  allyHp?: number;
  enemyHp?: number;
  passive?: boolean;
}

type BattleClip = { type: 'attack'; hit: BattleHit } | { type: 'capture'; caught: boolean } | { type: 'heal' };
type BattlePlayback = {
  clip: BattleClip;
  remaining: BattleClip[];
  step: number;
  startedAt: number;
  ally: PartyPetSlot;
  allyHp: number;
  enemyHp: number;
};

export const GamePlayer: React.FC<GamePlayerProps> = ({
  gameDb,
  mods,
  playerSave,
  onUpdateSave,
  testing = false,
  embeddedTest = false,
  studioEncounter,
  studioRoomId,
  studioSkillId,
  onPracticeReport,
  getStartingSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const battleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const gameBodyRef = useRef<HTMLDivElement>(null);
  const movingBetweenMaps = useRef(false);
  const battleAction = useRef(false);
  const encounterSteps = useRef(0);
  const afterBattlePlayback = useRef<() => void>();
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
  const [selectedPortal, setSelectedPortal] = useState<string>();
  const mapPortals = React.useMemo(() => {
    const mapId = playerSave.mapId;
    const custom = mods.portals.filter((portal) => portal.fromMapId === mapId);
    const overridden = new Set(custom.map((portal) => `${portal.x}:${portal.y}`));
    return [...custom, ...gameDb.originalPortals.filter((portal) => portal.fromMapId === mapId &&
      !overridden.has(`${portal.x}:${portal.y}`))];
  }, [gameDb.originalPortals, mods.portals, playerSave.mapId]);
  const tileSize = currentMap?.tileSize || 16;
  const cameraX = mapCameraOffset(playerSave.x, (currentMap?.width ?? 0) * tileSize, mapViewWidth, tileSize);
  const cameraY = mapCameraOffset(playerSave.y, (currentMap?.height ?? 0) * tileSize, mapViewHeight, tileSize);
  const [mapError, setMapError] = useState(false);
  const [tiles, setTiles] = useState<TileDef[]>([]);
  const [tileImages, setTileImages] = useState<HTMLImageElement[]>([]);
  const [playerSprite, setPlayerSprite] = useState<LoadedSprite | null>(null);
  const [npcSprites, setNpcSprites] = useState<Record<string, EntitySprite | null>>({});
  const [enemySprite, setEnemySprite] = useState<BattleArtwork | null>(null);
  const [myPetSprite, setMyPetSprite] = useState<BattleArtwork | null>(null);
  const [itemSheetImg, setItemSheetImg] = useState<HTMLImageElement | null>(null);
  const [stars, setStars] = useState<HTMLImageElement[]>([]);
  const [battleEffect, setBattleEffect] = useState<BattlePlayback | null>(null);
  const [animTick, setAnimTick] = useState(0);

  const [dialogText, setDialogText] = useState<string | null>(null);
  const [dialogTrainer, setDialogTrainer] = useState<CustomNpc>();
  const [worldMenu, setWorldMenu] = useState<WorldMenu | null>(null);
  const [battleHistory, setBattleHistory] = useState<string[]>([]);
  const [showBattleSwitch, setShowBattleSwitch] = useState(false);
  const [battleInventory, setBattleInventory] = useState<'capture' | 'consumable'>();
  const [battle, setBattle] = useState<BattleState | null>(null);
  const showPracticeReport = testing && studioSkillId !== undefined;
  const [practiceEntries, setPracticeEntries] = useState<PracticeEntry[]>([]);
  const pendingPracticeEntries = useRef<PracticeEntry[]>([]);
  useEffect(() => {
    if (battleEffect || !pendingPracticeEntries.current.length) return;
    const entries = pendingPracticeEntries.current;
    pendingPracticeEntries.current = [];
    setPracticeEntries((previous) => [...previous, ...entries]);
  }, [battle, battleEffect]);
  useEffect(() => { onPracticeReport?.(practiceEntries); }, [onPracticeReport, practiceEntries]);
  const activePet = playerSave.party[0];
  const activePetInfo = mods.pets.find((pet) => pet.id === activePet?.petId);
  const visualPet = battleEffect?.ally ?? activePet;
  const visualPetInfo = mods.pets.find((pet) => pet.id === visualPet?.petId);
  const visualHit = battleEffect?.clip.type === 'attack' ? battleEffect.clip.hit : undefined;
  const enemyPetInfo = mods.pets.find((pet) => pet.id === battle?.enemyPetId);
  const allyAnimation = visualPetInfo?.battleAnimations;
  const enemyAnimation = enemyPetInfo?.battleAnimations;
  const videoId = visualHit?.effectId ?? visualHit?.skillId;
  const videoEffect = videoId === undefined ? undefined : mods.skillArtwork?.[videoId]?.effect;
  const battleStepLength = Math.max(clipStepMs(visualHit, allyAnimation, enemyAnimation), Math.ceil(skillVideoLength(videoEffect) / 10));
  const shownAllyHp = (battleEffect && battleEffect.step >= 4 ? visualHit?.allyHp : undefined)
    ?? battleEffect?.allyHp ?? visualPet?.hp ?? 0;
  const shownEnemyHp = (battleEffect && battleEffect.step >= 4 ? visualHit?.enemyHp : undefined)
    ?? battleEffect?.enemyHp ?? battle?.enemyHp ?? 0;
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

  const playBattleClips = (clips: BattleClip[], ally = activePet) => {
    const [clip, ...remaining] = clips;
    if (!clip || !battle || !ally) return false;
    setBattleEffect({ clip, remaining, step: 0, startedAt: performance.now(), ally, allyHp: ally.hp, enemyHp: battle.enemyHp });
    return true;
  };

  const switchActivePet = (idx: number) => {
    if (battleAction.current || battleEffect || idx <= 0 || idx >= playerSave.party.length || playerSave.party[idx].hp <= 0) return;
    const turn = battle ? prepareUtilityTurn('switch') : undefined;
    if (battle && !turn) return;
    const nextParty = [...(turn?.save ?? playerSave).party];
    const [chosen] = nextParty.splice(idx, 1);
    nextParty.unshift(chosen);
    const nextSave = { ...(turn?.save ?? playerSave), party: nextParty };
    const petName = mods.pets.find((p) => p.id === chosen.petId)?.name || `Pet #${chosen.petId}`;
    showToast(`Đã đổi ${petName} ra trận!`);
    if (turn) {
      setShowBattleSwitch(false);
      const effects = nextParty.map((_, index) => index === 0 ? turn.opponent.allyStatuses ?? []
        : turn.opponent.benchStatuses?.[index - 1] ?? []);
      const [allyStatuses] = effects.splice(idx, 1);
      finishUtilityTurn(nextSave, { ...turn.opponent, allyStatuses, benchStatuses: effects }, [...turn.log, `Đổi sang ${petName}.`]);
    } else {
      onUpdateSave(nextSave);
    }
  };

  const useConsumable = (itemId: number, save = playerSave) => {
    const item = mods.items.find((entry) => entry.id === itemId);
    if (!item || item.category !== 'consumable' || !save.party.length) return;
    if (item.effect === 'repel' || item.effect === 'hatch') {
      const inventory = consumeItem(save, itemId);
      if (!inventory || battle || (item.effect === 'hatch' && !save.eggs)) return;
      return { ...save, inventory, ...(item.effect === 'repel'
        ? { repelSteps: Math.max(save.repelSteps ?? 0, item.power) }
        : { eggWins: eggWinsNeeded(save) }) };
    }
    return applyPetConsumable(save, save.party[0].instanceId, item, gameDb.db[1]);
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
    for (let element = 0; element < 7; element++) void loadSkillArt(element);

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

  useEffect(() => {
    if (!battleEffect) return;
    const id = setTimeout(() => {
      if (battleEffect.step < 9) {
        setBattleEffect({ ...battleEffect, step: battleEffect.step + 1 });
        return;
      }
      const [clip, ...remaining] = battleEffect.remaining;
      if (clip) {
        const hit = battleEffect.clip.type === 'attack' ? battleEffect.clip.hit : undefined;
        setBattleEffect({ ...battleEffect, clip, remaining, step: 0, startedAt: performance.now(),
          allyHp: hit?.allyHp ?? battleEffect.allyHp, enemyHp: hit?.enemyHp ?? battleEffect.enemyHp });
        return;
      }
      setBattleEffect(null);
      const finish = afterBattlePlayback.current;
      afterBattlePlayback.current = undefined;
      finish?.();
    }, battleStepLength);
    return () => clearTimeout(id);
  }, [battleEffect, battleStepLength]);

  const enemySkillIds = battle?.enemyLearnedSkillIds;
  useEffect(() => {
    if (!enemySkillIds || !mods.skillArtwork) return;
    const ids = [
      ...enemySkillIds.map((id) => skillEffectVisualId(id, enemyPetInfo, mods)),
      ...(activePet?.learnedSkillIds ?? (activePetInfo ? speciesStarterSkills(activePetInfo) : []))
        .map((id) => skillEffectVisualId(id, activePetInfo, mods)),
    ];
    for (const id of new Set(ids)) {
      const effect = mods.skillArtwork[id]?.effect;
      if (effect) void loadSkillVideo(effect, mods.customAssets);
    }
  }, [enemySkillIds, activePet?.learnedSkillIds, activePetInfo, enemyPetInfo, mods.skillArtwork, mods.customAssets]);

  useEffect(() => {
    if (videoEffect) void loadSkillVideo(videoEffect, mods.customAssets);
  }, [videoEffect, mods.customAssets]);

  useEffect(() => () => {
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
    const npcs = mods.npcs.filter((npc) => npc.mapId === playerSave.mapId);
    Promise.all(npcs.map(async (npc) => [npc.id,
      await loadEntitySprite(npc.spriteId, imageSource(mods.customAssets, npc.assetId), 32)] as const)).then((sprites) => {
      if (active) setNpcSprites(Object.fromEntries(sprites));
    });
    return () => { active = false; };
  }, [mods.npcs, mods.customAssets, playerSave.mapId]);

  const enemySpriteId = battle?.enemySpriteId;
  const allySpriteId = battle ? visualPetInfo?.spriteId : undefined;
  const enemyImage = imageSource(mods.customAssets, enemyPetInfo?.battleAssetId);
  const allyImage = imageSource(mods.customAssets, visualPetInfo?.battleAssetId);
  const enemyHeight = enemyPetInfo?.battleHeight;
  const allyHeight = visualPetInfo?.battleHeight;
  const enemyFacing = enemyPetInfo?.battleFacing;
  const allyFacing = visualPetInfo?.battleFacing;
  const enemyDetail = enemyPetInfo?.battleDetail;
  const allyDetail = visualPetInfo?.battleDetail;
  const battleDensity = allyDetail === 'high' || enemyDetail === 'high' ? HIGH_DETAIL_DENSITY : 1;
  useEffect(() => {
    if (enemySpriteId === undefined) return;
    let active = true;
    void loadBattleArtwork(enemySpriteId, enemyImage, enemyAnimation, mods.customAssets, enemyHeight, enemyFacing, enemyDetail)
      .then((sprite) => { if (active) setEnemySprite(sprite); });
    return () => { active = false; };
  }, [enemySpriteId, enemyImage, enemyAnimation, enemyHeight, enemyFacing, enemyDetail, mods.customAssets]);
  useEffect(() => {
    if (allySpriteId === undefined) return;
    let active = true;
    void loadBattleArtwork(allySpriteId, allyImage, allyAnimation, mods.customAssets, allyHeight, allyFacing, allyDetail)
      .then((sprite) => { if (active) setMyPetSprite(sprite); });
    return () => { active = false; };
  }, [allySpriteId, allyImage, allyAnimation, allyHeight, allyFacing, allyDetail, mods.customAssets]);

  // The canvas backing size controls the amount of map shown at the current zoom.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    if (gameScreen !== 'overworld') return;
    if (!currentMap || currentMap.id !== playerSave.mapId || tiles.length === 0 || tileImages.length === 0) return;

    const ts = tileSize;
    const camX = cameraX;
    const camY = cameraY;

    renderMapToCanvas(ctx, currentMap, tiles, tileImages, camX, camY, mapViewWidth, mapViewHeight);

    // Draw NPCs on current map
    const mapNpcs = mods.npcs.filter((n) => n.mapId === currentMap.id);
    for (const npc of mapNpcs) {
      const nx = npc.x * ts + ts / 2 - camX;
      const ny = npc.y * ts + ts - camY;
      const npcSprite = npcSprites[npc.id];
      if (npcSprite) {
        drawEntitySprite(ctx, npcSprite, animTick % 2, nx, ny);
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
    tileSize,
    cameraX,
    cameraY,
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
    ctx.setTransform(battleDensity, 0, 0, battleDensity, 0, 0);
    const hasSequence = Boolean(videoEffect || Object.keys(myPetSprite?.poses ?? {}).length || Object.keys(enemySprite?.poses ?? {}).length);
    let animation = 0;
    const draw = (now: number) => {
      const elapsed = battleEffect ? Math.max(0, now - battleEffect.startedAt) : 0;
      const poseTime = (pose: 'idle' | 'attack' | 'hit') => pose === 'idle' ? now
        : pose === 'hit' ? Math.max(0, elapsed - battleStepLength * HIT_START_STEP) : elapsed;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, BATTLE_WIDTH, BATTLE_HEIGHT);

      for (const { x, y } of [PLAYER_ANCHOR, ENEMY_ANCHOR]) {
        ctx.beginPath();
        ctx.ellipse(x, y + 3, 43, 10, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(7,14,29,0.58)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(187,220,244,0.27)';
        ctx.stroke();
      }

      const step = battleEffect?.step ?? 0;
      const shake = visualHit?.damage && step >= 3 && step <= 7 ? (step % 2 === 0 ? -4 : 4) : 0;
      const lunge = visualHit && !visualHit.passive && !visualHit.guard && visualHit.skillId === undefined && step <= 5
        ? Math.round(Math.sin(Math.PI * step / 5) * 22) : 0;
      if (enemySprite) {
        const hideForCapture = battleEffect?.clip.type === 'capture' && battleEffect.clip.caught && step >= 6;
        if (!hideForCapture) {
          const offset = visualHit?.enemyCast ? -lunge : visualHit?.target === 'enemy' ? shake : 0;
          const pose = poseDuringHit(visualHit, 'enemy', step);
          drawBattleArtwork(ctx, enemySprite, pose, poseTime(pose), now, animTick % 4, ENEMY_ANCHOR.x + offset, ENEMY_ANCHOR.y);
        }
      }
      if (myPetSprite) {
        const offset = visualHit?.enemyCast || visualHit?.passive ? visualHit?.target === 'ally' ? shake : 0 : lunge;
        const pose = poseDuringHit(visualHit, 'ally', step);
        drawBattleArtwork(ctx, myPetSprite, pose, poseTime(pose), now, animTick % 4, PLAYER_ANCHOR.x + offset, PLAYER_ANCHOR.y, true);
      }

      // Draw Battle Effects (attack fire, capture ball throw, heal stars)
      if (battleEffect) {
        const s = battleEffect.step;
        if (battleEffect.clip.type === 'attack') {
          const hit = battleEffect.clip.hit;
          const video = videoEffect && loadedSkillVideo(videoEffect, mods.customAssets);
          if (videoEffect && video) {
            drawSkillVideo(ctx, videoEffect, video, elapsed, hit.enemyCast ? ENEMY_ANCHOR : PLAYER_ANCHOR,
              hit.enemyCast ? PLAYER_ANCHOR : ENEMY_ANCHOR);
          }
          drawBattleHit(ctx, hit, s, !video);
        } else if (battleEffect.clip.type === 'capture') {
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
        } else if (battleEffect.clip.type === 'heal') {
          const starImg = stars[s % stars.length];
          if (starImg) {
            ctx.drawImage(starImg, PLAYER_ANCHOR.x - 15, PLAYER_ANCHOR.y - 18 - s * 3, 24, 24);
            ctx.drawImage(starImg, PLAYER_ANCHOR.x + 7, PLAYER_ANCHOR.y - 11 - s * 3, 20, 20);
          }
        }
      }
      if (hasSequence) animation = requestAnimationFrame(draw);
    };
    draw(performance.now());
    return () => cancelAnimationFrame(animation);
  }, [battle, enemySprite, myPetSprite, animTick, battleEffect, visualHit, battleStepLength, stars, itemSheetImg, videoEffect, mods.customAssets, battleDensity]);

  const beginBattle = useCallback((pet: CustomPet, lv: number, trainer?: CustomNpc, quality?: number) => {
    if (battle || battleAction.current || movingBetweenMaps.current || !playerSave.party.some((slot) => slot.hp > 0)) return;
    if ((playerSave.party[0]?.hp ?? 0) <= 0) {
      const next = [...playerSave.party];
      const index = next.findIndex((slot) => slot.hp > 0);
      next.unshift(...next.splice(index, 1));
      onUpdateSave({ ...playerSave, party: next });
    }
    const row = quality !== undefined && !pet.isCustom ? gameDb.db[0][pet.id] : undefined;
    const baseHp = row ? row[5] + row[6] * lv + row[7] + pet.hp - row[4] * 10 : encounterMaxHp(pet.hp, lv);
    const maxHp = Math.max(1, Math.trunc(baseHp * (encounterQualityFactors[(quality ?? 3) - 1] ?? 100) / 100));
    setBattleHistory([]);
    pendingPracticeEntries.current = [];
    setPracticeEntries([]);
    setBattle({
      enemyPetId: pet.id,
      enemyName: pet.name,
      enemyLevel: lv,
      enemyHp: maxHp,
      enemyMaxHp: maxHp,
      enemyQuality: quality,
      enemySpriteId: pet.spriteId,
      enemyLearnedSkillIds: encounterSkills(gameDb, pet, lv),
      trainerId: trainer?.id,
      log: trainer ? `${trainer.name} cử ${pet.name} (Lv.${lv}) ra trận.` : `${pet.name} hoang dã (Lv.${lv}) xuất hiện!`,
    });
  }, [battle, gameDb, playerSave, onUpdateSave]);

  const encounterRoom = mapEncounterRoom(gameDb, playerSave.mapId, studioRoomId);
  const encounterConfig = encounterRoom && roomEncounters(encounterRoom, mods);
  useEffect(() => {
    encounterSteps.current = encounterRoom ? encounterDistance(encounterRoom) : 0;
  }, [encounterRoom]);

  const startEncounter = useCallback((entry: Omit<EncounterRoll, 'quality'> & { quality?: number }) => {
    const opponent = mods.pets.find((pet) => pet.id === entry.petId);
    if (opponent) beginBattle(opponent, entry.level, undefined, entry.quality);
  }, [beginBattle, mods.pets]);

  const startWildBattle = useCallback((x: number, y: number, manual = false) => {
    const terrain = currentMap?.layers[0]?.grid?.[y]?.[x];
    const encounter = encounterConfig && isEncounterTerrain(terrain) && rollEncounter(encounterConfig, mods, terrain);
    if (encounter) startEncounter(encounter);
    else if (manual) showToast('Ô này chưa có nhóm sủng vật hoang dã.');
  }, [currentMap, encounterConfig, mods, showToast, startEncounter]);

  const openedStudioBattle = useRef(false);
  useEffect(() => {
    if (!studioEncounter || openedStudioBattle.current) return;
    openedStudioBattle.current = true;
    startEncounter(studioEncounter);
  }, [studioEncounter, startEncounter]);

  const confirmTitleOption = useCallback(
    (idx: number) => {
      if (idx === 0) {
        setGameScreen('overworld');
      } else if (idx === 1) {
        const initial = getStartingSave?.() ?? { save: createPlayerSave() };
        if ('error' in initial) {
          showToast('Sửa cấu hình Khi chơi mới trong tab Mod. ' + initial.error);
          return;
        }
        if (!testing && !window.confirm('Chơi mới sẽ thay thế tiến trình đang lưu. Bạn muốn tiếp tục?')) return;
        onUpdateSave(initial.save);
        setGameScreen('overworld');
      } else {
        setGameScreen('help');
      }
    },
    [getStartingSave, onUpdateSave, showToast, testing]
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
      setSelectedPortal(undefined);
      if (countForQuest) showToast(`Đã đến ${gameDb.chs[384 + mapId] ?? `Map #${mapId}`}.`);
      return true;
    } catch {
      showToast('Không thể chuyển bản đồ.');
      return false;
    } finally {
      movingBetweenMaps.current = false;
    }
  }, [gameDb.chs, gameDb.mapIndex, mods.editedMaps, mods.npcs, onUpdateSave, showToast]);

  const usePortal = useCallback((portal: CustomPortal) => {
    if (battle || dialogText || worldMenu || gameScreen !== 'overworld' || !currentMap ||
        currentMap.id !== playerSave.mapId || portal.fromMapId !== playerSave.mapId || movingBetweenMaps.current) return;
    if (!gameDb.mapIndex.some((map) => map.id === portal.toMapId)) {
      showToast('Bản đồ đích của cổng này không tồn tại.');
      return;
    }
    if (!canEnterTile(currentMap, portal.x, portal.y, hasWaterAccess(playerSave)) ||
        mods.npcs.some((npc) => npc.mapId === currentMap.id && npc.x === portal.x && npc.y === portal.y)) {
      showToast('Hiện chưa thể đi vào ô chuyển map này.');
      return;
    }
    if (Math.abs(playerSave.x - portal.x) + Math.abs(playerSave.y - portal.y) > 1) {
      setSelectedPortal(portal.id);
      showToast(`Đi đến ô (${portal.x}, ${portal.y}) để qua cổng.`);
      return;
    }
    void changeMap(portal.toMapId, portal.toX, portal.toY, playerSave, true);
  }, [battle, dialogText, worldMenu, gameScreen, currentMap, playerSave, gameDb.mapIndex, mods.npcs, changeMap, showToast]);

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

      const portal = mapPortals.find((p) => p.x === nx && p.y === ny);
      if (portal) {
        if (!gameDb.mapIndex.some((map) => map.id === portal.toMapId)) showToast('Bản đồ đích của cổng này không tồn tại.');
        else void changeMap(portal.toMapId, portal.toX, portal.toY, moving, true);
        return;
      }

      onUpdateSave({ ...moving, x: nx, y: ny });
      if (encounterRoom && encounterConfig?.enabled && !playerSave.repelSteps) {
        // Web moves one tile at a time. The JAR typically advances four pixels per update.
        encounterSteps.current -= Math.max(1, Math.floor(currentMap.tileSize / 4));
        if (encounterSteps.current <= 0) {
          encounterSteps.current = encounterDistance(encounterRoom);
          startWildBattle(nx, ny);
        }
      }
    },
    [
      gameScreen,
      currentMap,
      battle,
      dialogText,
      worldMenu,
      playerSave,
      mapPortals,
      gameDb.mapIndex,
      mods.npcs,
      changeMap,
      onUpdateSave,
      showToast,
      startWildBattle,
      encounterRoom,
      encounterConfig,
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
      const ready = playerSave.questProgress?.[npc.id] === 'ready';
      const issue = ready ? npcQuestDeliveryIssue(playerSave, npc, mods.pets) : undefined;
      const defeated = playerSave.defeatedTrainers?.includes(npc.id);
      const needDuel = Boolean(npc.challenge && !defeated);
      const next = advanceNpcQuest(playerSave, npc, mods.pets);
      if (next && onUpdateSave(next) === false) return;
      const status = next?.questProgress?.[npc.id];
      const waterReward = npc.id === SURVEY_NPC_ID;
      const requirement = mods.pets.find((pet) => pet.id === npc.quest?.requiredPetId);
      const reward = mods.pets.find((pet) => pet.id === npc.quest?.petReward?.petId);
      const extra = npc.quest && status === 'active'
        ? `\nNhiệm vụ: ${npc.quest.title}. Đến Map #${npc.quest.targetMapId} rồi quay lại.${requirement ? ' Mang theo ' + requirement.name + ' để giao.' : ''}${waterReward ? ' Phần thưởng mở khóa đi dưới nước.' : ''}`
        : npc.quest && status === 'complete'
          ? `\nHoàn thành ${npc.quest.title}. +${npc.quest.gold} vàng, +1 huy chương.${reward ? ' Nhận ' + reward.name + '.' : ''}${waterReward ? ' Đã mở khóa đi dưới nước.' : ''}`
          : issue ? '\n' + issue : ready && needDuel ? '\nThắng trận với NPC rồi nói chuyện lại để nhận thưởng.' : '';
      setDialogTrainer(needDuel && (!npc.quest || ready && !issue) ? npc : undefined);
      setDialogText(`${npc.name}: ${lines?.join('\n') || npc.dialog}${extra}${defeated ? '\nĐã thắng trận với NPC.' : ''}`);
      return;
    }
    const ahead = mapPortals.find((portal) => portal.x === playerSave.x + dx && portal.y === playerSave.y + dy);
    const here = mapPortals.find((portal) => portal.x === playerSave.x && portal.y === playerSave.y);
    const portal = ahead ?? here;
    if (portal) usePortal(portal);
    else showToast('Không có NPC hoặc cổng ở phía trước.');
  }, [
    gameScreen,
    titleMenuIdx,
    confirmTitleOption,
    dialogText,
    currentMap,
    battle,
    mods.npcs,
    mods.pets,
    playerSave,
    gameDb.npcDialog,
    mods.editedDialogs,
    onUpdateSave,
    worldMenu,
    mapPortals,
    usePortal,
  ]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest('dialog') || (embeddedTest && !target?.closest('.studio-inline-game'))) return;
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
  }, [movePlayer, handleActionA, gameScreen, battle, dialogText, embeddedTest]);

  const finishBattle = (message: string, waitForPlayback = false) => {
    battleAction.current = true;
    const finish = () => {
      setBattle(null);
      setBattleEffect(null);
      setBattleInventory(undefined);
      setShowBattleSwitch(false);
      battleAction.current = false;
      showToast(message);
    };
    if (waitForPlayback) afterBattlePlayback.current = finish;
    else finish();
  };

  const commitTurn = (save: PlayerSaveState, opponent: BattleState, log: string, waitForPlayback = false) => {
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
      const effects = save.party.slice(1).map((_, index) => opponent.benchStatuses?.[index] ?? []);
      const [allyStatuses] = effects.splice(next - 1, 1);
      setBattle({ ...opponent, allyStatuses, benchStatuses: [[], ...effects], log: log + ' Sủng vật gục. Đã đưa đồng đội vào trận.' });
      return;
    }
    onUpdateSave({ ...save, gold: Math.floor(save.gold * 0.9),
      party: save.party.map((slot) => ({ ...slot, hp: Math.max(1, Math.ceil(slot.maxHp / 4)) })) });
    finishBattle('Thua trận. Mất 10% vàng, đội hình được sơ cứu.', waitForPlayback);
  };

  const makeCombatant = (slot: Parameters<typeof getPetCombatant>[2], statuses?: BattleStatus[]) =>
    getPetCombatant(gameDb, mods, slot, statuses);
  const practiceStatus = (status: BattleStatus) => ({
    id: status.id, name: statusName(gameDb.db, gameDb.chs, status), turns: status.turns, kind: status.kind,
  });

  const advanceBattleActor = (actor: Combatant, side: PracticeEntry['side']) => {
    const lines = advanceCombatant(actor, gameDb.db, gameDb.chs);
    if (showPracticeReport) {
      for (const name of lines) pendingPracticeEntries.current.push({ type: 'tick', side, name });
    }
    return lines;
  };

  const enemyCombatant = (opponent: BattleState) => makeCombatant({
    petId: opponent.enemyPetId, level: opponent.enemyLevel,
    hp: opponent.enemyHp, maxHp: opponent.enemyMaxHp, exp: 0, quality: opponent.enemyQuality,
  }, opponent.enemyStatuses);

  const resolveMove = (actor: Combatant, target: Combatant, skill: (BattleSkill & { name: string }) | undefined,
    log: string[], enemyCast: boolean, report?: { predicted?: number; remaining?: number }): BattleHit => {
    const perform = (bonus: boolean) => {
      const predicted = showPracticeReport
        ? (bonus ? undefined : report?.predicted) ?? previewSkillDamage(actor, target, skill)
        : 0;
      const result = resolveBattleSkill(actor, target, gameDb.db, skill, Math.random, !bonus);
      const name = (enemyCast ? 'Địch dùng ' : '') + (skill?.name ?? 'Đánh thường') + (bonus ? ' lần nữa' : '');
      const status = result.applied && statusName(gameDb.db, gameDb.chs, result.applied);
      const parts = [
        result.missed ? 'đánh hụt' : result.damage ? '−' + result.damage + ' HP' + (result.critical ? ' (chí mạng)' : '') : '',
        result.healed ? 'hồi ' + result.healed + ' HP' : '',
        result.reflected ? 'dội lại ' + result.reflected + ' HP' : '',
        status && result.applied ? status + ' (' + result.applied.turns + ' lượt)' : '',
      ].filter(Boolean);
      log.push(name + (parts.length ? ' · ' + parts.join(', ') : '') + '.');
      if (showPracticeReport) {
        const applied = result.applied;
        const side = enemyCast ? 'enemy' : 'ally';
        const targetSide = enemyCast ? 'ally' : 'enemy';
        pendingPracticeEntries.current.push({
          type: 'move', side,
          name: (skill?.name ?? 'Đánh thường') + (bonus ? ' · Đòn thêm' : ''),
          predicted, damage: result.damage, critical: result.critical, missed: result.missed,
          healed: result.healed, reflected: result.reflected, remaining: bonus ? undefined : report?.remaining,
          applied: applied && { ...practiceStatus(applied), side: actor.statuses.includes(applied) ? side : targetSide },
        });
      }
      return { result, status };
    };
    const first = perform(false);
    const repeated = first.result.repeat ? perform(true) : undefined;
    const support = skill?.row[3] === 0 && skill.row[9] === 1;
    const caster = enemyCast ? mods.pets.find((pet) => pet.id === battle?.enemyPetId) : activePetInfo;
    return {
      target: support === enemyCast ? 'enemy' : 'ally',
      skillId: skill?.id, effectId: skill && skillEffectVisualId(skill.id, caster, mods), enemyCast,
      guard: support,
      damage: first.result.damage + (repeated?.result.damage ?? 0),
      missed: first.result.missed && (!repeated || repeated.result.missed),
      allyHp: enemyCast ? target.hp : actor.hp,
      enemyHp: enemyCast ? actor.hp : target.hp,
      delayed: Boolean(findStatus(actor, 'debuff', 10)),
      status: repeated?.status || first.status || undefined,
    };
  };

  const enemyMove = (enemy: Combatant, ally: Combatant, opponent: BattleState, log: string[]) => {
    const previousHp = enemy.hp;
    log.push(...advanceBattleActor(enemy, 'enemy').map((line) => 'Địch · ' + line + '.'));
    if (!enemy.hp) {
      const hit: BattleHit = { target: 'enemy', passive: true, damage: previousHp, enemyHp: 0, allyHp: ally.hp };
      return { used: opponent.enemySkillUses, hit };
    }
    const pet = mods.pets.find((entry) => entry.id === opponent.enemyPetId);
    const ordered = learnedPetSkills(gameDb, pet, { level: enemy.level, learnedSkillIds: opponent.enemyLearnedSkillIds,
      skillUses: opponent.enemySkillUses });
    const available = ordered.filter(({ remaining }) => remaining > 0);
    const odds = [50, 20, 15, 10, 5, 5, 5, 5, 5, 5];
    const roll = Math.random() * 100;
    const skill = ordered.find(({ remaining }, index) => remaining > 0 && roll < odds[index]) ?? available[0];
    const cost = findStatus(enemy, 'buff', 8) ? 2 : 1;
    const used = skill && { ...opponent.enemySkillUses, [skill.id]: (opponent.enemySkillUses?.[skill.id] ?? 0) + cost };
    const remaining = skill && Math.max(0, skill.remaining - cost);
    return { used: used ?? opponent.enemySkillUses, hit: resolveMove(enemy, ally, skill, log, true, { remaining }) };
  };

  const updateCombatants = (opponent: BattleState, ally: Combatant, enemy: Combatant, used?: Record<number, number>) => ({
    ...opponent, enemyHp: enemy.hp, allyStatuses: ally.statuses, enemyStatuses: enemy.statuses, enemySkillUses: used,
  });

  const finishResolvedTurn = (save: PlayerSaveState, opponent: BattleState, log: string[], waitForPlayback: boolean) => {
    const { enemyHp } = opponent;
    const battle = opponent;
    if (enemyHp === 0 && save.party.some((slot) => slot.hp > 0)) {
      const gold = battle.enemyLevel * 25;
      const exp = battle.enemyLevel * 35;
      const slot = save.party[0];
      let level = Math.min(slot.level, LEVEL_LIMIT);
      let remainingExp = slot.exp + exp;
      while (level < LEVEL_LIMIT && remainingExp >= experienceToNextLevel(level)) {
        remainingExp -= experienceToNextLevel(level);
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
      setBattle({ ...battle, enemyHp, log: battle.trainerId ? 'Đã thắng trận với NPC.' : 'Đã hạ sủng vật hoang dã.' });
      finishBattle('Thắng trận! +' + gold + ' vàng, +' + exp + ' EXP.', waitForPlayback);
      return;
    }
    commitTurn(save, opponent, log.join(' '), waitForPlayback);
  };

  const practiceSkillRow = testing && studioSkillId !== undefined && activePet?.learnedSkillIds?.includes(studioSkillId)
    ? gameDb.db[1][studioSkillId] : undefined;
  const battleSkills = !battle || !activePet ? [] : practiceSkillRow && studioSkillId !== undefined ? [{
    id: studioSkillId, row: practiceSkillRow, name: gameDb.chs[practiceSkillRow[1]] ?? 'Kỹ năng',
    remaining: Math.max(0, practiceSkillRow[5] - (activePet.skillUses?.[studioSkillId] ?? 0)),
  }] : learnedPetSkills(gameDb, activePetInfo, activePet);

  const handleUseSkill = (skillId?: number) => {
    if (!battle || battleEffect || battleAction.current || !activePet?.hp) return;
    const ally = makeCombatant(activePet, battle.allyStatuses);
    const enemy = enemyCombatant(battle);
    const usable = battleSkills.filter(({ remaining }) => remaining > 0);
    const chosen = skillId === undefined ? undefined : usable.find((entry) => entry.id === skillId);
    if (skillId !== undefined && !chosen) return;
    const predicted = showPracticeReport ? previewSkillDamage(ally, enemy, chosen) : undefined;
    const allyFirst = ally.gear?.[1] === 8 || ally.agility >= enemy.agility;
    const log: string[] = [];
    const clips: BattleClip[] = [];
    let response: ReturnType<typeof enemyMove> | undefined;
    const playEnemyTurn = () => {
      response = enemyMove(enemy, ally, battle, log);
      clips.push({ type: 'attack', hit: response.hit });
    };
    if (!allyFirst) playEnemyTurn();
    let skillUses = activePet.skillUses;
    if (ally.hp && enemy.hp) {
      const confused = Boolean(findStatus(ally, 'debuff', 9));
      const skill = confused ? usable[Math.floor(Math.random() * usable.length)] : chosen;
      const previousHp = ally.hp;
      log.push(...advanceBattleActor(ally, 'ally').map((line) => line + '.'));
      if (ally.hp) {
        if (confused) log.push('Hỗn Loạn · Tự chọn chiêu.');
        if (skill) {
          const cost = findStatus(ally, 'buff', 8) ? 2 : 1;
          skillUses = { ...skillUses, [skill.id]: Math.min(skill.row[5], (skillUses?.[skill.id] ?? 0) + cost) };
        }
        const remaining = skill && Math.max(0, skill.row[5] - (skillUses?.[skill.id] ?? 0));
        clips.push({ type: 'attack', hit: resolveMove(ally, enemy, skill, log, false,
          { predicted: skill === chosen ? predicted : undefined, remaining }) });
      } else {
        clips.push({ type: 'attack', hit: { target: 'ally', passive: true, damage: previousHp, allyHp: 0, enemyHp: enemy.hp } });
      }
    }
    if (allyFirst && ally.hp && enemy.hp) playEnemyTurn();
    const playing = playBattleClips(clips);
    const save = { ...playerSave, party: [{ ...activePet, hp: ally.hp, skillUses }, ...playerSave.party.slice(1)] };
    finishResolvedTurn(save, updateCombatants(battle, ally, enemy, response?.used ?? battle.enemySkillUses), log, playing);
  };

  const prepareUtilityTurn = (action?: 'item' | 'switch' | 'flee') => {
    if (!battle || !activePet?.hp) return;
    const ally = makeCombatant(activePet, battle.allyStatuses);
    if (action && blocksBattleAction(ally, action, true)) {
      setBattle({ ...battle, log: 'Đang bị Quấn Quanh hoặc Hỗn Loạn.' });
      return;
    }
    const log = advanceBattleActor(ally, 'ally').map((line) => line + '.');
    const save = { ...playerSave, party: [{ ...activePet, hp: ally.hp }, ...playerSave.party.slice(1)] };
    const opponent = { ...battle, allyStatuses: ally.statuses };
    if (!ally.hp) {
      setBattleInventory(undefined);
      setShowBattleSwitch(false);
      const playing = playBattleClips([{ type: 'attack', hit: { target: 'ally', passive: true, damage: activePet.hp, allyHp: 0 } }]);
      commitTurn(save, opponent, log.join(' '), playing);
      return;
    }
    return { save, opponent, log };
  };

  const finishUtilityTurn = (save: PlayerSaveState, opponent: BattleState, log: string[], effect?: BattleClip) => {
    const ally = makeCombatant(save.party[0], opponent.allyStatuses);
    const enemy = enemyCombatant(opponent);
    const response = enemyMove(enemy, ally, opponent, log);
    const clips: BattleClip[] = effect ? [effect] : [];
    clips.push({ type: 'attack', hit: response.hit });
    const playing = playBattleClips(clips, save.party[0]);
    finishResolvedTurn({ ...save, party: [{ ...save.party[0], hp: ally.hp }, ...save.party.slice(1)] },
      updateCombatants(opponent, ally, enemy, response.used), log, playing);
  };

  const handleUseItemInBattle = (itemId: number) => {
    const item = mods.items.find((entry) => entry.id === itemId);
    if (!item || !battle || battleEffect || battleAction.current) return;
    const inventory = consumeItem(playerSave, itemId);
    if (!inventory) return;
    if (item.category === 'capture') {
      if (battle.trainerId) return;
      const turn = prepareUtilityTurn();
      if (!turn) return;
      const pending = receivePet({ ...turn.save, inventory }, {
        petId: battle.enemyPetId, level: battle.enemyLevel,
        hp: Math.max(1, battle.enemyHp), maxHp: battle.enemyMaxHp, exp: 0,
        quality: battle.enemyQuality,
        learnedSkillIds: battle.enemyLearnedSkillIds, skillUses: battle.enemySkillUses,
      });
      if (!pending) {
        setBattle({ ...battle, log: 'Đội hình và ngân hàng đều đầy.' });
        return;
      }
      setBattleInventory(undefined);
      const caught = Math.random() < captureChance(item, battle.enemyHp, battle.enemyMaxHp, battle.enemyLevel);
      const effect: BattleClip = { type: 'capture', caught };
      const nextBattle = { ...turn.opponent, captureIcon: item.iconIdx };
      if (caught) {
        const playing = playBattleClips([effect], turn.save.party[0]);
        onUpdateSave(pending);
        setBattle({ ...nextBattle, log: 'Đã thu phục ' + battle.enemyName + '!' });
        finishBattle('Thu phục thành công ' + battle.enemyName + '!', playing);
        return;
      }
      finishUtilityTurn({ ...turn.save, inventory }, nextBattle, [...turn.log, battle.enemyName + ' thoát khỏi cầu.'], effect);
      return;
    }
    const turn = prepareUtilityTurn('item');
    if (!turn) return;
    const next = useConsumable(itemId, turn.save);
    if (!next) {
      setBattle({ ...battle, log: 'Không thể dùng vật phẩm lúc này.' });
      return;
    }
    setBattleInventory(undefined);
    finishUtilityTurn(next, turn.opponent, [...turn.log, 'Đã dùng ' + item.name + '.'], { type: 'heal' });
  };

  const fleeBattle = () => {
    if (!battle || battle.trainerId || battleEffect || battleAction.current) return;
    const turn = prepareUtilityTurn('flee');
    if (!turn) return;
    const active = playerSave.party[0];
    const own = mods.pets.find((pet) => pet.id === active?.petId);
    const enemy = mods.pets.find((pet) => pet.id === battle.enemyPetId);
    const chance = Math.min(0.9, Math.max(0.2, 0.65 + ((own?.spd ?? 0) - (enemy?.spd ?? 0)) / 100));
    if (Math.random() < chance) {
      onUpdateSave(turn.save);
      return finishBattle('Đã chạy thoát.');
    }
    finishUtilityTurn(turn.save, turn.opponent, [...turn.log, 'Chạy trốn thất bại.']);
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
        const parsed = initializePetSkillbooks(parsePlayerSave(String(reader.result)), gameDb, mods);
        const missing = missingOwnedSpecies(parsed, mods);
        if (missing.length) {
          showToast(`Hãy nạp gói mod chứa loài ${missing.map((id) => `#${id}`).join(', ')} trước.`);
          return;
        }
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

  const allyPreview = battle && activePet && makeCombatant(activePet, battle.allyStatuses);
  const enemyPreview = battle && enemyCombatant(battle);
  const battleMoves: BattleMove[] = allyPreview && enemyPreview ? [
    { name: 'Đánh thường', damage: previewSkillDamage(allyPreview, enemyPreview), detail: 'Sát thương cơ bản trước né và chí mạng.' },
    ...battleSkills.map(({ row, id, name, remaining }) => {
      return {
        id, name, spriteId: row[10] ?? id, guard: row[3] === 0,
        iconUrl: imageSource(mods.customAssets, mods.skillArtwork?.[id]?.iconAssetId),
        damage: previewSkillDamage(allyPreview, enemyPreview, { id, row }),
        detail: describeSkill(gameDb, { id, row }, allyPreview, enemyPreview), remaining,
      };
    }),
  ] : [];
  const itemBlocked = Boolean(allyPreview && blocksBattleAction(allyPreview, 'item', true));
  const switchBlocked = Boolean(allyPreview && blocksBattleAction(allyPreview, 'switch', true));
  const fleeBlocked = Boolean(allyPreview && blocksBattleAction(allyPreview, 'flee', true));
  const statusTags = (statuses?: BattleStatus[]) => statuses?.length ? <div className="battle-statuses">
    {statuses.map((status) => <span key={status.kind + status.id} data-kind={status.kind}
      title={statusName(gameDb.db, gameDb.chs, status) + ' · Còn ' + status.turns + ' lần xử lý đầu lượt'}>
      {statusName(gameDb.db, gameDb.chs, status)} <b>{status.turns}</b>
    </span>)}
  </div> : null;
  const areaName = encounterRoom?.name ?? 'Map #' + playerSave.mapId;
  const portalName = (portal: CustomPortal) => gameDb.chs[384 + portal.toMapId] || `Map #${portal.toMapId}`;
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
    <div className={embeddedTest ? 'play-shell studio-inline-game' : 'play-shell'} style={sceneStyle} tabIndex={embeddedTest ? 0 : undefined}>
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
              if (onUpdateSave(playerSave) !== false) showToast('Đã lưu tiến trình vào trình duyệt.');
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
              {visualPet && <div className="fighter fighter-ally">
                <div className="fighter-name"><strong>{visualPetInfo?.name ?? 'Sủng vật'}</strong><span>Cấp {visualPet.level}</span></div>
                <span className="fighter-context">Đang xuất trận</span>
                <HealthBar label={'HP ' + (visualPetInfo?.name ?? 'sủng vật')} hp={shownAllyHp} max={visualPet.maxHp} />
                {statusTags(battle.allyStatuses)}
              </div>}
              <div className="fighter fighter-enemy">
                <div className="fighter-name"><strong>{battle.enemyName}</strong><span>Cấp {battle.enemyLevel}</span></div>
                <span className="fighter-context">{battle.trainerId ? 'Đấu tập với NPC' : 'Sủng vật hoang dã'}
                  {battle.enemyQuality !== undefined && ' · Phẩm chất ' + battle.enemyQuality}</span>
                <HealthBar label={'HP ' + battle.enemyName} hp={shownEnemyHp} max={battle.enemyMaxHp} enemy />
                {statusTags(battle.enemyStatuses)}
              </div>
            </div>
            <canvas ref={battleCanvasRef} width={BATTLE_WIDTH * battleDensity} height={BATTLE_HEIGHT * battleDensity} className="battle-canvas pixel-canvas"
              data-attacker={visualHit && !visualHit.passive ? (visualHit.enemyCast ? 'enemy' : 'ally') : undefined}
              aria-label="Hai sủng vật và hiệu ứng trận đấu" />
          </section>

          <aside className="battle-sidebar" aria-label="Điều khiển trận đấu">
            <div className="battle-log">
              <p role="status">{battle.log}</p>
              {battleHistory.length > 1 && <details><summary>Nhật ký trận đấu</summary>
                <ol>{battleHistory.map((line, index) => <li key={index}>{line}</li>)}</ol>
              </details>}
            </div>
            {(battleInventory || showBattleSwitch) && <div className="section-heading">
              <h2>{battleInventory === 'capture' ? 'Chọn cầu bắt' : battleInventory === 'consumable' ? 'Chọn vật phẩm' : 'Chọn sủng vật'}</h2>
                <button className="btn btn-quiet" onClick={() => {
                  setBattleInventory(undefined);
                  setShowBattleSwitch(false);
                }}><ChevronLeft size={18} /> Quay lại</button>
            </div>}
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
                  return <button key={pet.instanceId} className="play-list-button" disabled={!index || pet.hp <= 0 || Boolean(battleEffect)}
                    onClick={() => switchActivePet(index)}>
                    {info && <SpritePreview spriteId={info.portraitSpriteId ?? info.spriteId}
                      imageUrl={petPortraitSource(mods.customAssets, info)} size={34} fitArtwork />}
                    <span><strong>{info?.name ?? 'Sủng vật'} · Cấp {pet.level}</strong>
                    <small>{index === 0 ? 'Đang xuất trận' : pet.hp + ' / ' + pet.maxHp + ' HP'}</small></span>
                  </button>;
                })}
              </div>
            ) : (
              <div className="battle-controls">
                <BattleMoveBar key={activePet?.instanceId} moves={battleMoves}
                  busy={Boolean(battleEffect || !activePet?.hp || !battle.enemyHp)} onAttack={handleUseSkill} />
                <div className="action-grid">
                  <button className="btn btn-secondary" aria-label="Bắt sủng vật" title="Bắt sủng vật" disabled={Boolean(battleEffect || battle.trainerId)} onClick={() => setBattleInventory('capture')}><CircleDot size={19} /> Bắt</button>
                  <button className="btn btn-secondary" aria-label="Dùng thuốc" title={itemBlocked ? 'Bị Quấn Quanh' : 'Dùng thuốc'} disabled={Boolean(battleEffect || itemBlocked)} onClick={() => setBattleInventory('consumable')}><FlaskConical size={19} /> Thuốc</button>
                  <button className="btn btn-secondary" aria-label="Đổi sủng vật" title={switchBlocked ? 'Bị khống chế' : 'Đổi sủng vật'} disabled={Boolean(battleEffect || switchBlocked)} onClick={() => setShowBattleSwitch(true)}><Repeat2 size={19} /> Đổi</button>
                  <button className="btn btn-quiet" aria-label="Chạy trốn" title={fleeBlocked ? 'Bị Quấn Quanh' : 'Chạy trốn'} disabled={Boolean(battleEffect || battle.trainerId || fleeBlocked)} onClick={fleeBattle}><Footprints size={19} /> Thoát</button>
                </div>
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
                    {currentMap?.id === playerSave.mapId && mapPortals.map((portal) => {
                      const x = (portal.x + 0.5) * tileSize - cameraX;
                      const y = (portal.y + 0.5) * tileSize - cameraY;
                      if (x < 0 || y < 0 || x >= mapViewWidth || y >= mapViewHeight) return null;
                      return <button key={portal.id} type="button" className="world-door"
                        style={{ left: `${100 * x / mapViewWidth}%`, top: `${100 * y / mapViewHeight}%` }}
                        aria-label={`Qua cổng đến ${portalName(portal)}`} title={portalName(portal)}
                        data-selected={selectedPortal === portal.id}
                        disabled={mapSelectionBlocked} onClick={() => usePortal(portal)}>
                        <span aria-hidden="true" />
                      </button>;
                    })}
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
                      }}>{dialogTrainer.quest ? 'Đấu với NPC' : 'Đấu tập'}</button>}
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

      {worldMenu === 'bag' && <GameSheet status={statusToast} title="Túi đồ" onClose={() => setWorldMenu(null)}>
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
            {status !== 'complete' && quest.requiredPetId !== undefined && <small>
              Pet cần giao · {mods.pets.find((pet) => pet.id === quest.requiredPetId)?.name ?? 'Pet #' + quest.requiredPetId}
            </small>}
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

      {worldMenu === 'pets' && <GameSheet status={statusToast} title="Quản lý sủng vật" onClose={() => setWorldMenu(null)}>
        <PetRoster gameDb={gameDb} mods={mods} playerSave={playerSave}
          onUpdateSave={onUpdateSave} onToast={showToast} />
      </GameSheet>}

      {worldMenu === 'menu' && <GameSheet status={statusToast} title="Menu Game" onClose={() => setWorldMenu(null)}>
        <div className="game-menu-actions">
          {!testing && <button className="btn btn-secondary" onClick={() => {
            const saved = onUpdateSave(playerSave);
            setWorldMenu(null);
            if (saved !== false) showToast('Đã lưu tiến trình.');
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
        {gameScreen === 'overworld' && !battle && <section className="map-exits" aria-label="Lối chuyển map">
          <h2>Lối chuyển map</h2>
          <div className="map-exit-list">
            {mapPortals.map((portal) => {
              const nearby = Math.abs(portal.x - playerSave.x) + Math.abs(portal.y - playerSave.y) <= 1;
              return <button key={portal.id} type="button" className="btn btn-secondary map-exit-card"
                data-selected={selectedPortal === portal.id} disabled={mapSelectionBlocked} onClick={() => usePortal(portal)}>
                <DoorOpen size={17} aria-hidden="true" />
                <span><strong>{portalName(portal)}</strong><small>{nearby ? 'Có thể đi qua' : `Ô ${portal.x}, ${portal.y}`}</small></span>
              </button>;
            })}
          </div>
          {!mapPortals.length && <p className="muted">Chưa có lối chuyển map ở khu vực này.</p>}
        </section>}
        <button className="btn btn-primary" disabled={mapSelectionBlocked} onClick={() => {
          setGameScreen('overworld');
          if (studioEncounter) startEncounter(studioEncounter);
          else startWildBattle(playerSave.x, playerSave.y, true);
        }}><Swords size={15} /> Gặp Quái Ngay (Test)</button>
        <label className="map-select-field">Chuyển nhanh Map (Test):
          <select value={playerSave.mapId} disabled={mapSelectionBlocked} onChange={(event) => selectMap(Number(event.target.value))}>
            {gameDb.mapIndex.map((map) => <option key={map.id} value={map.id}>Map #{map.id} ({map.width}×{map.height})</option>)}
          </select>
        </label>
        {testing && <p className="muted">Tiến trình chơi thử được lưu riêng trong phiên này.</p>}
      </aside>
      </div>
      {showPracticeReport && <SkillPracticeReport entries={practiceEntries} playing={Boolean(battleEffect)}
        effects={battle ? { ally: (battle.allyStatuses ?? []).map(practiceStatus),
          enemy: (battle.enemyStatuses ?? []).map(practiceStatus) } : undefined} />}
    </div>
  );
};

function mapCameraOffset(player: number, mapSize: number, viewSize: number, tileSize: number) {
  return Math.floor(mapSize < viewSize ? (mapSize - viewSize) / 2
    : Math.max(0, Math.min(mapSize - viewSize, player * tileSize + tileSize / 2 - viewSize / 2)));
}

function drawBattleHit(ctx: CanvasRenderingContext2D, { target, damage, guard, missed, skillId, effectId, status, enemyCast, passive }: BattleHit,
  step: number, useOriginalEffect: boolean) {
  const { x, y } = target === 'ally' ? PLAYER_ANCHOR : ENEMY_ANCHOR;
  ctx.save();
  ctx.strokeStyle = '#d7efff';
  if (skillId !== undefined) {
    const from = enemyCast ? ENEMY_ANCHOR : PLAYER_ANCHOR;
    const to = enemyCast ? PLAYER_ANCHOR : ENEMY_ANCHOR;
    if (useOriginalEffect) drawSkillEffect(ctx, effectId ?? skillId, from, to, step / 9, Boolean(guard));
  } else if (!passive && step >= 2 && step <= 6) {
    ctx.globalAlpha = 1 - (step - 2) * 0.15;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 23, y - 17);
    ctx.lineTo(x + 19, y - 58);
    ctx.moveTo(x - 8, y - 14);
    ctx.lineTo(x + 24, y - 45);
    ctx.stroke();
  }
  if (step >= 4 && (damage || missed)) {
    const text = damage ? `−${damage} HP` : 'Né';
    const textY = y - 48 - step * 3;
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#151420';
    ctx.fillStyle = missed && !damage ? '#bfdbfe' : target === 'ally' ? '#ff9d9a' : '#ffe4a3';
    ctx.strokeText(text, x, textY);
    ctx.fillText(text, x, textY);
  }
  if (status && step >= 4) {
    const statusX = x;
    const statusY = y + 18;
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#151420';
    ctx.lineWidth = 3;
    ctx.fillStyle = '#ffd8a5';
    ctx.strokeText(status, statusX, statusY);
    ctx.fillText(status, statusX, statusY);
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
