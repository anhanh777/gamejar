import type { GameMap } from '../types/game.ts';
import type { StoryPath, StoryRoom } from './storyPath.ts';

type Actor = StoryRoom['room']['actors'][number];
type Event = StoryRoom['room']['events'][number];
type Command = Event['commands'][number];
export const npcFields = ['sprite', 'x', 'y', 'hidden'] as const;
export type NpcField = typeof npcFields[number];

export const npcFieldKey = (room: number, actor: number, field: NpcField) => `npc:${room}:${actor}:${field}`;
export const npcLineKey = (room: number, actor: number, event: number, command: number) => `npcLine:${room}:${actor}:${event}:${command}`;
export const npcTalkKey = (room: number, actor: number) => `npcTalk:${room}:${actor}`;

export function parseNativeNpcKey(key: string) {
  const match = /^npc:(\d{1,4}):(\d{1,4}):(sprite|x|y|hidden)$/.exec(key);
  if (match && npcFieldKey(+match[1], +match[2], match[3] as NpcField) === key) {
    return { kind: 'field', room: +match[1], actor: +match[2], field: match[3] as NpcField } as const;
  }
  const line = /^npcLine:(\d{1,4}):(\d{1,4}):(\d{1,4}):(\d{1,4})$/.exec(key);
  if (line && npcLineKey(+line[1], +line[2], +line[3], +line[4]) === key) {
    return { kind: 'line', room: +line[1], actor: +line[2], event: +line[3], command: +line[4] } as const;
  }
  const talk = /^npcTalk:(\d{1,4}):(\d{1,4})$/.exec(key);
  if (talk && npcTalkKey(+talk[1], +talk[2]) === key) return { kind: 'talk', room: +talk[1], actor: +talk[2] } as const;
}

export function nativeNpcValueIsValid(field: NpcField, value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 &&
    value <= (field === 'hidden' ? 1 : 32767);
}

export function editableNpcAppearance(actor: Actor) {
  return actor.type === 0 && (actor.mode === 1 || actor.mode === 18) && actor.spriteId >= 0 && actor.spriteId <= 85 &&
    actor.spriteId !== 17 && actor.spriteId !== 68;
}

export function fallbackNpcDialogId(actor: Actor) {
  return editableNpcAppearance(actor) ? Math.max(0, actor.args[2]) : undefined;
}

export function nativeNpcSprites(story: StoryPath) {
  const names = new Map<number, string>();
  for (const { room } of story.rooms.values()) {
    for (const actor of room.actors) {
      if (!editableNpcAppearance(actor)) continue;
      const name = room.labels[actor.args[3]];
      if (!names.get(actor.spriteId)) names.set(actor.spriteId, name || '');
    }
  }
  return names;
}

function triggerActor(command: Command | undefined, owner: StoryRoom, target: StoryRoom) {
  if (!command) return;
  const { opcode, args } = command;
  if (opcode === 43 || opcode === 44) {
    if (args[2] === target.scene && args[3] === target.room.id) return args[4];
  } else if (owner.key === target.key) {
    if (opcode === 16 || opcode === 69) return args[0];
    if (opcode === 79) return args[3];
  }
}

const actorListCommands = new Set([2, 3, 7, 8, 10, 29, 30, 56, 59, 60, 61, 62, 72, 82]);

function usesLocalActor(command: Command, location: StoryRoom, actorId: number) {
  const { opcode, args, textIds } = command;
  if (actorListCommands.has(opcode)) {
    const list = location.room.strings[textIds[opcode === 30 ? 2 : 0]];
    return list?.split(',').some((value) => /^\d+$/.test(value.trim()) && Number(value) === actorId);
  }
  if (opcode === 5) return args[0] === 1 && args[1] === actorId;
  if (opcode === 11) return args[2] === 0 && args[3] === actorId;
  if (opcode === 57 || opcode === 58) return args[0] === actorId;
  if (opcode === 64) return args[0] === 0 && args[2] === actorId;
  return false;
}

export function npcEventLines(location: StoryRoom, actorId: number) {
  return location.room.events.flatMap((event) => triggerActor(event.commands[0], location, location) !== actorId ? [] :
    event.commands.flatMap((command, index) => command.opcode === 4 && command.textIds.length >= 2
      ? [{ event: event.id, command: index, textId: command.textIds[1] }] : []));
}

export function nativeNpcDependencies(story: StoryPath, location: StoryRoom, actor: Actor) {
  const events = [...story.rooms.values()].flatMap((owner) => owner.room.events.flatMap((event) => {
    const direct = triggerActor(event.commands[0], owner, location) === actor.id;
    const scripted = event.commands.some((command, index) =>
      (index > 0 && triggerActor(command, owner, location) === actor.id) ||
      (owner.key === location.key && usesLocalActor(command, owner, actor.id)));
    return direct || scripted ? [{ owner, event, scripted }] : [];
  }));
  const eventKeys = new Set(events.map(({ owner, event }) => owner.key + ':' + event.id));
  const quests = [...story.main, ...story.side].filter((quest) => [...quest.starts, ...quest.next]
    .some(({ location, event }) => eventKeys.has(location.key + ':' + event.id)));
  const arrival = [...story.rooms.values()].some(({ room }) =>
    room.actors.some(({ type, args }) => type === 1 && args[1] === location.scene && args[2] === location.room.id && args[3] === actor.id) ||
    room.events.some(({ commands }) => commands.some(({ opcode, args }) =>
      opcode === 6 && args[0] === location.scene && args[1] === location.room.id && args[2] === actor.id && args[3] === 1)));
  const scriptControlled = events.some(({ owner, event, scripted }) => scripted || owner.key !== location.key ||
    !event.commands.every(({ opcode }) => [4, 14, 16, 42].includes(opcode)));
  // These actors are addressed directly by game.k's roadblock table.
  const hardcoded = location.scene === 9 && ({ 0: [20], 1: [17], 2: [9], 6: [86, 58], 5: [21], 4: [3] } as Record<number, number[]>)[location.room.id]?.includes(actor.id);
  // Wharf destinations also refer to fixed positions in the original route table.
  const wharf = [[1, 5, 265, 113], [3, 6, 281, 192], [4, 0, 24, 144], [5, 2, 88, 175], [6, 0, 55, 190]]
    .some(([scene, room, x, y]) => location.scene === scene && location.room.id === room && actor.x === x && actor.y === y);
  const protectedPosition = !editableNpcAppearance(actor) || actor.mode !== 1 || actor.visibility !== 1 ||
    quests.length > 0 || scriptControlled || arrival || Boolean(hardcoded) || wharf;
  return { events, quests, arrival, protectedPosition };
}

export function nativeNpcPositionError(map: GameMap, x: number, y: number, occupied: { x: number; y: number }[]) {
  const size = map.tileSize || 16;
  const column = Math.floor(x / size), row = Math.floor(y / size);
  if (!Number.isInteger(x) || !Number.isInteger(y) || column < 0 || row < 0 || column >= map.width || row >= map.height ||
    map.layers[0]?.grid?.[row]?.[column] !== 0) return 'Chọn một ô đất có thể đi qua.';
  if (occupied.some((point) => Math.floor(point.x / size) === column && Math.floor(point.y / size) === row)) {
    return 'Ô này đã có nhân vật, đối tượng hoặc cổng.';
  }
}
