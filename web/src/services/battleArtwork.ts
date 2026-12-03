import type { BattleAnimations, BattlePose } from '../types/game';
import { BATTLE_POSES, battleFrameIds, frameIndex } from './battleAnimation';
import { describeFraming, matchFraming, subjectBounds, typicalFraming } from './battleFraming';
import type { BattleFraming } from './battleFraming';
import { decodeArtwork, imageSource } from './studioArtwork';
import type { StudioImages } from './studioArtwork';
import { drawEntitySprite, loadEntitySprite } from './spriteRenderer';
import type { EntitySprite } from './spriteRenderer';

const FRAME_SIZE = 128;
const BATTLE_SIZE = 66;

interface BattleFrame {
  image: HTMLImageElement;
  width: number;
  height: number;
}

interface LoadedSequence {
  frames: BattleFrame[];
  frameMs: number;
  framing: BattleFraming;
}

export interface BattleArtwork {
  fallback: EntitySprite | null;
  poses: Partial<Record<BattlePose, LoadedSequence>>;
  reference: BattleFraming;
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
  const poses: BattleArtwork['poses'] = {};
  const defaultReference = { size: BATTLE_SIZE, centerX: 0, baseline: 0 };
  if (!loaded.length) return { fallback, poses, reference: defaultReference };

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FRAME_SIZE * 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const x = FRAME_SIZE, y = FRAME_SIZE + FRAME_SIZE / 2;
  const measure = (draw: (ctx: CanvasRenderingContext2D) => void) => {
    if (!ctx) return [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw(ctx);
    const bounds = subjectBounds(ctx.getImageData(0, 0, canvas.width, canvas.height));
    return bounds ? [describeFraming(bounds, x, y)] : [];
  };
  const byId = new Map(loaded);
  for (const [pose] of BATTLE_POSES) {
    const sequence = animations?.[pose];
    if (!sequence) continue;
    const sourceFrames = sequence.frames.map((id) => byId.get(id));
    if (!sourceFrames.every((image) => image != null)) continue;
    const size = Math.max(...sourceFrames.map((image) => Math.max(image.naturalWidth, image.naturalHeight)));
    const frames = sourceFrames.map((image) => ({
      image, width: image.naturalWidth * FRAME_SIZE / size, height: image.naturalHeight * FRAME_SIZE / size,
    }));
    const samples = new Map<HTMLImageElement, BattleFraming[]>();
    const framing = typicalFraming(frames.flatMap((frame) => {
      let sample = samples.get(frame.image);
      if (!sample) {
        sample = measure((ctx) => ctx.drawImage(frame.image, x - frame.width / 2, y - frame.height, frame.width, frame.height));
        samples.set(frame.image, sample);
      }
      return sample;
    }));
    if (framing) poses[pose] = { frameMs: sequence.frameMs, frames, framing };
  }

  let reference: BattleFraming | undefined;
  if (poses.idle) {
    // Preserve the standing animation's existing on-screen scale and anchor.
    const factor = BATTLE_SIZE / FRAME_SIZE;
    const { size, centerX, baseline } = poses.idle.framing;
    reference = { size: size * factor, centerX: centerX * factor, baseline: baseline * factor };
  } else if (fallback) {
    const count = 'image' in fallback ? 1 : Math.min(4, fallback.def.frames?.length ?? 0);
    reference = typicalFraming(Array.from({ length: count }, (_, frame) =>
      measure((ctx) => drawEntitySprite(ctx, fallback, frame, x, y))).flat());
  }
  return { fallback, poses, reference: reference ?? defaultReference };
}

export function drawBattleArtwork(ctx: CanvasRenderingContext2D, art: BattleArtwork, pose: BattlePose, elapsed: number,
  idleElapsed: number, frame: number, x: number, y: number, flip = false) {
  const sequence = art.poses[pose] ?? art.poses.idle;
  if (!sequence) {
    if (art.fallback) drawEntitySprite(ctx, art.fallback, frame, x, y, flip);
    return;
  }
  const idle = sequence === art.poses.idle;
  const visual = sequence.frames[frameIndex(sequence.frames.length, sequence.frameMs, idle ? idleElapsed : elapsed, idle)];
  // One transform per pose keeps the original motion inside that sequence.
  const placement = matchFraming(sequence.framing, art.reference);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(visual.image, placement.x - visual.width * placement.scale / 2,
    placement.y - visual.height * placement.scale, visual.width * placement.scale, visual.height * placement.scale);
  ctx.restore();
}
