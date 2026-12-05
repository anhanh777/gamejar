import type { BattlePose, CustomPet, StudioModState } from '../types/game.ts';
import { battleFrameIds } from './battleAnimation.ts';
import { skillArtworkIds } from './skillArtwork.ts';
import { removeCheckerboard } from './checkerboard.ts';
import { removeMagentaBackground } from './magentaBackground.ts';
import { removeWhiteBackground } from './whiteBackground.ts';
import { mountFrameIds, mountSourceIds } from './mountProfiles.ts';

export type StudioImages = StudioModState['customAssets'];
export type ArtworkBackground = 'checkerboard' | 'magenta' | 'white';
export type PetArtworkSlot = 'portrait' | 'battle' | { pose: BattlePose; index: number };

export function unlinkPetArtwork(pet: CustomPet, id: string, slot: PetArtworkSlot | undefined): CustomPet {
  if (slot === 'portrait' && pet.portraitAssetId === id) return { ...pet, portraitAssetId: undefined };
  if (slot === 'battle' && pet.battleAssetId === id) return { ...pet, battleAssetId: undefined };
  if (!slot || typeof slot === 'string') return pet;
  const sequence = pet.battleAnimations?.[slot.pose];
  if (sequence?.frames[slot.index] !== id) return pet;
  const frames = sequence.frames.filter((_, index) => index !== slot.index);
  const battleAnimations = { ...pet.battleAnimations };
  if (frames.length) battleAnimations[slot.pose] = { ...sequence, frames };
  else delete battleAnimations[slot.pose];
  return { ...pet, battleAnimations };
}

export function omitArtwork(images: StudioImages, removed: readonly string[] | undefined): StudioImages {
  if (!removed?.length) return images;
  const next = { ...images };
  for (const id of removed) delete next[id];
  return next;
}

export function imageSource(images: StudioImages, id: string | undefined) {
  if (id === undefined || !Object.prototype.hasOwnProperty.call(images, id)) return;
  const url = images[id];
  return /^data:image\/(png|webp);base64,/i.test(url) ? url : undefined;
}

export function petPortraitSource(images: StudioImages, pet: CustomPet) {
  return imageSource(images, pet.portraitAssetId) ??
    (pet.portraitSpriteId === undefined ? imageSource(images, pet.battleAssetId) : undefined);
}

export function imageReferences(mods: StudioModState, id: string) {
  return [
    ...mods.pets.filter((pet) => pet.portraitAssetId === id || pet.battleAssetId === id || battleFrameIds(pet.battleAnimations).includes(id))
      .map((pet) => pet.name),
    ...mods.npcs.filter((npc) => npc.assetId === id).map((npc) => npc.name),
    ...(mods.mountProfiles ?? []).filter((mount) => mount.assetId === id || mountFrameIds(mount.animations).includes(id) ||
      mountSourceIds(mount.compositions).includes(id))
      .map((mount) => mount.name),
    ...mods.items.filter((item) => item.iconId === id).map((item) => item.name),
    ...Object.entries(mods.skillArtwork ?? {}).filter(([, art]) => skillArtworkIds(art).includes(id))
      .map(([skillId]) => 'Kỹ năng #' + skillId),
  ];
}

export function referencedArtwork(mods: StudioModState) {
  return [...new Set([
    ...mods.pets.flatMap((pet) => [pet.portraitAssetId, pet.battleAssetId, ...battleFrameIds(pet.battleAnimations)]),
    ...mods.npcs.map((npc) => npc.assetId),
    ...(mods.mountProfiles ?? []).flatMap((mount) => [mount.assetId, ...mountFrameIds(mount.animations), ...mountSourceIds(mount.compositions)]),
    ...Object.values(mods.skillArtwork ?? {}).flatMap(skillArtworkIds),
  ].filter((id): id is string => id !== undefined))];
}

export function draftArtwork(images: StudioImages, ids: (string | undefined)[]): StudioImages {
  return Object.fromEntries(ids.flatMap((id) => id !== undefined && imageSource(images, id) ? [[id, images[id]]] : []));
}

export function artworkKey(name: string, images: StudioImages) {
  const base = name.replace(/\.[^.]+$/, '').trim() || 'Ảnh mới';
  let key = base;
  for (let copy = 2; Object.prototype.hasOwnProperty.call(images, key); copy++) key = base + ' (' + copy + ')';
  return key;
}

export async function decodeArtwork(url: string): Promise<HTMLImageElement | null> {
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image.naturalWidth && image.naturalHeight ? image : null;
  } catch {
    return null;
  }
}

export async function cleanArtworkBackground(url: string, background: ArtworkBackground): Promise<string | undefined> {
  const image = await decodeArtwork(url);
  if (!image) throw new Error('Không mở được ảnh.');
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Trình duyệt không đọc được pixel ảnh.');
  ctx.drawImage(image, 0, 0);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (background !== 'checkerboard') {
    const cleaned = background === 'magenta' ? removeMagentaBackground(frame) : removeWhiteBackground(frame);
    if (!cleaned) return;
    ctx.putImageData(frame, 0, 0);
    const png = canvas.toDataURL('image/png');
    // Preserve the canvas dimensions while leaving room for other artwork in browser storage.
    const imageBudget = 2 * 1024 * 1024;
    if (png.length <= imageBudget) return png;
    const fullQualityWebp = canvas.toDataURL('image/webp', 1);
    if (fullQualityWebp.length <= imageBudget) return fullQualityWebp;
    const compactWebp = canvas.toDataURL('image/webp', .97);
    return compactWebp.length < png.length ? compactWebp : png;
  }
  const cleaned = removeCheckerboard(frame);
  if (!cleaned) return;
  frame.data.set(cleaned.data);
  ctx.putImageData(frame, 0, 0);
  const { left, top, right, bottom } = cleaned.bounds;
  const span = Math.max(right - left, bottom - top);
  const padding = Math.ceil(span * .04);
  const scale = Math.min(1, 384 / (span + padding * 2));
  const inset = Math.ceil(padding * scale);
  const width = Math.round((right - left) * scale);
  const height = Math.round((bottom - top) * scale);
  const result = document.createElement('canvas');
  result.width = width + inset * 2;
  result.height = height + inset * 2;
  const output = result.getContext('2d');
  if (!output) throw new Error('Trình duyệt không xuất được PNG.');
  output.imageSmoothingEnabled = false;
  output.drawImage(canvas, left, top, right - left, bottom - top, inset, inset, width, height);
  return result.toDataURL('image/png');
}

export async function readArtwork(file: File): Promise<string> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = String.fromCharCode(...header);
  const type = signature.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
    : signature.startsWith('RIFF') && signature.slice(8) === 'WEBP' ? 'image/webp' : undefined;
  if (!type) throw new Error('Chọn một tệp PNG hoặc WebP hợp lệ.');
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không đọc được ảnh.'));
    reader.readAsDataURL(file.slice(0, file.size, type));
  });
  if (!await decodeArtwork(url)) throw new Error('Ảnh bị lỗi hoặc không mở được.');
  return url;
}
