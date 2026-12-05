import type { MountProfile } from '../types/game.ts';

export const originalMounts = [
  { id: 'jar-0', name: 'Lục đi điểu', reward: 'Nguyên Mộc Thành Nhất', description: 'Tăng tốc di chuyển', menuAnimation: 0, rideSprite: 1 },
  { id: 'jar-1', name: 'Hư không hành giả', reward: 'Hắc Thạch Thành Nhị', description: 'Tăng tốc, tránh gặp địch', menuAnimation: 1, rideSprite: 2 },
  { id: 'jar-2', name: 'Hải âu', reward: 'Bạch Long Thành', description: 'Tuyến đường lên Thiên Giới', menuAnimation: 2, rideSprite: 3 },
  { id: 'jar-3', name: 'Nham sơn long', reward: 'Bạch Long Thành Hữu', description: 'Phá một số chướng ngại, tránh gặp địch', menuAnimation: 3, rideSprite: 4 },
] as const;

export function isMountProfiles(value: unknown): value is MountProfile[] {
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  return value.every((profile) => {
    if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string' ||
      !/^(?:jar-[0-3]|mount-[a-zA-Z0-9-]+)$/.test(profile.id) || ids.has(profile.id) ||
      typeof profile.name !== 'string' || !profile.name.trim() || profile.name.length > 80 ||
      typeof profile.description !== 'string' || profile.description.length > 500 ||
      (profile.spriteId !== undefined && (!Number.isInteger(profile.spriteId) || profile.spriteId < 0 || profile.spriteId > 32767)) ||
      (profile.assetId !== undefined && (typeof profile.assetId !== 'string' || !profile.assetId)) ||
      (profile.hidden !== undefined && (typeof profile.hidden !== 'boolean' || !profile.id.startsWith('jar-')))) return false;
    ids.add(profile.id);
    return true;
  });
}
