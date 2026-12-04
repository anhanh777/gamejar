import { subjectBounds } from './battleFraming.ts';
import type { BattleDetail, BattleFacing, BattlePoseFraming } from '../types/game.ts';

export const BATTLE_HEIGHT = { min: 32, max: 96, default: 48 };

export function validBattleHeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= BATTLE_HEIGHT.min && value <= BATTLE_HEIGHT.max;
}

export function validBattleDetail(value: unknown): value is BattleDetail {
  return value === 'pixel' || value === 'high';
}

export type BattleSpriteGroup = ReadonlyArray<HTMLImageElement>;
type Bounds = NonNullable<ReturnType<typeof subjectBounds>>;

export function placeBattlePose(sequence: Bounds[], height: number) {
  const median = (values: number[]) => {
    const ordered = [...values].sort((a, b) => a - b);
    return (ordered[Math.floor((ordered.length - 1) / 2)] + ordered[Math.floor(ordered.length / 2)]) / 2;
  };
  const scale = height / median(sequence.map(({ top, bottom }) => bottom - top));
  const x = median(sequence.map(({ left, right }) => (left + right) / 2));
  const y = median(sequence.map(({ bottom }) => bottom));
  return sequence.map(({ left, right, top, bottom }) => ({
    x: (left - x) * scale, y: (top - y) * scale, width: (right - left) * scale, height: (bottom - top) * scale,
  }));
}

// The JAR packer runs this same function in a local browser.
export function prepareBattleSprites(
  portrait: HTMLImageElement | undefined,
  groups: Record<string, BattleSpriteGroup>,
  height: number,
  boundsOf: typeof subjectBounds,
  placePose: typeof placeBattlePose = placeBattlePose,
  framing: Record<string, BattlePoseFraming | undefined> = {},
  facing: BattleFacing = 'left',
  targetFacing: BattleFacing = 'left',
  detail: BattleDetail = 'pixel',
  density = 1,
) {
  const highDetail = detail === 'high';
  const makeCanvas = (width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  };
  function removeEdgeBackground(frame: ImageData) {
    const { data, width, height } = frame;
    const dark = (pixel: number) => {
      const i = pixel * 4;
      return data[i + 3] >= 240 && Math.max(data[i], data[i + 1], data[i + 2]) <= 30;
    };
    const border = [];
    for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
    for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
    const seeds = border.filter(dark);
    if (seeds.length < border.length * .75) return;
    const clear = (pixel: number) => {
      if (!dark(pixel)) return;
      data[pixel * 4 + 3] = 0;
      queue.push(pixel);
    };
    const queue: number[] = [];
    seeds.forEach(clear);
    for (let index = 0; index < queue.length; index++) {
      const pixel = queue[index];
      if (pixel % width > 0) clear(pixel - 1);
      if (pixel % width < width - 1) clear(pixel + 1);
      if (pixel >= width) clear(pixel - width);
      if (pixel < width * (height - 1)) clear(pixel + width);
    }
  }
  function sample(image: HTMLImageElement) {
    const sourceSize = Math.max(image.naturalWidth, image.naturalHeight);
    const ratio = highDetail ? Math.min(1, 480 / sourceSize) : 160 / sourceSize;
    const canvas = makeCanvas(Math.max(1, Math.round(image.naturalWidth * ratio)), Math.max(1, Math.round(image.naturalHeight * ratio)));
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.imageSmoothingEnabled = highDetail;
    if (highDetail) context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    removeEdgeBackground(pixels);
    context.putImageData(pixels, 0, 0);
    const bounds = boundsOf(pixels);
    return bounds ? { canvas, bounds } : null;
  }
  const samples = new Map<HTMLImageElement, ReturnType<typeof sample>>();
  const placements: { name: string; canvas: HTMLCanvasElement; x: number; y: number; width: number; height: number;
    bounds: Bounds; mirror: boolean }[] = [];
  for (const [name, images] of Object.entries(groups)) {
    // Normalize to the renderer's default side before it applies the in-battle flip.
    const mirror = (framing[name]?.facing ?? facing) !== targetFacing;
    const frames = images.map((image) => {
      if (!samples.has(image)) samples.set(image, sample(image));
      return samples.get(image);
    });
    if (!frames.length || frames.some((frame) => !frame)) continue;
    const sequence = frames as NonNullable<ReturnType<typeof sample>>[];
    const positions = placePose(sequence.map(({ bounds }) => bounds), height);
    sequence.forEach((frame, index) => placements.push({ name, ...frame, ...positions[index], mirror }));
  }
  let left = 0, top = 0, right = 0, bottom = 0;
  for (const frame of placements) {
    left = Math.min(left, frame.mirror ? -frame.x - frame.width : frame.x);
    right = Math.max(right, frame.mirror ? -frame.x : frame.x + frame.width);
    top = Math.min(top, frame.y); bottom = Math.max(bottom, frame.y + frame.height);
  }
  // Allow larger sprites while keeping tall action poses inside the battle viewport.
  const verticalFit = height > 72 ? 100 / Math.max(1, -top) : 1;
  const fit = Math.min(1, verticalFit, 124 / Math.max(1, right - left, bottom - top)) * density;
  const anchorX = 1 - Math.floor(left * fit), anchorY = 1 - Math.floor(top * fit);
  const width = Math.max(2, anchorX + Math.ceil(right * fit) + 1);
  const cellHeight = Math.max(2, anchorY + Math.ceil(bottom * fit) + 1);
  const cells: Record<string, HTMLCanvasElement[]> = {};
  for (const { name, canvas, bounds, x, y, width: w, height: h, mirror } of placements) {
    const cell = makeCanvas(width, cellHeight);
    const ctx = cell.getContext('2d')!;
    ctx.imageSmoothingEnabled = highDetail;
    if (highDetail) ctx.imageSmoothingQuality = 'high';
    const top = anchorY + Math.round(y * fit);
    const bottomOffset = Math.round((y + h) * fit);
    const rasterBottom = anchorY + bottomOffset;
    const baseline = Math.abs(bottomOffset) <= density ? anchorY : rasterBottom;
    ctx.setTransform(mirror ? -1 : 1, 0, 0, 1, anchorX, 0);
    ctx.drawImage(canvas, bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top,
      Math.round(x * fit), top, Math.max(1, Math.round(w * fit)), Math.max(1, rasterBottom - top));
    ctx.resetTransform();
    // Snap the resampled, visible foot to the intended row without erasing movement between frames.
    const pixels = ctx.getImageData(0, 0, width, cellHeight);
    const visible = boundsOf(pixels, 128);
    if (visible && visible.bottom !== baseline) {
      const shift = Math.max(-visible.top, Math.min(cellHeight - visible.bottom, baseline - visible.bottom));
      ctx.clearRect(0, 0, width, cellHeight);
      ctx.putImageData(pixels, 0, shift);
    }
    (cells[name] ??= []).push(cell);
  }
  // The native portrait is frame zero and has its own scale.
  const portraitCell = portrait && makeCanvas(64, 64);
  if (portraitCell && portrait) {
    const ctx = portraitCell.getContext('2d')!;
    ctx.imageSmoothingEnabled = highDetail;
    if (highDetail) ctx.imageSmoothingQuality = 'high';
    const scale = 64 / Math.max(portrait.naturalWidth, portrait.naturalHeight);
    const w = Math.round(portrait.naturalWidth * scale), h = Math.round(portrait.naturalHeight * scale);
    ctx.drawImage(portrait, Math.floor((64 - w) / 2), 64 - h, w, h);
  }
  return { width, height: cellHeight, anchorX, anchorY, cells, portrait: portraitCell };
}
