import type { NativeEdits } from '../services/nativeEdits';
import type { MountAcquisition, MountAnimations, MountCompositions, MountRoom } from '../services/mountProfiles';

export type StudioTab =
  | 'player'
  | 'items'
  | 'pets'
  | 'skills'
  | 'mod'
  | 'maps'
  | 'npcs'
  | 'mounts'
  | 'scripts'
  | 'assets'
  | 'native'
  | 'data';

export interface GameEntry {
  id: string;
  title: string;
  subtitle: string;
  version: string;
  nativeWidth: number;
  nativeHeight: number;
  iconUrl: string;
  coverUrl: string;
  description: string;
  playable: boolean;
}

export interface TileDef {
  imgSlot: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapObject {
  tileIdx: number;
  x: number;
  y: number;
  transform: number;
}

export interface MapLayer {
  type: number; // 0 = terrain attributes, 1 = ground tiles, 2+ = objects
  grid?: number[][];
  objects?: MapObject[];
}

export interface GameMap {
  id: number;
  version: number;
  tilesetId: number;
  width: number;
  height: number;
  tileSize: number;
  layers: MapLayer[];
}

export interface MapSummary {
  id: number;
  tilesetId: number;
  width: number;
  height: number;
  tileSize: number;
  layerCount: number;
}

export interface CustomItem {
  id: number;
  category: 'consumable' | 'capture' | 'equipment' | 'key';
  name: string;
  description: string;
  price: number;
  power: number;
  iconIdx?: number;
  iconId?: string;
  isCustom?: boolean;
  effect?: 'heal' | 'fullHeal' | 'revive' | 'fullRevive' | 'repel' | 'hatch' | 'energy' | 'fullEnergy' | 'restore' | 'fullRestore' | 'support';
  guaranteedCapture?: boolean;
  currency?: 'gold' | 'medal' | 'unavailable';
}

export interface CustomPet {
  id: number;
  name: string;
  element: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  spriteId: number;
  portraitSpriteId?: number;
  portraitAssetId?: string;
  battleAssetId?: string;
  battleAnimations?: BattleAnimations;
  battleHeight?: number;
  battleFacing?: BattleFacing;
  battleDetail?: BattleDetail;
  starterSkillId?: number;
  skillGroup?: number;
  skillLevels?: Record<number, number>;
  skillEffects?: Record<number, number>;
  evolutions?: PetEvolution[];
  isCustom?: boolean;
  speciesKey?: string;
  archived?: boolean;
  wild?: boolean;
}

export type BattlePose = 'idle' | 'attack' | 'hit';
export type BattleFacing = 'left' | 'right';
export type BattleDetail = 'pixel' | 'high';
export interface BattlePoseFraming { facing?: BattleFacing }
export type BattleAnimations = Partial<Record<BattlePose, { frames: string[]; frameMs: number; framing?: BattlePoseFraming }>>;

export interface PetEvolution {
  targetId: number;
  kind: 'evolution' | 'mutation';
  level: number;
  itemId?: number;
  quantity: number;
}

export interface CustomPortal {
  id: string;
  fromMapId: number;
  x: number;
  y: number;
  toMapId: number;
  toX: number;
  toY: number;
  label: string;
}

export interface NpcQuest {
  title: string;
  targetMapId: number;
  gold: number;
  requiredPetId?: number;
  petReward?: { petId: number; level: number };
}

export interface CustomNpc {
  assetId?: string;
  id: string;
  mapId: number;
  x: number;
  y: number;
  name: string;
  spriteId: number;
  dialog: string;
  dialogIndex?: number;
  quest?: NpcQuest;
  challenge?: { petId: number; level: number };
}

export interface PartyPetSlot {
  instanceId: string;
  petId: number;
  level: number;
  hp: number;
  maxHp: number;
  exp: number;
  bonusAtk?: number;
  bonusDef?: number;
  bonusHp?: number;
  equippedItemId?: number;
  skillUses?: Record<number, number>;
  quality?: number;
  learnedSkillIds?: number[];
  legacySkillIds?: number[];
}

export interface PlayerSaveState {
  playerName: string;
  mapId: number;
  x: number;
  y: number;
  direction: 'down' | 'up' | 'left' | 'right';
  gold: number;
  steps: number;
  eggs?: number;
  medal?: number;
  eggWins?: number;
  hatchedEggs?: number;
  repelSteps?: number;
  questProgress?: Record<string, 'active' | 'ready' | 'complete'>;
  defeatedTrainers?: string[];
  storedPets?: PartyPetSlot[];
  party: PartyPetSlot[];
  inventory: { itemId: number; qty: number }[];
  savedAt: string;
}

export interface GameDatabase {
  chs: string[];
  npcDialog: string[][];
  db: number[][][];
  modInfo: number[][];
  mapIndex: MapSummary[];
  originalPortals: CustomPortal[];
  encounterRooms?: EncounterRoom[];
  hiddenSkills?: ReadonlySet<number>;
}

export interface StudioElement { name: string; archived?: boolean }
export interface StudioSkill { name: string; element: number; templateId: number; power: number; uses: number; tier: number; archived?: boolean }

export type EncounterTerrain = 0 | 1 | 2 | 4;
export interface EncounterSpecies { petId: number; terrain: EncounterTerrain; minQuality: number; maxQuality: number }
export interface EncounterConfig { enabled: boolean; minLevel: number; maxLevel: number; species: EncounterSpecies[] }
export interface EncounterRoom { id: number; scene: number; room: number; mapId: number; name: string; original: EncounterConfig }
export interface EncounterRoll { petId: number; level: number; quality: number }

export type ModCurrency = 'gold' | 'medal';

export type SaveModChange =
  | { category: 'item'; itemId: number; quantity: number; mode: 'add' | 'set' }
  | { category: 'currency'; currency: ModCurrency; quantity: number; mode: 'add' | 'set' }
  | { category: 'pet'; petId: number; level: number; destination?: 'party' | 'bank' };

export interface MountProfile {
  id: string;
  name: string;
  description: string;
  spriteId?: number;
  assetId?: string;
  hidden?: boolean;
  animations?: MountAnimations;
  compositions?: MountCompositions;
  acquisition?: MountAcquisition;
  rideRooms?: MountRoom[];
}

export interface StudioModState {
  items: CustomItem[];
  pets: CustomPet[];
  portals: CustomPortal[];
  npcs: CustomNpc[];
  mountProfiles?: MountProfile[];
  editedMaps: Record<number, GameMap>;
  editedDialogs: Record<number, string[]>;
  nativeEdits?: NativeEdits;
  editedEncounters?: Record<number, EncounterConfig>;
  customAssets: Record<string, string>; // key -> dataURL
  skillArtwork?: Record<number, SkillArtwork>;
  elements?: Record<number, StudioElement>;
  skills?: Record<number, StudioSkill>;
  itemSchema?: 2;
  nextPetId?: number;
  deletedPetIds?: number[];
  newGameChanges?: SaveModChange[];
}

export type SkillEffectPlacement = 'caster' | 'projectile' | 'target';

export interface SkillVideoEffect {
  frames: string[];
  frameMs: number;
  placement: SkillEffectPlacement;
}

export interface SkillArtwork {
  iconAssetId?: string;
  effect?: SkillVideoEffect;
}
