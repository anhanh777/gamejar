import type { BattleAnimations, BattlePose } from '../types/game';
import { BATTLE_POSES, battleFrameIds, frameIndex } from './battleAnimation';
import { decodeArtwork, imageSource } from './studioArtwork';
import type { StudioImages } from './studioArtwork';
import { drawEntitySprite, loadEntitySprite } from './spriteRenderer';
import type { EntitySprite } from './spriteRenderer';

interface LoadedSequence {
  frames: EntitySprite[];
  frameMs: number;
}

export interface BattleArtwork {
  fallback: EntitySprite | null;
  poses: Partial<Record<BattlePose, LoadedSequence>>;
}

export async function loadBattleArtwork(spriteId: number, url?: string, animations?: BattleAnimations,
  images?: StudioImages): Promise<BattleArtwork> {
  const ids = [...new Set(battleFrameIds(animations))];
  const [fallback, loaded] = await Promise.all([
    loadEntitySprite(spriteId, url),
    Promise.all(ids.map(async (id) => {
      const source = images && imageSource(images, id);
      return [id, source ? await decodeArtwork(source) : null] as const;
    })),
  ]);
  const byId = new Map(loaded);
  const size = loaded.reduce((largest, [, image]) => Math.max(largest, image?.naturalWidth ?? 0, image?.naturalHeight ?? 0), 1);
  const poses: BattleArtwork['poses'] = {};
  for (const [pose] of BATTLE_POSES) {
    const sequence = animations?.[pose];
    if (!sequence) continue;
    const frames = sequence.frames.map((id) => byId.get(id));
    if (frames.every((image) => image != null)) {
      poses[pose] = { frameMs: sequence.frameMs, frames: frames.map((image) =>
        ({ image, size: 66 * Math.max(image.naturalWidth, image.naturalHeight) / size })) };
    }
  }
  return { fallback, poses };
}

export function drawBattleArtwork(ctx: CanvasRenderingContext2D, art: BattleArtwork, pose: BattlePose, elapsed: number,
  idleElapsed: number, frame: number, x: number, y: number, flip = false) {
  const sequence = art.poses[pose];
  const idle = art.poses.idle;
  const visual = sequence ? sequence.frames[frameIndex(sequence.frames.length, sequence.frameMs, elapsed, pose === 'idle')]
    : idle ? idle.frames[frameIndex(idle.frames.length, idle.frameMs, idleElapsed, true)] : art.fallback;
  if (visual) drawEntitySprite(ctx, visual, frame, x, y, flip);
}
