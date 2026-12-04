import type { CustomPet, GameDatabase, PetEvolution, PlayerSaveState, StudioModState } from '../types/game.ts';
import { LEVEL_LIMIT } from './gameplay.ts';
import { learnedPetSkills, skillCapacityAt, speciesStarterSkills } from './petSkillbook.ts';

export function speciesEvolutions(db: GameDatabase, pet: CustomPet): readonly PetEvolution[] {
  if (pet.evolutions) return pet.evolutions;
  const row = pet.isCustom ? undefined : db.db[0][pet.id];
  const target = row && db.db[0][row[19]];
  if (!row || !target || row[19] === pet.id) return [];
  const level = [0, 12, 30, 5][target[2]];
  if (!level) return [];
  return [{ targetId: row[19], kind: target[2] === 3 ? 'mutation' : 'evolution', level,
    itemId: row[21] > 0 ? row[20] + 13 : undefined, quantity: Math.max(0, row[21] ?? 0) }];
}

export function speciesProfileError(db: GameDatabase, mods: StudioModState, pet: CustomPet): string | undefined {
  const ints = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER) =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
  const isSkill = (id: number) => db.db[1][id]?.[0] === pet.element;
  if (!pet.archived && mods.elements?.[pet.element]?.archived) return 'Hệ của loài đã bị ẩn.';
  if (!pet.archived && speciesStarterSkills(pet).some((id) => db.hiddenSkills?.has(id))) return 'Chiêu khởi đầu của loài đã bị ẩn.';
  if (pet.skillGroup !== undefined && !ints(pet.skillGroup, 0, db.db[8].length - 1)) return 'Nhóm học chiêu không hợp lệ.';
  if (pet.portraitSpriteId !== undefined && !ints(pet.portraitSpriteId, 0)) return 'Mã sprite chân dung không hợp lệ.';
  if (pet.starterSkillId !== undefined && !isSkill(pet.starterSkillId)) return 'Chiêu khởi đầu phải thuộc hệ của loài.';
  if (Object.entries(pet.skillLevels ?? {}).some(([id, level]) => !isSkill(Number(id)) || !ints(level, 0, LEVEL_LIMIT))) {
    return 'Cấp học chiêu phải từ 1 đến 50. Dùng 0 để tắt học mới.';
  }
  if (Object.entries(pet.skillEffects ?? {}).some(([id, effect]) => !isSkill(Number(id)) || !db.db[1][effect])) {
    return 'Hiệu ứng kỹ năng không hợp lệ.';
  }
  if (!pet.evolutions) return;
  if (!pet.isCustom) return 'Điều kiện tiến hóa của loài gốc được lấy từ JAR.';
  const targets = new Set<number>();
  const byId = new Map(mods.pets.map((entry) => [entry.id, entry]));
  const reachesSource = (start: number) => {
    const visited = new Set<number>();
    const pending = [start];
    while (pending.length) {
      const id = pending.pop()!;
      if (id === pet.id) return true;
      if (visited.has(id)) continue;
      visited.add(id);
      const next = byId.get(id);
      if (next) pending.push(...speciesEvolutions(db, next).map((branch) => branch.targetId));
    }
    return false;
  };
  for (const branch of pet.evolutions) {
    if (!byId.has(branch.targetId) || targets.has(branch.targetId) || reachesSource(branch.targetId)) {
      return 'Mỗi nhánh cần một loài đích khác nhau và đường tiến hóa không được tạo vòng lặp.';
    }
    targets.add(branch.targetId);
    if (!ints(branch.level, 1, LEVEL_LIMIT) || !['evolution', 'mutation'].includes(branch.kind)) return 'Kiểm tra loại và cấp tiến hóa.';
    if (!ints(branch.quantity, 0) || (branch.itemId === undefined ? branch.quantity !== 0
      : branch.quantity < 1 || !mods.items.some((item) => item.id === branch.itemId))) {
      return 'Chọn nguyên liệu còn tồn tại và nhập số lượng ít nhất là 1.';
    }
  }
}

export function evolvePet(save: PlayerSaveState, db: GameDatabase, mods: StudioModState, instanceId: string, targetId: number) {
  const slot = save.party.find((pet) => pet.instanceId === instanceId);
  const source = mods.pets.find((pet) => pet.id === slot?.petId);
  const target = mods.pets.find((pet) => pet.id === targetId);
  const branch = source && speciesEvolutions(db, source).find((entry) => entry.targetId === targetId);
  if (!slot || !source || !target || !branch || slot.hp <= 0 || slot.level < branch.level) return;
  const available = save.inventory.find((entry) => entry.itemId === branch.itemId)?.qty ?? 0;
  if (available < branch.quantity) return;
  const maxHp = Math.max(1, slot.maxHp + target.hp - source.hp);
  const learned = learnedPetSkills(db, source, slot).map(({ id }) => id);
  const retained = [...new Set([...learned, ...slot.legacySkillIds ?? []])].filter((id) => db.db[1][id]?.[0] === target.element);
  const sameElement = target.element === source.element;
  const party = save.party.map((pet) => pet.instanceId === instanceId
    ? { ...pet, petId: target.id, maxHp, hp: Math.max(1, Math.round(pet.hp * maxHp / pet.maxHp)),
      learnedSkillIds: sameElement ? pet.learnedSkillIds : retained.length ? retained.slice(0, skillCapacityAt(pet.level)) : speciesStarterSkills(target),
      legacySkillIds: sameElement ? pet.legacySkillIds : [...new Set([...pet.legacySkillIds ?? [], ...learned])] }
    : pet);
  const inventory = branch.itemId === undefined ? save.inventory : save.inventory
    .map((entry) => entry.itemId === branch.itemId ? { ...entry, qty: entry.qty - branch.quantity } : entry)
    .filter((entry) => entry.qty > 0);
  return { ...save, party, inventory };
}
