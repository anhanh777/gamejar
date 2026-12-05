import { MOUNT_DIRECTIONS, MOUNT_FRAME_SIZE, MOUNT_MAX_FRAMES, MOUNT_POSES, originalMounts,
  type MountAction, type MountArtSource, type MountComposition, type MountDirection } from './mountProfiles';
import { drawSpriteFrame, loadFullSprite, type LoadedSprite } from './spriteRenderer';
import { decodeArtwork } from './studioArtwork';

type FrameGroups = Record<MountAction, HTMLCanvasElement[]>;
export type MountCompositionLayers = { rider: FrameGroups; mount: FrameGroups; customActions: MountAction[] };
type Bounds = { left: number; right: number; top: number; bottom: number };
const SAMPLE_SIZE = 128;

function canvas(width: number, height: number) {
  const bitmap = document.createElement('canvas');
  bitmap.width = width;
  bitmap.height = height;
  return bitmap;
}

function context(bitmap: HTMLCanvasElement, read = false) {
  const ctx = bitmap.getContext('2d', { willReadFrequently: read });
  if (!ctx) throw new Error('Trình duyệt không mở được vùng vẽ khung.');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

function mergeBounds(images: HTMLCanvasElement[]): Bounds {
  const bounds: Bounds = { left: Infinity, right: 0, top: Infinity, bottom: 0 };
  for (const image of images) {
    const { width, height } = image;
    const { data } = context(image).getImageData(0, 0, width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 16) continue;
      bounds.left = Math.min(bounds.left, x);
      bounds.right = Math.max(bounds.right, x + 1);
      bounds.top = Math.min(bounds.top, y);
      bounds.bottom = Math.max(bounds.bottom, y + 1);
    }
  }
  if (!Number.isFinite(bounds.left)) throw new Error('Ảnh đã chọn không có phần hình nhìn thấy.');
  return bounds;
}

function crop(image: HTMLCanvasElement, { left, right, top, bottom }: Bounds) {
  const width = right - left, height = bottom - top;
  const bitmap = canvas(width, height);
  context(bitmap).drawImage(image, left, top, width, height, 0, 0, width, height);
  return bitmap;
}

function renderSprite(sprite: LoadedSprite, index: number) {
  const bitmap = canvas(SAMPLE_SIZE, SAMPLE_SIZE);
  drawSpriteFrame(context(bitmap, true), sprite, index, SAMPLE_SIZE / 2, 96);
  return bitmap;
}

function nativeLayers(sprite: LoadedSprite, direction: MountDirection, slot: 0 | 1): FrameGroups {
  const { def } = sprite;
  // The four original riding sprites store the animal in slot 0 and the seated hero in slot 1.
  const frames = def.frames?.map((pieces) => pieces.flatMap((part, index) =>
    index % 4 === 0 && def.parts?.[part * 5] === slot ? pieces.slice(index, index + 4) : [])) ?? null;
  const isolated = { ...sprite, def: { ...def, frames } };
  const render = (action: MountAction) => {
    const index = MOUNT_POSES.indexOf(action) * MOUNT_DIRECTIONS.length + MOUNT_DIRECTIONS.indexOf(direction);
    const steps = def.anims?.[index]?.filter((_, position) => position % 2 === 1);
    if (!steps?.length) throw new Error('Tư thế này thiếu khung trong JAR gốc.');
    return steps.map((frame) => renderSprite(isolated, frame));
  };
  const idle = render('idle'), move = render('move');
  const bounds = mergeBounds([...idle, ...move]);
  return { idle: idle.map((image) => crop(image, bounds)), move: move.map((image) => crop(image, bounds)) };
}

async function loadMount(source: MountArtSource, direction: MountDirection, imageUrl?: string) {
  if ('assetId' in source) {
    const image = imageUrl && await decodeArtwork(imageUrl);
    if (!image) throw new Error('Không mở được ảnh thú trong kho.');
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    const sample = canvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
    context(sample, true).drawImage(image, 0, 0, sample.width, sample.height);
    const bitmap = crop(sample, mergeBounds([sample]));
    return { idle: [bitmap], move: [bitmap] };
  }
  const sprite = await loadFullSprite(source.spriteId);
  if (!sprite) throw new Error('Không mở được sprite thú.');
  if (originalMounts.some(({ rideSprite }) => rideSprite === source.spriteId)) return nativeLayers(sprite, direction, 0);
  const sample = renderSprite(sprite, 0);
  const bitmap = crop(sample, mergeBounds([sample]));
  return { idle: [bitmap], move: [bitmap] };
}

async function sampleAnimalFrames(urls: (string | undefined)[]) {
  if (!urls.length) return [];
  const images = await Promise.all(urls.map(async (url) => {
    const image = url && await decodeArtwork(url);
    if (!image) throw new Error('Không mở được khung thú trong kho ảnh.');
    return image;
  }));
  const size = 256;
  const scale = Math.min(1, size / Math.max(...images.flatMap(({ naturalWidth, naturalHeight }) => [naturalWidth, naturalHeight])));
  return images.map((image) => {
    const sample = canvas(size, size);
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    context(sample, true).drawImage(image, Math.floor((size - width) / 2), size - height, width, height);
    return sample;
  });
}

export async function loadMountComposition(rider: number, source: MountArtSource | undefined, direction: MountDirection,
  imageUrl: string | undefined, animalFrames: Record<MountAction, (string | undefined)[]>): Promise<MountCompositionLayers> {
  const [character, samples] = await Promise.all([
    loadFullSprite(rider), sampleAnimalFrames([...animalFrames.idle, ...animalFrames.move]),
  ]);
  if (!character) throw new Error('Không tải được nhân vật gốc.');
  const customActions = MOUNT_POSES.filter((action) => animalFrames[action].length);
  const bounds = samples.length ? mergeBounds(samples) : undefined;
  const cropped = bounds ? samples.map((image) => crop(image, bounds)) : [];
  const idle = cropped.slice(0, animalFrames.idle.length);
  const move = cropped.slice(animalFrames.idle.length);
  const base = source && customActions.length < MOUNT_POSES.length ? await loadMount(source, direction, imageUrl) : undefined;
  const fallback = idle[0] ?? move[0];
  if (!base && !fallback) throw new Error('Chọn ảnh hoặc tải khung thú để ghép.');
  return {
    rider: nativeLayers(character, direction, 1),
    mount: { idle: idle.length ? idle : base?.idle ?? [fallback], move: move.length ? move : base?.move ?? [fallback] },
    customActions,
  };
}

export function compositionFrameCount(layers: MountCompositionLayers, action: MountAction) {
  if (layers.customActions.includes(action)) return layers.mount[action].length;
  const lengths = [layers.rider[action].length, layers.mount[action].length];
  for (let count = Math.max(...lengths); count <= MOUNT_MAX_FRAMES; count++) {
    if (lengths.every((length) => count % length === 0)) return count;
  }
  return Math.max(...lengths);
}

export function drawMountComposition(ctx: CanvasRenderingContext2D, layers: MountCompositionLayers, settings: MountComposition,
  action: MountAction, index: number, flip = false) {
  const mount = layers.mount[action][index % layers.mount[action].length];
  const rider = layers.rider[action][index % layers.rider[action].length];
  const { mountSize, seatX, seatY } = settings;
  const ratio = mountSize / Math.max(mount.width, mount.height);
  const width = Math.max(1, Math.round(mount.width * ratio));
  const height = Math.max(1, Math.round(mount.height * ratio));
  ctx.clearRect(0, 0, MOUNT_FRAME_SIZE, MOUNT_FRAME_SIZE);
  ctx.save();
  if (flip) {
    ctx.translate(MOUNT_FRAME_SIZE, 0);
    ctx.scale(-1, 1);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(mount, Math.floor((MOUNT_FRAME_SIZE - width) / 2), MOUNT_FRAME_SIZE - height, width, height);
  const riderX = Math.max(0, Math.min(MOUNT_FRAME_SIZE - rider.width, seatX - Math.floor(rider.width / 2)));
  const riderY = Math.max(0, seatY - rider.height);
  ctx.drawImage(rider, riderX, riderY);
  ctx.restore();
}

export function composeMountFrames(layers: MountCompositionLayers, settings: MountComposition): Record<MountAction, string[]> {
  const bitmap = canvas(MOUNT_FRAME_SIZE, MOUNT_FRAME_SIZE);
  const ctx = context(bitmap);
  function encode(action: MountAction) {
    return Array.from({ length: compositionFrameCount(layers, action) }, (_, index) => {
      drawMountComposition(ctx, layers, settings, action, index);
      return bitmap.toDataURL('image/png');
    });
  }
  return { idle: encode('idle'), move: encode('move') };
}
