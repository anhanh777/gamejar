import { drawRegionTransformed, loadImgElement } from './mapRenderer';

export interface SprDef {
  id: number;
  parts: number[] | null; // 5 ints per part: [imgSlot, sx, sy, w, h]
  frames: number[][] | null; // 4 ints per piece: [partIdx, ox, oy, transform]
  anims: number[][] | null; // [dur, frameIdx, ...]
}

let spriteTablePromise: Promise<number[][]> | null = null;
const sprCache = new Map<number, Promise<SprDef>>();

export function loadSpriteTable(): Promise<number[][]> {
  if (!spriteTablePromise) {
    spriteTablePromise = fetch('/assets/script/sprite.json').then((r) => r.json());
  }
  return spriteTablePromise;
}

export function loadSprDef(sprId: number): Promise<SprDef> {
  if (sprCache.has(sprId)) return sprCache.get(sprId)!;
  const p = fetch(`/assets/spr/spr_${sprId}.json`).then((r) => r.json());
  sprCache.set(sprId, p);
  return p;
}

export interface LoadedSprite {
  def: SprDef;
  images: HTMLImageElement[];
}

export async function loadFullSprite(spriteId: number): Promise<LoadedSprite | null> {
  try {
    const table = await loadSpriteTable();
    const entry = table[spriteId];
    if (!entry || entry.length < 2) return null;
    const sprJsonId = entry[0];
    const imgIds = entry.slice(1);
    const [def, images] = await Promise.all([
      loadSprDef(sprJsonId),
      Promise.all(imgIds.map((id) => loadImgElement(id))),
    ]);
    return { def, images };
  } catch {
    return null;
  }
}

export async function hasSpriteArtwork(spriteId: number): Promise<boolean> {
  const sprite = await loadFullSprite(spriteId);
  return Boolean(sprite?.def.parts?.length && sprite.def.frames?.[0]?.length);
}

export function drawSpriteFrame(
  ctx: CanvasRenderingContext2D,
  sprite: LoadedSprite,
  frameIdx: number,
  x: number,
  y: number,
  flipX = false
) {
  const { def, images } = sprite;
  if (!def.parts || !def.frames || def.frames.length === 0) return;
  const safeFrame = Math.abs(frameIdx) % def.frames.length;
  const pieces = def.frames[safeFrame];
  if (!pieces) return;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (flipX) {
    ctx.scale(-1, 1);
  }

  for (let i = 0; i + 3 < pieces.length; i += 4) {
    const partIdx = pieces[i];
    const ox = pieces[i + 1];
    const oy = pieces[i + 2];
    const trans = pieces[i + 3];
    const base = partIdx * 5;
    if (base + 4 >= def.parts.length) continue;

    const imgSlot = def.parts[base];
    const sx = def.parts[base + 1];
    const sy = def.parts[base + 2];
    const sw = def.parts[base + 3];
    const sh = def.parts[base + 4];
    const img = images[imgSlot];
    if (!img || sw <= 0 || sh <= 0) continue;

    drawRegionTransformed(ctx, img, sx, sy, sw, sh, trans, ox, oy);
  }

  ctx.restore();
}
