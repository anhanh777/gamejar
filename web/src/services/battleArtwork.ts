import type { BattleAnimations, BattleDetail, BattleFacing, BattlePose } from '../types/game';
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

export const HIGH_DETAIL_DENSITY = 4;

export interface BattleArtwork {
  fallback: EntitySprite | null;
  poses: Partial<Record<BattlePose, LoadedSequence>>;
  still?: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
  density: number;
}

export async function loadBattleArtwork(spriteId: number, url?: string, animations?: BattleAnimations,
  images?: StudioImages, battleHeight = BATTLE_HEIGHT.default, facing?: BattleFacing, detail?: BattleDetail,
  nativeResolution = false): Promise<BattleArtwork> {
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
  if (!Object.keys(groups).length) return { fallback, poses, anchorX: 0, anchorY: 0, density: 1 };
  const density = detail === 'high' && !nativeResolution ? HIGH_DETAIL_DENSITY : 1;
  const framing = Object.fromEntries(BATTLE_POSES.map(([pose]) => [pose, animations?.[pose]?.framing]));
  const { cells, anchorX, anchorY } = prepareBattleSprites(undefined, groups, battleHeight, subjectBounds,
    placeBattlePose, framing, facing, 'left', detail, density);
  for (const [pose] of BATTLE_POSES) {
    const sequence = animations?.[pose];
    if (sequence && cells[pose]) poses[pose] = { frames: cells[pose], frameMs: sequence.frameMs };
  }
  return { fallback, poses, still: cells.still?.[0], anchorX, anchorY, density };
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
  const { anchorX, anchorY, density } = art;
  if (density === 1) ctx.drawImage(visual, -anchorX, -anchorY);
  else ctx.drawImage(visual, -anchorX / density, -anchorY / density, visual.width / density, visual.height / density);
  ctx.restore();
}
