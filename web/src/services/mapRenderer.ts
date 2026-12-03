import { GameMap, TileDef } from '../types/game';

const imgCache = new Map<number, Promise<HTMLImageElement>>();

export function loadImgElement(imgId: number): Promise<HTMLImageElement> {
  if (imgCache.has(imgId)) return imgCache.get(imgId)!;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load img_${imgId}.png`));
    img.src = `/assets/img/img_${imgId}.png`;
  });
  imgCache.set(imgId, p);
  return p;
}

// J2ME transform indices mapped from j.java f[] = [0, 5, 3, 6, 2, 4, 1, 7]
const J2ME_TRANS = [0, 5, 3, 6, 2, 4, 1, 7];

export function drawRegionTransformed(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  transIdx: number,
  dx: number,
  dy: number
) {
  if (sw <= 0 || sh <= 0) return;
  const t = J2ME_TRANS[transIdx] ?? 0;
  if (t === 0) {
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, sw, sh);
    return;
  }

  ctx.save();
  // Translate to center of destination box (or rotated box)
  const rotated = t >= 4;
  const dw = rotated ? sh : sw;
  const dh = rotated ? sw : sh;
  ctx.translate(dx + dw / 2, dy + dh / 2);

  switch (t) {
    case 1: // TRANS_MIRROR_ROT180 (flip Y)
      ctx.scale(1, -1);
      break;
    case 2: // TRANS_MIRROR (flip X)
      ctx.scale(-1, 1);
      break;
    case 3: // TRANS_ROT180
      ctx.rotate(Math.PI);
      break;
    case 4: // TRANS_MIRROR_ROT270
      ctx.scale(-1, 1);
      ctx.rotate((3 * Math.PI) / 2);
      break;
    case 5: // TRANS_ROT90
      ctx.rotate(Math.PI / 2);
      break;
    case 6: // TRANS_ROT270
      ctx.rotate((3 * Math.PI) / 2);
      break;
    case 7: // TRANS_MIRROR_ROT90
      ctx.scale(-1, 1);
      ctx.rotate(Math.PI / 2);
      break;
  }

  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();
}

export async function loadTilesetImages(imgIds: number[]): Promise<HTMLImageElement[]> {
  return Promise.all(imgIds.map((id) => loadImgElement(id)));
}

export function renderMapToCanvas(
  ctx: CanvasRenderingContext2D,
  map: GameMap,
  tiles: TileDef[],
  images: HTMLImageElement[],
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
  options?: { showCollision?: boolean; showGrid?: boolean }
) {
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, viewW, viewH);

  const ts = map.tileSize || 16;

  // Render layers in order (skip collision layer 0 if layer 0 is collision, wait: in j.java layer 0/1 can be ground)
  // Let's draw all tile layers (type 0 and 1) and object layers (type >= 2)
  map.layers.forEach((layer, layerIdx) => {
    if (!layer) return;
    if ((layer.type === 0 || layer.type === 1) && layer.grid) {
      const startX = Math.max(0, Math.floor(camX / ts));
      const startY = Math.max(0, Math.floor(camY / ts));
      const endX = Math.min(map.width, Math.ceil((camX + viewW) / ts) + 1);
      const endY = Math.min(map.height, Math.ceil((camY + viewH) / ts) + 1);

      for (let ty = startY; ty < endY; ty++) {
        const row = layer.grid[ty];
        if (!row) continue;
        for (let tx = startX; tx < endX; tx++) {
          const val = row[tx];
          if (val === -1 || val === undefined) continue;
          if (layer.type === 0) {
            const tile = tiles[val];
            const img = images[0];
            if (tile && img) {
              ctx.drawImage(
                img,
                tile.x,
                tile.y,
                tile.w,
                tile.h,
                tx * ts - camX,
                ty * ts - camY,
                tile.w,
                tile.h
              );
            }
          } else {
            const tileIdx = val & 0xfff;
            const transIdx = (val & 0x7000) >> 12;
            const tile = tiles[tileIdx];
            const img = tile ? images[tile.imgSlot] : undefined;
            if (tile && img) {
              drawRegionTransformed(
                ctx,
                img,
                tile.x,
                tile.y,
                tile.w,
                tile.h,
                transIdx,
                tx * ts - camX,
                ty * ts - camY
              );
            }
          }
        }
      }
      // Optional collision overlay for layer 0
      if (options?.showCollision && layerIdx === 0) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        for (let ty = startY; ty < endY; ty++) {
          for (let tx = startX; tx < endX; tx++) {
            const val = layer.grid[ty]?.[tx];
            if (val !== undefined && val > 0 && layer.type === 0) {
              // In j.java A[0][x][y] > 0 is often blocked/attribute
            }
          }
        }
      }
    } else if (layer.objects) {
      for (const obj of layer.objects) {
        if (obj.y < 0) continue;
        const tile = tiles[obj.tileIdx];
        const img = tile ? images[tile.imgSlot] : undefined;
        if (!tile || !img) continue;
        const dx = obj.x * ts - camX;
        const dy = obj.y * ts - camY;
        if (dx + tile.w < -32 || dy + tile.h < -32 || dx > viewW + 32 || dy > viewH + 32) continue;
        drawRegionTransformed(ctx, img, tile.x, tile.y, tile.w, tile.h, obj.transform, dx, dy);
      }
    }
  });

  if (options?.showGrid) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    const startX = Math.max(0, Math.floor(camX / ts));
    const startY = Math.max(0, Math.floor(camY / ts));
    const endX = Math.min(map.width, Math.ceil((camX + viewW) / ts));
    const endY = Math.min(map.height, Math.ceil((camY + viewH) / ts));
    for (let tx = startX; tx <= endX; tx++) {
      const px = tx * ts - camX + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, viewH);
      ctx.stroke();
    }
    for (let ty = startY; ty <= endY; ty++) {
      const py = ty * ts - camY + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(viewW, py);
      ctx.stroke();
    }
  }
}
