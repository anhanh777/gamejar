import type { MountProfile } from '../types/game.ts';

export const MOUNT_POSES = ['idle', 'move'] as const;
export const MOUNT_DIRECTIONS = ['down', 'right', 'up'] as const;
export const MOUNT_TICK_MS = 66;
export const MOUNT_MAX_FRAMES = 16;
export const MOUNT_FRAME_SIZE = 80;
export const MOUNT_MAX_TICKS = 10;
export const MAX_CUSTOM_JAR_MOUNTS = 24;
export type MountAction = typeof MOUNT_POSES[number];
export type MountDirection = typeof MOUNT_DIRECTIONS[number];
export type MountSequence = { frames: string[]; frameMs: number };
export type MountAnimations = Partial<Record<MountAction, Partial<Record<MountDirection, MountSequence>>>>;
export type MountAcquisition = { mode: 'start' } | { mode: 'story'; milestone: number };
export type MountRoom = { scene: number; room: number };
export type MountArtSource = { assetId: string } | { spriteId: number };
export type MountComposition = {
  rider: number;
  source?: MountArtSource;
  animalAnimations?: Partial<Record<MountAction, MountSequence>>;
  seatX: number;
  seatY: number;
  mountSize: number;
};
export type MountCompositions = Partial<Record<MountDirection, MountComposition>>;
export const MOUNT_SEAT = { minX: 12, maxX: 68, minY: 30, maxY: 76, minSize: 24, maxSize: 76 };
export const defaultMountComposition: MountComposition = { rider: 1, seatX: 40, seatY: 52, mountSize: 56 };
// game.k.U indexes petRide.mid with the scene's starting row plus its room number.
export const mountRoomOffsets = [0, 2, 9, 17, 25, 38, 45, 47, 60, 67, 75, 90] as const;
export const mountRoomKey = ({ scene, room }: MountRoom) => (scene << 8) | room;

function isMountRoomList(value: unknown): value is MountRoom[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<number>();
  return value.every((entry) => {
    if (!entry || !Number.isInteger(entry.scene) || entry.scene < 0 || entry.scene >= mountRoomOffsets.length ||
        !Number.isInteger(entry.room) || entry.room < 0 || entry.room > 255) return false;
    const key = mountRoomKey(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const mountFrameIds = (animation?: MountAnimations) => MOUNT_POSES.flatMap((pose) =>
  MOUNT_DIRECTIONS.flatMap((direction) => animation?.[pose]?.[direction]?.frames ?? []));

export function mountSourceIds(compositions?: MountCompositions) {
  return Object.values(compositions ?? {}).flatMap(({ source, animalAnimations }) => [
    ...(source && 'assetId' in source ? [source.assetId] : []),
    ...MOUNT_POSES.flatMap((action) => animalAnimations?.[action]?.frames ?? []),
  ]);
}

export function mountFrameDuration(ms: number) {
  return Math.min(MOUNT_MAX_TICKS, Math.max(1, Math.round(ms / MOUNT_TICK_MS))) * MOUNT_TICK_MS;
}

function isMountSequence(value: unknown): value is MountSequence {
  if (!value || typeof value !== 'object') return false;
  const { frames, frameMs } = value as Partial<MountSequence>;
  return Array.isArray(frames) && frames.length >= 1 && frames.length <= MOUNT_MAX_FRAMES &&
    frames.every((id) => typeof id === 'string' && id.length > 0) &&
    typeof frameMs === 'number' && Number.isInteger(frameMs) && frameMs === mountFrameDuration(frameMs);
}

function validCompositions(value: unknown): value is MountCompositions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const inRange = (number: unknown, min: number, max: number) =>
    typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max;
  return Object.entries(value).every(([direction, item]) => {
    if (!MOUNT_DIRECTIONS.some((key) => key === direction) || !item || typeof item !== 'object') return false;
    const { rider, seatX, seatY, mountSize, source, animalAnimations } = item as Partial<MountComposition>;
    if (!inRange(rider, 1, 4) || !inRange(seatX, MOUNT_SEAT.minX, MOUNT_SEAT.maxX) ||
        !inRange(seatY, MOUNT_SEAT.minY, MOUNT_SEAT.maxY) || !inRange(mountSize, MOUNT_SEAT.minSize, MOUNT_SEAT.maxSize)) return false;
    if (animalAnimations !== undefined && (!animalAnimations || typeof animalAnimations !== 'object' ||
        Array.isArray(animalAnimations) || !Object.entries(animalAnimations).every(([action, sequence]) =>
          MOUNT_POSES.some((pose) => pose === action) && isMountSequence(sequence)))) return false;
    if (source === undefined) return true;
    if (!source || typeof source !== 'object') return false;
    return 'assetId' in source ? typeof source.assetId === 'string' && source.assetId.length > 0
      : inRange(source.spriteId, 0, 32767);
  });
}

export function mountSequence(profile: MountProfile, action: MountAction, direction: MountDirection) {
  const choices = profile.animations?.[action];
  const exact = choices?.[direction];
  if (exact || !profile.id.startsWith('mount-') || !profile.acquisition) return exact;
  return choices?.right ?? MOUNT_DIRECTIONS.map((key) => choices?.[key]).find(Boolean) ??
    MOUNT_POSES.flatMap((pose) => MOUNT_DIRECTIONS.map((key) => profile.animations?.[pose]?.[key])).find(Boolean);
}

function isMountAcquisition(value: unknown): value is MountAcquisition {
  if (!value || typeof value !== 'object' || !('mode' in value)) return false;
  if (value.mode === 'start') return true;
  return value.mode === 'story' && 'milestone' in value && typeof value.milestone === 'number' &&
    Number.isInteger(value.milestone) && value.milestone >= 0 && value.milestone <= 48;
}

function isMountAnimations(value: unknown): value is MountAnimations {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([pose, directions]) =>
    MOUNT_POSES.some((key) => key === pose) && directions && typeof directions === 'object' && !Array.isArray(directions) &&
    Object.entries(directions).every(([direction, sequence]) =>
      MOUNT_DIRECTIONS.some((key) => key === direction) && isMountSequence(sequence)));
}

export const originalMounts = [
  { id: 'jar-0', name: 'Lục đi điểu', reward: 'Nguyên Mộc Thành Nhất', description: 'Tăng tốc di chuyển', menuAnimation: 0, rideSprite: 1 },
  { id: 'jar-1', name: 'Hư không hành giả', reward: 'Hắc Thạch Thành Nhị', description: 'Tăng tốc, tránh gặp địch', menuAnimation: 1, rideSprite: 2 },
  { id: 'jar-2', name: 'Hải âu', reward: 'Bạch Long Thành', description: 'Tuyến đường lên Thiên Giới', menuAnimation: 2, rideSprite: 3 },
  { id: 'jar-3', name: 'Nham sơn long', reward: 'Bạch Long Thành Hữu', description: 'Phá một số chướng ngại, tránh gặp địch', menuAnimation: 3, rideSprite: 4 },
] as const;

export function isMountProfiles(value: unknown): value is MountProfile[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every((profile) => {
    if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string' ||
      !/^(?:jar-[0-3]|mount-[a-zA-Z0-9-]+)$/.test(profile.id) || ids.has(profile.id) ||
      typeof profile.name !== 'string' || !profile.name.trim() || profile.name.length > 80 ||
      typeof profile.description !== 'string' || profile.description.length > 500 ||
      (profile.spriteId !== undefined && (!Number.isInteger(profile.spriteId) || profile.spriteId < 0 || profile.spriteId > 32767)) ||
      (profile.assetId !== undefined && (typeof profile.assetId !== 'string' || !profile.assetId)) ||
      (profile.animations !== undefined && !isMountAnimations(profile.animations)) ||
      (profile.compositions !== undefined && !validCompositions(profile.compositions)) ||
      (profile.acquisition !== undefined && (!profile.id.startsWith('mount-') || !isMountAcquisition(profile.acquisition))) ||
      (profile.rideRooms !== undefined && (!profile.id.startsWith('mount-') || !isMountRoomList(profile.rideRooms))) ||
      (profile.hidden !== undefined && (typeof profile.hidden !== 'boolean' || !profile.id.startsWith('jar-')))) return false;
    ids.add(profile.id);
    return true;
  });
}
