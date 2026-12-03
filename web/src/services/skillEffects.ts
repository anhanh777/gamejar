import { drawSpriteFrame, loadFullSprite, type LoadedSprite } from './spriteRenderer';

type Point = { x: number; y: number };
const SPRITES = [262, 265, 264, 266, 267, 268, 263];
const ICON_PARTS = [
  [1, 2, 0, 1, 0, 2, 1, 2, 0, 0],
  [1, 4, 0, 0, 3, 2, 1, 2, 4, 3],
  [1, 10, 6, 8, 0, 9, 8, 11, 9, 0],
  [0, 2, 3, 1, 0, 2, 1, 3, 0, 2],
  [0, 6, 8, 5, 10, 7, 9, 2, 4, 3],
  [3, 0, 1, 2, 1, 3, 0, 2, 3, 2],
  [3, 5, 7, 10, 8, 9, 11, 13, 2, 14],
];
const COLORS = [
  ['#702136', '#ed4921', '#ff9c39', '#fff3a0'],
  ['#124238', '#3aa957', '#9fe557', '#ecffa7'],
  ['#533135', '#ae6247', '#e5aa65', '#fff1b3'],
  ['#1d4085', '#338eef', '#70e2f7', '#e7fcff'],
  ['#51419d', '#ffb52c', '#ffe74a', '#fff8c8'],
  ['#45265e', '#ad4cc3', '#df89ef', '#a1f3f6'],
  ['#255173', '#2eaeae', '#86e4d9', '#e0fff7'],
];
const art = new Map<number, LoadedSprite>();
const pending = new Map<number, Promise<LoadedSprite | null>>();

export function loadSkillArt(element: number) {
  const id = SPRITES[element];
  if (id === undefined) return Promise.resolve(null);
  let promise = pending.get(element);
  if (!promise) {
    promise = loadFullSprite(id).then((sprite) => {
      if (sprite) art.set(element, sprite);
      return sprite;
    });
    pending.set(element, promise);
  }
  return promise;
}

function iconPart(ctx: CanvasRenderingContext2D, sprite: LoadedSprite, index: number, x: number, y: number, size: number, flip: boolean) {
  const part = sprite.def.parts?.slice(index * 5, index * 5 + 5);
  if (!part || part.length !== 5) return;
  const [sheet, sx, sy, width, height] = part;
  const source = sprite.images[sheet];
  if (!source || !width || !height) return;
  const scale = size / Math.max(width, height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(source, sx, sy, width, height, -Math.floor(w / 2), -Math.floor(h / 2), w, h);
  ctx.restore();
}

function sparks(ctx: CanvasRenderingContext2D, id: number, x: number, y: number, radius: number, t: number) {
  const type = id % 10;
  const palette = COLORS[Math.floor(id / 10)];
  const count = 4 + type % 4;
  for (let index = 0; index < count; index++) {
    const angle = index * Math.PI * 2 / count + type * 0.47 + t * (type % 2 ? 1 : -1);
    const rx = Math.round(x + Math.cos(angle) * radius * (0.48 + index % 3 * 0.22));
    const ry = Math.round(y + Math.sin(angle) * radius * (type % 3 === 0 ? 0.55 : 0.9));
    const side = (type + index) % 4 ? 2 : 3;
    for (let shade = 0; shade < palette.length; shade++) {
      ctx.fillStyle = palette[shade];
      ctx.fillRect(rx + (shade === 0 ? 1 : 0), ry + 3 - shade, side - (shade % 3 === 0 ? 1 : 0), 2);
    }
  }
}

export function drawSkillIcon(ctx: CanvasRenderingContext2D, id: number, sprite: LoadedSprite | null) {
  const element = Math.floor(id / 10);
  const type = id % 10;
  const index = ICON_PARTS[element]?.[type];
  if (index === undefined) return;
  ctx.imageSmoothingEnabled = false;
  sparks(ctx, id, 15, 15, 12, 0.5);
  if (!sprite) return;
  if ([1, 3, 7, 8].includes(type)) {
    ctx.globalAlpha = 0.64;
    iconPart(ctx, sprite, index, 10, 18, 12, true);
    ctx.globalAlpha = 1;
  }
  iconPart(ctx, sprite, index, 16, 14, type === 1 && element === 0 ? 14 : 23, type % 2 === 1);
}

export function drawSkillEffect(ctx: CanvasRenderingContext2D, id: number, from: Point, to: Point, t: number, support: boolean) {
  const sprite = art.get(Math.floor(id / 10));
  const type = id % 10;
  const travel = [1, 6, 7, 9].includes(type);
  const progress = travel && !support ? Math.min(1, t * 2.25) : 1;
  const destination = support ? from : to;
  const x = Math.round(from.x + (destination.x - from.x) * progress);
  const y = Math.round(from.y + (destination.y - from.y) * progress - (travel ? Math.sin(progress * Math.PI) * (12 + type) : 0));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (sprite?.def.frames?.length) {
    const count = sprite.def.frames.length;
    const frame = Math.min(count - 1, Math.floor(t * (count + type % 3)));
    const scale = 0.75 + type * 0.045;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if ([3, 7, 8, 9].includes(type)) {
      ctx.globalAlpha *= 0.38;
      drawSpriteFrame(ctx, sprite, Math.max(0, frame - 1), type % 2 ? -20 : 20, 15);
      ctx.globalAlpha /= 0.38;
    }
    drawSpriteFrame(ctx, sprite, frame, 0, 22, type % 3 === 1);
    ctx.restore();
  }
  ctx.globalAlpha *= 1 - 0.65 * t;
  sparks(ctx, id, x, y - 25, (13 + type) * (0.6 + t), t);
  if (type >= 5 && t > 0.35) sparks(ctx, id, destination.x, destination.y - 3, (20 + type) * t, 1 - t);
  ctx.restore();
}
