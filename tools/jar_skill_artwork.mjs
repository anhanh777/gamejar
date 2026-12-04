import { createAtlases, isJarImage } from './jar_image_atlas.mjs';

const placementIds = ['caster', 'projectile', 'target'];
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);

export function addSkillArtwork(mods, skillCatalog, db, nativePetIds, patches, temporary) {
  const artwork = mods.skillArtwork ?? {};
  if (!object(artwork)) throw new Error('Kho ảnh kỹ năng không hợp lệ.');
  const groups = [];
  const rows = [];
  const clips = new Set();
  const nativeSkills = skillCatalog.nativeSkills;
  const assets = mods.customAssets ?? {};
  function pack(ids, path, size, columns) {
    const images = ids.map((id) => {
      if (typeof id !== 'string' || !isJarImage(assets[id])) throw new Error('Thiếu ảnh kỹ năng hoặc ảnh không hợp lệ trong customAssets: ' + id);
      return assets[id];
    });
    groups.push({ path, images, size, columns, anchor: 'center' });
  }
  for (const [key, entry] of Object.entries(artwork)) {
    const id = nativeSkills.get(Number(key));
    if (String(Number(key)) !== key || id === undefined || !object(entry) ||
        Object.keys(entry).some((field) => !['iconAssetId', 'effect'].includes(field))) {
      throw new Error('Hồ sơ ảnh kỹ năng không hợp lệ #' + key);
    }
    const icon = entry.iconAssetId !== undefined;
    if (icon) pack([entry.iconAssetId], `data/studio/skill-${id}-icon.png`, 14, 1);
    const effect = entry.effect;
    let placement = 0, count = 0, ms = 0;
    if (effect !== undefined) {
      if (!object(effect)) throw new Error('Hiệu ứng kỹ năng không hợp lệ #' + key);
      placement = placementIds.indexOf(effect.placement);
      if (placement < 0 || !Array.isArray(effect.frames) || !effect.frames.length || effect.frames.length > 32 ||
          !Number.isInteger(effect.frameMs) || effect.frameMs < 40 || effect.frameMs > 1000) {
        throw new Error('Vị trí, số khung hoặc thời gian hiệu ứng không hợp lệ #' + key);
      }
      count = effect.frames.length;
      ms = effect.frameMs;
      pack(effect.frames, `data/studio/skill-${id}-effect.png`, 64, 4);
      clips.add(id);
    }
    if (icon || count) rows.push(id, Number(icon), placement, count, ms >> 8, ms & 255);
  }
  const overrides = [];
  for (const pet of mods.pets ?? []) {
    if (pet.skillEffects !== undefined && !object(pet.skillEffects)) throw new Error('Gán hiệu ứng của sủng vật không hợp lệ #' + pet.id);
    const species = nativePetIds.get(pet.id) ?? pet.id;
    for (const [key, studioEffect] of Object.entries(pet.skillEffects ?? {})) {
      const id = nativeSkills.get(Number(key));
      const effect = nativeSkills.get(studioEffect);
      if (String(Number(key)) !== key || id === undefined || effect === undefined ||
          db[1][id][0] !== db[0][species]?.[1]) throw new Error('Gán hiệu ứng kỹ năng không hợp lệ cho sủng vật #' + pet.id);
      const visual = clips.has(effect) ? effect : db[1][effect][10] ?? effect;
      if (!clips.has(visual)) {
        console.warn('Sủng vật #' + pet.id + ' dùng hiệu ứng JAR của chiêu #' + key
          + '. Hiệu ứng thay thế #' + studioEffect + ' cần bộ khung trong Kho Kỹ năng để xuất.');
        continue;
      }
      overrides.push(species, id, visual);
    }
  }
  if (!groups.length) return false;
  const images = createAtlases(groups, temporary, 'skills');
  groups.forEach(({ path }, index) => patches.set(path, images[index]));
  const count = overrides.length / 3;
  patches.set('data/studio/skill-art.mid', Buffer.from([rows.length / 6, ...rows, count >> 8, count & 255, ...overrides]));
  return true;
}
