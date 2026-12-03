import type { CustomPet, StudioModState } from '../types/game.ts';
import { battleFrameIds } from './battleAnimation.ts';

export type StudioImages = StudioModState['customAssets'];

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
    ...mods.items.filter((item) => item.iconId === id).map((item) => item.name),
  ];
}

export function referencedArtwork(mods: StudioModState) {
  return [...new Set([
    ...mods.pets.flatMap((pet) => [pet.portraitAssetId, pet.battleAssetId, ...battleFrameIds(pet.battleAnimations)]),
    ...mods.npcs.map((npc) => npc.assetId),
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
