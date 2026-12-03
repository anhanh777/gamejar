import type { CustomItem, PlayerSaveState, StudioModState } from '../types/game.ts';
import { LEVEL_LIMIT, receivePet } from './gameplay.ts';
import { speciesStarterSkills } from './petSkillbook.ts';

export type SaveModChange =
  | { category: 'item'; itemId: number; quantity: number; mode: 'add' | 'set' }
  | { category: 'currency'; currency: ModCurrency; quantity: number; mode: 'add' | 'set' }
  | { category: 'pet'; petId: number; level: number };

export type ModCurrency = 'gold' | 'medal';

const ORIGINAL_EGG_ID = 1000;

export function isHatchingEgg(item: CustomItem) {
  return item.id === ORIGINAL_EGG_ID && !item.isCustom;
}

export function modItemQuantity(save: PlayerSaveState, item: CustomItem) {
  return isHatchingEgg(item) ? save.eggs ?? 0 : save.inventory.find((entry) => entry.itemId === item.id)?.qty ?? 0;
}

export function applySaveModChanges(save: PlayerSaveState, mods: StudioModState, changes: readonly SaveModChange[]):
  { save: PlayerSaveState } | { error: string } {
  let next = save;
  for (const change of changes) {
    if (change.category === 'pet') {
      const pet = mods.pets.find((entry) => entry.id === change.petId && !entry.archived);
      if (!pet) return { error: 'Loài sủng vật không còn khả dụng.' };
      if (!Number.isInteger(change.level) || change.level < 1 || change.level > LEVEL_LIMIT) {
        return { error: 'Cấp sủng vật phải từ 1 đến ' + LEVEL_LIMIT + '.' };
      }
      if (!Number.isSafeInteger(pet.hp) || pet.hp < 1) return { error: 'Loài này cần có HP cơ bản lớn hơn 0.' };
      const received = receivePet(next, { petId: pet.id, level: change.level, hp: pet.hp, maxHp: pet.hp, exp: 0,
        learnedSkillIds: speciesStarterSkills(pet) }, 'bank');
      if (!received) return { error: 'Ngân hàng sủng vật đã đầy.' };
      next = received;
      continue;
    }

    const target = change.category === 'currency' ? change.currency : mods.items.find((entry) => entry.id === change.itemId);
    if (target === undefined) return { error: 'Vật phẩm không còn trong danh mục.' };
    if (!Number.isSafeInteger(change.quantity) || change.quantity < (change.mode === 'add' ? 1 : 0)) {
      return { error: 'Nhập số lượng nguyên hợp lệ.' };
    }
    const previous = typeof target === 'string' ? next[target] ?? 0 : modItemQuantity(next, target);
    const quantity = change.mode === 'add' ? previous + change.quantity : change.quantity;
    if (!Number.isSafeInteger(quantity)) return { error: 'Số lượng vượt giới hạn lưu được.' };
    if (typeof target === 'string') {
      next = { ...next, [target]: quantity };
      continue;
    }
    const item = target;
    if (isHatchingEgg(item)) {
      next = { ...next, eggs: quantity, eggWins: previous > 0 && quantity > 0 ? next.eggWins ?? 0 : 0 };
      continue;
    }
    const equipped = [...next.party, ...(next.storedPets ?? [])].filter((pet) => pet.equippedItemId === item.id).length;
    if (quantity < equipped) return { error: 'Cần giữ đủ ' + equipped + ' món đang được trang bị.' };
    const owned = next.inventory.some((entry) => entry.itemId === item.id);
    const inventory = owned
      ? next.inventory.flatMap((entry) => entry.itemId !== item.id ? [entry] : quantity ? [{ ...entry, qty: quantity }] : [])
      : quantity ? [...next.inventory, { itemId: item.id, qty: quantity }] : next.inventory;
    next = { ...next, inventory };
  }
  return { save: next };
}
