import type { GameDatabase, StudioModState } from '../types/game.ts';

export const PET_ELEMENTS = ['Hỏa', 'Mộc', 'Thổ', 'Thủy', 'Điện', 'Quỷ', 'Phong'];
export const CATALOG_ID_LIMIT = 4095;
export const elementName = (mods: StudioModState, id: number) => mods.elements?.[id]?.name ?? PET_ELEMENTS[id] ?? 'Hệ #' + id;

export function listElements(mods: StudioModState, includeArchived = false) {
  return [...new Set([...PET_ELEMENTS.keys(), ...Object.keys(mods.elements ?? {}).map(Number)])]
    .filter((id) => includeArchived || !mods.elements?.[id]?.archived).map((id) => ({ id, name: elementName(mods, id) }));
}

export function withStudioSkills(original: GameDatabase, mods: StudioModState): GameDatabase {
  if (!Object.keys(mods.skills ?? {}).length) return original;
  const chs = [...original.chs];
  const skills = [...original.db[1]];
  const hiddenSkills = new Set<number>();
  for (const [key, skill] of Object.entries(mods.skills ?? {})) {
    const id = Number(key);
    const template = original.db[1][skill.templateId];
    if (!template) continue;
    const row = [...template];
    row[0] = skill.element;
    row[1] = chs.push(skill.name) - 1;
    row[3] = skill.power;
    row[4] = skill.tier;
    row[5] = skill.uses;
    row[10] = skill.templateId;
    skills[id] = row;
    if (skill.archived) hiddenSkills.add(id);
  }
  const db = [...original.db];
  db[1] = skills;
  return { ...original, db, chs, hiddenSkills };
}

export function catalogError(original: GameDatabase, mods: StudioModState) {
  for (const id of original.db[1].keys()) {
    if (mods.elements?.[original.db[1][id][0]]?.archived && !mods.skills?.[id]?.archived) {
      return 'Vẫn có chiêu gốc đang dùng hệ đã ẩn.';
    }
  }
  for (const [key, skill] of Object.entries(mods.skills ?? {})) {
    const id = Number(key);
    if (!original.db[1][skill.templateId] || (original.db[1][id] && (id !== skill.templateId ||
      original.db[1][id][0] !== skill.element))) return 'Chiêu gốc phải giữ hệ và mẫu tác dụng của JAR.';
    if (PET_ELEMENTS[skill.element] === undefined && !mods.elements?.[skill.element]) return 'Chiêu tham chiếu đến hệ không tồn tại.';
    if (!skill.archived && mods.elements?.[skill.element]?.archived) return 'Vẫn có chiêu đang dùng hệ đã ẩn.';
  }
  if (mods.pets.some((pet) => PET_ELEMENTS[pet.element] === undefined && !mods.elements?.[pet.element])) {
    return 'Có sủng vật dùng hệ không tồn tại.';
  }
  if (mods.pets.some((pet) => !pet.archived && mods.elements?.[pet.element]?.archived)) return 'Vẫn có sủng vật đang dùng hệ đã ẩn.';
  if (mods.pets.some((pet) => !pet.archived && mods.skills?.[pet.starterSkillId ??
    (pet.element < PET_ELEMENTS.length ? pet.element * 10 : -1)]?.archived)) return 'Có sủng vật đang dùng chiêu khởi đầu đã ẩn.';
}
