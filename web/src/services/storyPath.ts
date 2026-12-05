import { isNativeScene, type NativeEdits } from './nativeEdits.ts';
import { loadOriginalData, readOriginalScene, readOriginalTable, sceneDialogueIds } from './originalData.ts';
import type { CustomNpc } from '../types/game.ts';

export const mainJournalPath = 'data/script/mTask.mid';
export const sideJournalPath = 'data/script/bTask.mid';
type NativeRoom = ReturnType<typeof readOriginalScene>[number];
export type StoryRoom = { key: string; scene: number; path: string; room: NativeRoom };
export type StoryEvent = { location: StoryRoom; event: NativeRoom['events'][number] };

export type StoryEntry = {
  id: number;
  journal: string;
  titles: string[];
  instructions: string[];
  instructionRow: number;
  starts: StoryEvent[];
  next: StoryEvent[];
};

export const storyChapters = [
  { name: 'Thủy Mộc Thôn', from: 0, to: 2 },
  { name: 'Bích Thủy Thành', from: 3, to: 11 },
  { name: 'Nguyên Mộc Thành', from: 12, to: 18 },
  { name: 'Niêm Thổ Thành', from: 19, to: 24 },
  { name: 'Hắc Thạch Thành', from: 25, to: 28 },
  { name: 'Hắc Long Thần Điện', from: 29, to: 32 },
  { name: 'Thiên Không và Thánh Điện', from: 33, to: 41 },
  { name: 'Trở về Địa Giới và kết truyện', from: 42, to: 48 },
];

type StorySource = Awaited<ReturnType<typeof loadOriginalData>>;

export function readStoryPath(source: StorySource) {
  const rooms = new Map<string, StoryRoom>();
  for (const { path } of source.files) {
    if (!isNativeScene(path)) continue;
    const scene = Number(path.slice('data/event/scene_'.length, -4));
    for (const room of readOriginalScene(source.read(path))) {
      const key = scene + ':' + room.id;
      rooms.set(key, { key, scene, path, room });
    }
  }
  const getEvent = (scene: number, room: number, event: number): StoryEvent | undefined => {
    const location = rooms.get(scene + ':' + room);
    const details = location?.room.events[event];
    return location && details ? { location, event: details } : undefined;
  };
  const journal = (path: string) => readOriginalTable(path, source.read(path))?.[0] as string[][];
  const entries = (path: string, start: (id: number) => StoryEvent[], next: (id: number) => StoryEvent[]) => {
    const rows = journal(path);
    if (!rows.length || rows.length % 2) throw new Error('Nhật ký JAR thiếu bảng yêu cầu.');
    const half = rows.length / 2;
    return rows.slice(0, half).map((titles, id): StoryEntry => ({
      id, journal: path, titles, instructions: rows[id + half], instructionRow: id + half,
      starts: start(id), next: next(id),
    }));
  };

  const progression = new Map<number, StoryEvent[]>();
  for (const location of rooms.values()) {
    for (const event of location.room.events) {
      const ids = new Set(event.commands.filter(({ opcode }) => opcode === 45).map(({ args }) => args[0]));
      for (const id of ids) progression.set(id, [...progression.get(id) ?? [], { location, event }]);
    }
  }
  const sidePath = 'data/script/bqTask.mid';
  const [accept, returnTo] = readOriginalTable(sidePath, source.read(sidePath)) as number[][][];
  const namedEvents = (table: number[][], id: number) => {
    const address = table[id];
    const reference = address && getEvent(address[0], address[1], address[2]);
    return reference ? [reference] : [];
  };
  return {
    rooms,
    main: entries(mainJournalPath, (id) => progression.get(id) ?? [], (id) => progression.get(id + 1) ?? []),
    side: entries(sideJournalPath, (id) => namedEvents(accept, id), (id) => namedEvents(returnTo, id)),
  };
}

export const loadStoryPath = async () => readStoryPath(await loadOriginalData());
export type StoryPath = ReturnType<typeof readStoryPath>;

export type StoryBranch = {
  key: string;
  relation: 'prerequisite' | 'location' | 'independent';
  children: StoryBranch[];
} & ({ kind: 'side'; entry: StoryEntry } | { kind: 'custom'; npc: CustomNpc });

export function flattenStoryBranches(branches: StoryBranch[]): StoryBranch[] {
  return branches.flatMap((branch) => [branch, ...flattenStoryBranches(branch.children)]);
}

export function buildStoryTree(story: StoryPath, npcs: CustomNpc[]) {
  const milestoneByEvent = new Map<string, number>();
  const milestoneByRoom = new Map<string, number>();
  const roomsByMap = new Map<number, StoryRoom[]>();
  for (const location of story.rooms.values()) {
    const mapId = location.room.mapId;
    roomsByMap.set(mapId, [...roomsByMap.get(mapId) ?? [], location]);
  }
  for (const entry of story.main) {
    for (const { location, event } of entry.starts) {
      const eventKey = location.key + ':' + event.id;
      if (!milestoneByEvent.has(eventKey)) milestoneByEvent.set(eventKey, entry.id);
      if (!milestoneByRoom.has(location.key)) milestoneByRoom.set(location.key, entry.id);
    }
  }
  const branches = new Map<number, StoryBranch[]>();
  const independent: StoryBranch[] = [];
  const append = (parent: number | undefined, branch: StoryBranch) => {
    if (parent === undefined) independent.push(branch);
    else branches.set(parent, [...branches.get(parent) ?? [], branch]);
  };
  const sideByEvent = new Map<string, number>();
  const sideBranches = new Map<number, StoryBranch>();
  const sideParent = new Map<number, number>();
  for (const entry of story.side) {
    sideBranches.set(entry.id, { kind: 'side', key: 'side-' + entry.id, entry, relation: 'independent', children: [] });
    for (const { location, event } of entry.next) sideByEvent.set(location.key + ':' + event.id, entry.id);
  }
  for (const entry of story.side) {
    for (const { location, event } of entry.starts) {
      const key = location.key + ':' + event.id;
      if (!sideByEvent.has(key)) sideByEvent.set(key, entry.id);
    }
  }
  for (const entry of story.side) {
    const start = entry.starts[0];
    const trigger = start?.event.commands[0];
    const triggerKey = trigger && (trigger.opcode === 43 || trigger.opcode === 44) && trigger.args[7] >= 0
      ? trigger.args.slice(5, 8).join(':') : '';
    const prerequisite = milestoneByEvent.get(triggerKey);
    const predecessor = sideByEvent.get(triggerKey);
    const branch = sideBranches.get(entry.id)!;
    if (prerequisite === undefined && predecessor !== undefined) {
      let ancestor: number | undefined = predecessor;
      while (ancestor !== undefined && ancestor !== entry.id) ancestor = sideParent.get(ancestor);
      const parentBranch = sideBranches.get(predecessor);
      if (ancestor === undefined && parentBranch) {
        sideParent.set(entry.id, predecessor);
        branch.relation = 'prerequisite';
        parentBranch.children.push(branch);
        continue;
      }
    }
    const sameRoom = start && milestoneByRoom.get(start.location.key);
    const parent = prerequisite ?? sameRoom;
    branch.relation = prerequisite !== undefined ? 'prerequisite' : sameRoom !== undefined ? 'location' : 'independent';
    append(parent, branch);
  }
  for (const npc of npcs) {
    const locations = roomsByMap.get(npc.mapId);
    const parent = locations?.length === 1 ? milestoneByRoom.get(locations[0].key) : undefined;
    append(parent, { kind: 'custom', key: 'custom-' + npc.id, npc,
      relation: parent === undefined ? 'independent' : 'location', children: [] });
  }
  const chapters = storyChapters.map(({ name, from, to }) => ({
    name, id: from,
    nodes: story.main.filter(({ id }) => id >= from && id <= to).map((entry) => ({ entry, branches: branches.get(entry.id) ?? [] })),
  }));
  return { chapters, independent };
}

export const storyText = (text: string) => text.replace(/#\d/g, '').trim();

export function storyTitle(entry: StoryEntry, edits: NativeEdits | undefined) {
  return storyText(String(edits?.[entry.journal]?.['0:' + entry.id + ':0'] ?? entry.titles[0] ?? '')) || 'Nhiệm vụ ' + (entry.id + 1);
}

export function eventNpc({ event, location }: StoryEvent) {
  const first = event.commands[0];
  const arg = first?.opcode === 16 || first?.opcode === 69 ? first.args[0]
    : first?.opcode === 43 || first?.opcode === 44 ? first.args[4]
      : first?.opcode === 79 ? first.args[3] : undefined;
  const actor = arg === undefined ? undefined : location.room.actors[arg];
  return actor?.type === 0 ? location.room.labels[actor.args[3]]?.trim() || undefined : undefined;
}

export function sceneEventDialogue({ location, event }: StoryEvent) {
  const writable = new Set(sceneDialogueIds(location.room));
  return [...new Set(event.commands.filter(({ opcode }) => opcode === 4).flatMap(({ textIds }) => textIds))]
    .filter((id) => writable.has(id));
}

export function storyEventPets({ location, event }: StoryEvent) {
  const entries: { role: 'battle' | 'reward' | 'delivery'; petId: number; level?: number }[] = [];
  for (const { opcode, args, textIds } of event.commands) {
    if (opcode === 37) entries.push({ role: 'battle', petId: args[0], level: args[1] });
    if (opcode === 54) {
      const ids = location.room.strings[textIds[0]]?.split(',').map(Number) ?? [];
      const levels = location.room.strings[textIds[1]]?.split(',').map(Number) ?? [];
      ids.slice(0, args[0]).forEach((petId, index) => entries.push({ role: 'battle', petId, level: levels[index] }));
    }
    if (opcode === 36 && args[0] === 0) entries.push({ role: 'reward', petId: args[1], level: args[2] });
    if (opcode === 36 && args[0] === 1) entries.push({ role: 'delivery', petId: args[1] });
  }
  return entries.filter((entry, index) => Number.isInteger(entry.petId) && entry.petId >= 0 &&
    entries.findIndex((other) => other.role === entry.role && other.petId === entry.petId && other.level === entry.level) === index);
}

export function eventRequirements({ event, location }: StoryEvent, rooms: StoryPath['rooms']) {
  const trigger = event.commands[0];
  if (!trigger) return [];
  const requirements: string[] = [];
  const npc = eventNpc({ event, location });
  const mapRef = (scene: number, room: number, id: number) => {
    const place = rooms.get(scene + ':' + room);
    if (place?.room.events[id]) requirements.push('Hoàn thành sự kiện trước tại ' + place.room.name + '.');
  };
  if ([16, 43, 44, 69, 79].includes(trigger.opcode)) requirements.push(npc ? 'Tương tác với ' + npc + '.' : 'Tương tác với NPC tại phòng này.');
  if (trigger.opcode === 13) requirements.push('Đi vào vùng kích hoạt trong phòng.');
  if ([15, 79, 86].includes(trigger.opcode)) mapRef(trigger.args[0], trigger.args[1], trigger.args[2]);
  if ([43, 44].includes(trigger.opcode) && trigger.args[7] >= 0) mapRef(trigger.args[5], trigger.args[6], trigger.args[7]);
  return requirements;
}
