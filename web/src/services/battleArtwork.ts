import type { BattleAnimations, BattleFacing, BattlePose } from '../types/game';
import { BATTLE_POSES, battleFrameIds, frameIndex } from './battleAnimation';
import { subjectBounds } from './battleFraming';
import { BATTLE_HEIGHT, placeBattlePose, prepareBattleSprites } from './battleSpriteSheet';
import { decodeArtwork, imageSource } from './studioArtwork';
import type { StudioImages } from './studioArtwork';
import { drawEntitySprite, loadEntitySprite } from './spriteRenderer';
import type { EntitySprite } from './spriteRenderer';

interface LoadedSequence {
  frames: HTMLCanvasElement[];
  frameMs: number;
}

export interface BattleArtwork {
  fallback: EntitySprite | null;
  poses: Partial<Record<BattlePose, LoadedSequence>>;
  still?: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
}

export async function loadBattleArtwork(spriteId: number, url?: string, animations?: BattleAnimations,
  images?: StudioImages, battleHeight = BATTLE_HEIGHT.default, facing?: BattleFacing): Promise<BattleArtwork> {
  const ids = [...new Set(battleFrameIds(animations))];
  const [fallback, loaded] = await Promise.all([
    loadEntitySprite(spriteId, url),
    Promise.all(ids.map(async (id) => {
      const source = images && imageSource(images, id);
      return [id, source ? await decodeArtwork(source) : null] as const;
    })),
  ]);
  const byId = new Map(loaded);
  const groups: Record<string, HTMLImageElement[]> = {};
  if (fallback && 'image' in fallback) groups.still = [fallback.image];
  for (const [pose] of BATTLE_POSES) {
    const frames = animations?.[pose]?.frames.map((id) => byId.get(id));
    if (frames?.length && frames.every((image) => image != null)) groups[pose] = frames;
  }
  const poses: BattleArtwork['poses'] = {};
  if (!Object.keys(groups).length) return { fallback, poses, anchorX: 0, anchorY: 0 };
  const framing = Object.fromEntries(BATTLE_POSES.map(([pose]) => [pose, animations?.[pose]?.framing]));
  const { cells, anchorX, anchorY } = prepareBattleSprites(undefined, groups, battleHeight, subjectBounds, placeBattlePose, framing, facing);
  for (const [pose] of BATTLE_POSES) {
    const sequence = animations?.[pose];
    if (sequence && cells[pose]) poses[pose] = { frames: cells[pose], frameMs: sequence.frameMs };
  }
  return { fallback, poses, still: cells.still?.[0], anchorX, anchorY };
}

export function drawBattleArtwork(ctx: CanvasRenderingContext2D, art: BattleArtwork, pose: BattlePose, elapsed: number,
  idleElapsed: number, frame: number, x: number, y: number, flip = false, staticOnly = false) {
  const sequence = staticOnly ? undefined : art.poses[pose] ?? (!art.still ? art.poses.idle : undefined);
  const idle = sequence === art.poses.idle;
  const visual = sequence
    ? sequence.frames[frameIndex(sequence.frames.length, sequence.frameMs, idle ? idleElapsed : elapsed, idle)]
    : art.still;
  if (!visual) {
    if (art.fallback) drawEntitySprite(ctx, art.fallback, frame, x, y, flip);
    return;
  }
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(visual, -art.anchorX, -art.anchorY);
  ctx.restore();
}
