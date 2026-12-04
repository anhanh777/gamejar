import type { BattleAnimations, BattleFacing, BattlePose, BattlePoseFraming } from '../types/game.ts';

export const BATTLE_POSES = [
  ['idle', 'Đứng'], ['attack', 'Ra đòn'], ['hit', 'Trúng đòn'],
] as const;
export const DEFAULT_FRAME_MS = 110;
export const MIN_FRAME_MS = 40;
export const MAX_FRAME_MS = 1000;
export const HIT_START_STEP = 3;

export function isBattleFacing(value: unknown): value is BattleFacing {
  return value === 'left' || value === 'right';
}

export function validPoseFraming(value: unknown): value is BattlePoseFraming {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const { facing } = value as BattlePoseFraming;
  return facing === undefined || isBattleFacing(facing);
}

export function isBattleAnimations(value: unknown): value is BattleAnimations {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([key, entry]) =>
    BATTLE_POSES.some(([pose]) => pose === key) && entry && typeof entry === 'object' &&
    Number.isSafeInteger(entry.frameMs) && entry.frameMs >= MIN_FRAME_MS && entry.frameMs <= MAX_FRAME_MS &&
    (entry.framing === undefined || validPoseFraming(entry.framing)) &&
    Array.isArray(entry.frames) && entry.frames.length > 0 && entry.frames.every((id: unknown) => typeof id === 'string' && id.length > 0)));
}

export function battleFrameIds(animations?: BattleAnimations) {
  return BATTLE_POSES.flatMap(([pose]) => animations?.[pose]?.frames ?? []);
}

export function frameIndex(count: number, frameMs: number, elapsed: number, loop: boolean) {
  const index = Math.floor(Math.max(0, elapsed) / frameMs);
  return loop ? index % count : Math.min(count - 1, index);
}

type Side = 'ally' | 'enemy';
type Hit = { enemyCast?: boolean; target: Side; damage: number; passive?: boolean; delayed?: boolean };

export function poseDuringHit(hit: Hit | undefined, side: Side, step: number): BattlePose {
  if (!hit) return 'idle';
  if (!hit.passive && side === (hit.enemyCast ? 'enemy' : 'ally')) return 'attack';
  return hit.target === side && hit.damage > 0 && step >= HIT_START_STEP ? 'hit' : 'idle';
}

export function clipStepMs(hit: Hit | undefined, ally?: BattleAnimations, enemy?: BattleAnimations) {
  const base = hit?.delayed ? 115 : 85;
  if (!hit) return base;
  const duration = (side: Side, pose: 'attack' | 'hit') => {
    const sequence = (side === 'ally' ? ally : enemy)?.[pose];
    return sequence ? sequence.frames.length * sequence.frameMs : 0;
  };
  const actor = hit.enemyCast ? 'enemy' : 'ally';
  const attackDuration = hit.passive ? 0 : duration(actor, 'attack');
  const hitDuration = hit.damage > 0 && (hit.passive || actor !== hit.target) ? duration(hit.target, 'hit') : 0;
  return Math.max(base, Math.ceil(attackDuration / 10), Math.ceil(hitDuration / (10 - HIT_START_STEP)));
}
