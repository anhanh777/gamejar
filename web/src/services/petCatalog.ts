import type { CustomPet, PlayerSaveState, StudioModState } from '../types/game.ts';

import { CATALOG_ID_LIMIT } from './studioSkills.ts';
import { parseStoryPetKey } from './nativeStoryPets.ts';

export function petFieldError(pet: CustomPet): string | undefined {
  if (!pet.name.trim()) return 'Nhập tên sủng vật.';
  if (!Number.isSafeInteger(pet.element) || pet.element < 0 || pet.element > CATALOG_ID_LIMIT) return 'Chọn hệ hợp lệ.';
  if (!Number.isSafeInteger(pet.hp) || pet.hp < 1) return 'HP cơ bản phải là số nguyên lớn hơn 0.';
  if ([pet.atk, pet.def, pet.spd, pet.spriteId].some((value) => !Number.isSafeInteger(value) || value < 0)) {
    return 'ATK, DEF, SPD và mã sprite phải là số nguyên không âm.';
  }
}

export function petReferences(id: number, save: PlayerSaveState, mods: StudioModState) {
  return {
    party: save.party.filter((pet) => pet.petId === id).length,
    bank: (save.storedPets ?? []).filter((pet) => pet.petId === id).length,
    trainers: mods.npcs.filter((npc) => [npc.challenge?.petId, npc.quest?.requiredPetId, npc.quest?.petReward?.petId].includes(id)),
    storyEvents: Object.values(mods.nativeEdits ?? {}).some((edits) => Object.entries(edits).some(([key, value]) =>
      value === id && parseStoryPetKey(key)?.field === 'id')),
    encounterRooms: Object.entries(mods.editedEncounters ?? {}).filter(([, config]) =>
      config.species.some((entry) => entry.petId === id)).map(([room]) => Number(room)),
  };
}

export function nextSpeciesId(mods: StudioModState, save: PlayerSaveState, originalCount: number) {
  return Math.max(originalCount, mods.nextPetId ?? 0, 1 + Math.max(-1, ...mods.pets.map((pet) => pet.id),
    ...mods.deletedPetIds ?? [], ...save.party.map((pet) => pet.petId),
    ...(save.storedPets ?? []).map((pet) => pet.petId),
    ...mods.npcs.flatMap((npc) => [npc.challenge?.petId ?? -1, npc.quest?.requiredPetId ?? -1, npc.quest?.petReward?.petId ?? -1])));
}

export function missingOwnedSpecies(save: PlayerSaveState, mods: StudioModState) {
  const catalog = new Set(mods.pets.map((pet) => pet.id));
  return [...new Set([...save.party, ...(save.storedPets ?? [])].map((pet) => pet.petId))].filter((id) => !catalog.has(id));
}

export function replacePetCatalog(current: StudioModState, next: StudioModState, save: PlayerSaveState, originalCount: number) {
  const catalog = new Map(next.pets.map((pet) => [pet.id, pet]));
  const deletedPetIds = [...new Set([...(current.deletedPetIds ?? []), ...(next.deletedPetIds ?? [])])];
  const missing = missingOwnedSpecies(save, next);
  if (missing.length) throw new Error(`Gói mod thiếu loài đang nuôi ${missing.map((id) => `#${id}`).join(', ')}.`);
  if (next.pets.some((pet) => deletedPetIds.includes(pet.id))) throw new Error('Gói mod dùng lại mã loài đã xóa.');
  for (const previous of current.pets) {
    const pet = catalog.get(previous.id);
    if (!pet) continue;
    const { party, bank } = petReferences(previous.id, save, current);
    if (previous.id >= originalCount && (previous.speciesKey && pet.speciesKey
      ? previous.speciesKey !== pet.speciesKey
      : previous.name !== pet.name || previous.spriteId !== pet.spriteId)) {
      throw new Error(`Mã #${pet.id} đang được dùng cho loài ${previous.name}.`);
    }
    if ((party || bank) && previous.element !== pet.element) {
      throw new Error(`Gói mod đổi hệ của ${previous.name}, loài đang có cá thể trong save.`);
    }
    if (previous.speciesKey && !pet.speciesKey) catalog.set(pet.id, { ...pet, speciesKey: previous.speciesKey });
  }
  return { ...next, pets: [...catalog.values()], deletedPetIds,
    nextPetId: Math.max(nextSpeciesId(current, save, originalCount), nextSpeciesId(next, save, originalCount)) };
}
