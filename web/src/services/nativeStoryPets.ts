import type { readOriginalScene } from './originalData.ts';

type Room = ReturnType<typeof readOriginalScene>[number];
type SceneEvent = Room['events'][number];

export function parseStoryPetKey(key: string) {
  const match = /^pet:(\d{1,4}):(\d{1,4}):(\d{1,4}):(\d{1,4}):(id|level)$/.exec(key);
  if (!match) return;
  const [room, event, command, slot] = match.slice(1, 5).map(Number);
  const field = match[5] as 'id' | 'level';
  if (key === storyPetKey(room, event, command, slot, field)) return { room, event, command, slot, field };
}

export const storyPetKey = (room: number, event: number, command: number, slot: number, field: 'id' | 'level') =>
  ['pet', room, event, command, slot, field].join(':');

function petList(text: string | undefined) {
  return text && /^\d+(?:,\d+)*$/.test(text) ? text.split(',').map(Number) : [];
}

export function scenePetSlots(room: Room, event: SceneEvent) {
  const slots: { role: 'battle' | 'reward' | 'delivery'; petId: number; level?: number; command: number; slot: number }[] = [];
  for (const [command, { opcode, args, textIds }] of event.commands.entries()) {
    if (opcode === 37) slots.push({ role: 'battle', petId: args[0], level: args[1], command, slot: 0 });
    if (opcode === 54) {
      const ids = petList(room.strings[textIds[0]]);
      const levels = petList(room.strings[textIds[1]]);
      if (ids.length === args[0] && levels.length === args[0]) {
        ids.forEach((petId, slot) => slots.push({ role: 'battle', petId, level: levels[slot], command, slot }));
      }
    }
    if (opcode === 36 && args[0] === 0) slots.push({ role: 'reward', petId: args[1], level: args[2], command, slot: 0 });
    if (opcode === 36 && args[0] === 1) slots.push({ role: 'delivery', petId: args[1], command, slot: 0 });
  }
  return slots.filter(({ petId }) => Number.isInteger(petId) && petId >= 0);
}

export function editableStoryPet(path: string, room: Room, event: SceneEvent, command: number, slot: number) {
  // Starter selection is coupled to the original choices and the starting-party exporter.
  if (path === 'data/event/scene_1.mid' && room.id === 0 && event.id === 3) return;
  return scenePetSlots(room, event).find((pet) => pet.command === command && pet.slot === slot &&
    pet.role !== 'delivery' && pet.level !== undefined && pet.level >= 1 && pet.level <= 127);
}

export const storyPetLevelLimit = (level?: number) => Math.max(50, level ?? 0);
