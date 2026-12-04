import type { CustomPet, GameDatabase, PartyPetSlot, PlayerSaveState, StudioModState } from '../types/game';

export const PET_SKILL_LIMIT = 5;
export const skillCapacityAt = (level: number) => Math.min(PET_SKILL_LIMIT, 1 + Math.floor(level / 10));
export const starterSkills = (element: number) => [element * 10];
export const speciesStarterSkills = (pet: CustomPet): number[] =>
  pet.starterSkillId !== undefined ? [pet.starterSkillId] : pet.element < 7 ? [pet.element * 10] : [];
const SKILL_TIERS = [1, 10, 20, 30, 40];

type Skillbook = Pick<PartyPetSlot, 'level' | 'learnedSkillIds' | 'skillUses' | 'legacySkillIds'>;

export function speciesSkills(gameDb: GameDatabase, pet?: CustomPet, includeArchived = false) {
  if (!pet) return [];
  // Original game/b.java F() and W(): table 8 defines available tiers by species group.
  const group = pet.skillGroup ?? (!pet.isCustom ? gameDb.db[0][pet.id]?.[18] ?? 1 : 1);
  const tiers = gameDb.db[8][group] ?? gameDb.db[8][1];
  return gameDb.db[1].flatMap((row, id) => {
    if (row[0] !== pet.element || (!includeArchived && gameDb.hiddenSkills?.has(id))) return [];
    const index = tiers.findIndex((maximum) => maximum >= row[4]);
    const level = pet.skillLevels?.[id] ?? (index < 0 ? undefined : SKILL_TIERS[index]);
    return [{ id, row, name: gameDb.chs[row[1]] ?? 'Kỹ năng', requiredLevel: level || undefined }];
  });
}

export function encounterSkills(gameDb: GameDatabase, pet: CustomPet, level: number, random = Math.random) {
  const ordered = speciesStarterSkills(pet);
  const available = speciesSkills(gameDb, pet).filter(({ id, requiredLevel }) =>
    id !== ordered[0] && requiredLevel !== undefined && requiredLevel <= level);
  while (ordered.length < skillCapacityAt(level) && available.length) {
    const [skill] = available.splice(Math.floor(random() * available.length), 1);
    ordered.push(skill.id);
  }
  return ordered;
}

export function learnedPetSkills(gameDb: GameDatabase, pet: CustomPet | undefined, slot: Skillbook) {
  const available = new Map(speciesSkills(gameDb, pet, true).map((skill) => [skill.id, skill]));
  return [...new Set(slot.learnedSkillIds ?? (pet ? speciesStarterSkills(pet) : []))].flatMap((id) => {
    const skill = available.get(id);
    return skill ? [{ ...skill, remaining: Math.max(0, skill.row[5] - (slot.skillUses?.[id] ?? 0)) }] : [];
  }).slice(0, PET_SKILL_LIMIT);
}

export function initializePetSkillbooks(save: PlayerSaveState, gameDb: GameDatabase, mods: StudioModState): PlayerSaveState {
  const pets = new Map(mods.pets.map((pet) => [pet.id, pet]));
  const initialize = (slot: PartyPetSlot): PartyPetSlot => {
    if (slot.learnedSkillIds !== undefined) {
      const unique = [...new Set(slot.learnedSkillIds)];
      if (unique.length === slot.learnedSkillIds.length && unique.length <= PET_SKILL_LIMIT) return slot;
      return { ...slot, learnedSkillIds: unique.slice(0, PET_SKILL_LIMIT),
        ...(unique.length > PET_SKILL_LIMIT ? { legacySkillIds: [...new Set([...(slot.legacySkillIds ?? []), ...unique])] } : {}) };
    }
    const pet = pets.get(slot.petId);
    // Leave unresolved mod species untouched so a later mod import can restore the catalog.
    if (!pet) return slot;
    const catalog = speciesSkills(gameDb, pet, true);
    const wasUsed = (id: number) => (slot.skillUses?.[id] ?? 0) > 0;
    const previous = catalog.filter(({ id, row }) => wasUsed(id) || !gameDb.hiddenSkills?.has(id) && slot.level >= 1 + row[4] * 10);
    const learned = [...previous.filter(({ id }) => wasUsed(id)), ...previous.filter(({ id }) => !wasUsed(id))]
      .slice(0, PET_SKILL_LIMIT).map(({ id }) => id).sort((a, b) => a - b);
    return { ...slot, learnedSkillIds: learned,
      ...(previous.length > PET_SKILL_LIMIT ? { legacySkillIds: previous.map(({ id }) => id) } : {}) };
  };
  const party = save.party.map(initialize);
  const storedPets = save.storedPets?.map(initialize);
  if (party.every((slot, index) => slot === save.party[index]) &&
    (!storedPets || storedPets.every((slot, index) => slot === save.storedPets?.[index]))) return save;
  return { ...save, party, ...(storedPets ? { storedPets } : {}) };
}

export function learnPetSkill(gameDb: GameDatabase, pet: CustomPet | undefined, slot: PartyPetSlot, id: number, replaceId?: number) {
  const skill = speciesSkills(gameDb, pet).find((entry) => entry.id === id);
  const current = learnedPetSkills(gameDb, pet, slot).map((entry) => entry.id);
  if (!skill || current.includes(id)) return;
  const legacy = slot.legacySkillIds?.includes(id);
  if (replaceId !== undefined) {
    if (!legacy || !slot.legacySkillIds?.includes(replaceId) || !current.includes(replaceId)) return;
    return { ...slot, learnedSkillIds: current.map((entry) => entry === replaceId ? id : entry) };
  }
  if (current.length >= skillCapacityAt(slot.level) || (!legacy && (skill.requiredLevel === undefined || slot.level < skill.requiredLevel))) return;
  return { ...slot, learnedSkillIds: [...current, id] };
}

export function movePetSkill(gameDb: GameDatabase, pet: CustomPet | undefined, slot: PartyPetSlot, id: number, step: -1 | 1) {
  const skillIds = learnedPetSkills(gameDb, pet, slot).map((skill) => skill.id);
  const index = skillIds.indexOf(id);
  const target = index + step;
  if (index < 0 || target < 0 || target >= skillIds.length) return;
  [skillIds[index], skillIds[target]] = [skillIds[target], skillIds[index]];
  return { ...slot, learnedSkillIds: skillIds };
}
