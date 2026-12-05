import { readOriginalScene, readOriginalTable, sceneDialogueIds } from '../web/src/services/originalData.ts';
import { editableStoryPet, parseStoryPetKey, storyPetLevelLimit } from '../web/src/services/nativeStoryPets.ts';
import { editableNpcAppearance, fallbackNpcDialogId, nativeNpcDependencies, nativeNpcPositionError, npcEventLines, npcFieldKey,
  parseNativeNpcKey } from '../web/src/services/nativeNpcs.ts';
import { readStoryPath } from '../web/src/services/storyPath.ts';

const scenePath = (scene) => 'data/event/scene_' + scene + '.mid';
const ORIGINAL_SCENES = [0, 1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12];
const MAX_ROOM_ENTRIES = 127;
const LIMIT = 32767;
const step = (opcode, args = [], textIds = []) => ({ opcode, args, textIds });
const bufferOf = (data) => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

function integer(value, min, max, field) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(field + ' phải là số nguyên từ ' + min + ' đến ' + max + '.');
  }
  return value;
}

function shorts(values) {
  const out = Buffer.alloc(values.length * 2);
  values.forEach((value, index) => out.writeInt16BE(value, index * 2));
  return out;
}

function stringBytes(text, tiny = false) {
  const size = integer(text.length, 0, tiny ? 127 : LIMIT, 'Độ dài văn bản');
  const out = Buffer.alloc((tiny ? 1 : 2) + size * 2);
  if (tiny) out.writeUInt8(size);
  else out.writeInt16BE(size);
  for (let index = 0; index < size; index++) out.writeUInt16BE(text.charCodeAt(index), (tiny ? 1 : 2) + index * 2);
  return out;
}

function signedBytes(values) {
  const out = Buffer.alloc(values.length);
  values.forEach((value, index) => out.writeInt8(value, index));
  return out;
}

function actorBytes(actor) {
  const { recordSize, type, spriteId, parameter, x, y, visibility, mode, args } = actor;
  const tail = type === 0 ? shorts(args)
    : type === 1 ? Buffer.concat([signedBytes(args.slice(0, 1)), shorts(args.slice(1))])
    : type === 2 ? Buffer.concat([shorts(args.slice(0, 1)), signedBytes(args.slice(1))])
    : Buffer.concat([signedBytes(args.slice(0, 3)), shorts(args.slice(3))]);
  return Buffer.concat([shorts([recordSize]), signedBytes([type]), shorts([spriteId, parameter, x, y]),
    signedBytes([visibility, mode]), tail]);
}

function encodeRoom(room) {
  const eventBytes = room.events.map(({ commands }) => Buffer.concat([shorts([commands.length]),
    ...commands.map(({ opcode, args, textIds }) => Buffer.concat([
      shorts([opcode]), signedBytes([args.length + textIds.length, args.length]), shorts([...args, ...textIds]),
    ])),
  ]));
  return Buffer.concat([
    shorts([room.strings.length]), ...room.strings.map((text) => stringBytes(text)),
    stringBytes(room.name, true), shorts([room.mapId, room.flags, room.actors.length]), ...room.actors.map(actorBytes),
    ...(room.actors.length ? [shorts([room.labels.length]), ...room.labels.map((label) => stringBytes(label, true))] : []),
    shorts([room.events.length]), ...eventBytes,
  ]);
}

function rawRooms(source, rooms) {
  let offset = 2 + rooms.length * 2;
  return rooms.map(({ id }) => {
    const length = source.readInt16BE(2 + id * 2);
    const raw = source.subarray(offset, offset + length);
    offset += length;
    return raw;
  });
}

function encodeScene(rooms) {
  const header = shorts([rooms.length, ...rooms.map((entry) => integer(entry.length, 1, LIMIT, 'Kích thước phòng JAR'))]);
  const data = Buffer.concat([header, ...rooms]);
  readOriginalScene(bufferOf(data));
  return data;
}

export function createNativeNpcContext(read, loadMap, mods) {
  return {
    story: readStoryPath({ files: [...ORIGINAL_SCENES.map(scenePath), 'data/script/mTask.mid', 'data/script/bTask.mid', 'data/script/bqTask.mid']
      .map((path) => ({ path })), read: (path) => bufferOf(read(path)) }),
    loadMap,
    mods,
    spriteIds: new Set(readOriginalTableSprites(read('data/script/sprite.mid'))),
    fallbackDialogs: [],
    positions: new Map(),
    originalDialogs: readOriginalTable('data/script/npcDialog.mid', bufferOf(read('data/script/npcDialog.mid')))[0],
  };
}

function readOriginalTableSprites(bytes) {
  const table = readOriginalTable('data/script/sprite.mid', bufferOf(bytes))[0];
  return table.flatMap((entry, id) => entry.length >= 2 ? [id] : []);
}

function applyNativeNpcEdit({ context, location, room, key, edits, markChanged }) {
  const original = location?.room.actors[key.actor];
  const actor = room?.actors[key.actor];
  if (!original || original.type !== 0 || !actor) throw new Error('Không tìm thấy NPC gốc của bản sửa.');
  if (key.kind === 'talk') {
    const dialogId = fallbackNpcDialogId(original);
    if (dialogId === undefined || !context.originalDialogs[dialogId]?.length) throw new Error('NPC dùng lời thoại riêng của JAR.');
    markChanged(room);
    actor.args[2] = integer(context.originalDialogs.length + context.fallbackDialogs.length, 0, LIMIT - 1, 'Số lời thoại NPC');
    context.fallbackDialogs.push([edits[key.raw]]);
    return;
  }
  if (key.kind === 'line') {
    const line = npcEventLines(location, key.actor).find(({ event, command }) => event === key.event && command === key.command);
    const action = room.events[key.event]?.commands[key.command];
    if (!line || action?.opcode !== 4 || action.textIds.length < 2) throw new Error('Hội thoại không thuộc NPC gốc được chọn.');
    const value = edits[key.raw];
    if (room.strings[action.textIds[1]] === value) return;
    markChanged(room);
    action.textIds[1] = integer(room.strings.length, 0, LIMIT - 1, 'Số mục hội thoại NPC');
    room.strings.push(value);
    return;
  }

  const value = edits[key.raw];
  const field = key.field === 'sprite' ? 'spriteId' : key.field;
  if (!editableNpcAppearance(original)) throw new Error('Vai trò này dùng sprite hoặc chế độ riêng của JAR.');
  if (field === 'spriteId') {
    if (value > 85 || value === 17 || value === 68 || !context.spriteIds.has(value)) throw new Error('Sprite NPC gốc không hợp lệ.');
    if (actor.spriteId === value || edits[npcFieldKey(key.room, key.actor, 'hidden')] === 1) return;
    markChanged(room);
    actor.spriteId = value;
    return;
  }
  if ((field === 'hidden' && !value) || (field !== 'hidden' && original[field] === value)) return;
  if (nativeNpcDependencies(context.story, location, original).protectedPosition) {
    throw new Error('NPC #' + original.id + ' đang liên kết với nhiệm vụ, sự kiện hoặc lối vào. Giữ vị trí và trạng thái hiển thị gốc.');
  }
  if (field === 'hidden') {
    markChanged(room);
    // The original room loader skips sprite 324 but still reserves its actor index.
    actor.spriteId = 324;
    return;
  }
  const map = context.loadMap(room.mapId);
  const size = map.tileSize || 16;
  const point = (x, y) => ({ x: x * size, y: y * size });
  const occupied = [
    ...location.room.actors.filter(({ id }) => id !== key.actor).map((other) => ({
      x: edits[npcFieldKey(key.room, other.id, 'x')] ?? other.x,
      y: edits[npcFieldKey(key.room, other.id, 'y')] ?? other.y,
    })),
    ...(context.mods.npcs ?? []).filter(({ mapId }) => mapId === room.mapId).map(({ x, y }) => point(x, y)),
    ...(context.mods.portals ?? []).flatMap((portal) => [
      ...(portal.fromMapId === room.mapId ? [point(portal.x, portal.y)] : []),
      ...(portal.toMapId === room.mapId ? [point(portal.toX, portal.toY)] : []),
    ]),
  ];
  const error = nativeNpcPositionError(map, edits[npcFieldKey(key.room, key.actor, 'x')] ?? original.x,
    edits[npcFieldKey(key.room, key.actor, 'y')] ?? original.y, occupied);
  if (error) throw new Error('NPC #' + original.id + ': ' + error);
  markChanged(room);
  actor[field] = value;
  if (edits[npcFieldKey(key.room, key.actor, 'hidden')] !== 1) {
    context.positions.set(location.key + ':' + key.actor, [location.scene, key.room, key.actor,
      edits[npcFieldKey(key.room, key.actor, 'x')] ?? original.x, edits[npcFieldKey(key.room, key.actor, 'y')] ?? original.y]);
  }
}

export function patchSceneEdits(path, source, edits, resolvePet, npcContext) {
  const rooms = readOriginalScene(bufferOf(source));
  const raw = rawRooms(source, rooms);
  const changed = new Set();
  const copied = new Set();
  const dialogue = rooms.map((room) => new Set(sceneDialogueIds(room)));
  const markChanged = (room) => {
    if (!changed.has(room.id) && !encodeRoom(room).equals(raw[room.id])) {
      throw new Error('Không thể bảo toàn dữ liệu gốc của phòng ' + room.name + '.');
    }
    changed.add(room.id);
  };
  for (const [key, value] of Object.entries(edits)) {
    const npcKey = parseNativeNpcKey(key);
    if (npcKey) {
      const scene = Number(path.slice('data/event/scene_'.length, -4));
      const location = npcContext.story.rooms.get(scene + ':' + npcKey.room);
      applyNativeNpcEdit({ context: npcContext, location, room: rooms[npcKey.room], key: { ...npcKey, raw: key }, edits, markChanged });
      continue;
    }
    const petKey = parseStoryPetKey(key);
    if (petKey) {
      const { room: roomId, event: eventId, command: commandId, slot, field } = petKey;
      const room = rooms[roomId];
      const event = room?.events[eventId];
      const original = event && editableStoryPet(path, room, event, commandId, slot);
      if (!original) throw new Error('Vị trí sủng vật gốc chưa hỗ trợ chỉnh sửa: ' + key);
      if (field === 'level') integer(value, 1, storyPetLevelLimit(original.level), 'Cấp sủng vật của sự kiện');
      const nativeValue = field === 'id' ? resolvePet(value)?.id : value;
      if (nativeValue === undefined) throw new Error('Chưa đóng gói được sủng vật #' + value + ' cho ' + path + '.');
      if (nativeValue === (field === 'id' ? original.petId : original.level)) continue;
      markChanged(room);
      const command = event.commands[commandId];
      const level = field === 'level' ? 1 : 0;
      if (command.opcode !== 54) {
        command.args[level + (command.opcode === 36 ? 1 : 0)] = nativeValue;
      } else {
        const values = room.strings[command.textIds[level]].split(',');
        values[slot] = String(nativeValue);
        const fieldKey = [roomId, eventId, commandId, field].join(':');
        if (!copied.has(fieldKey)) {
          integer(room.strings.length + 1, 1, LIMIT, 'Số chuỗi trong phòng ' + room.name);
          command.textIds[level] = room.strings.length;
          room.strings.push('');
          copied.add(fieldKey);
        }
        room.strings[command.textIds[level]] = values.join(',');
      }
      continue;
    }
    const [roomId, row, textId] = key.split(':').map(Number);
    const room = rooms[roomId];
    if (row !== 0 || !dialogue[roomId]?.has(textId)) throw new Error('Mã ' + key + ' không thuộc hội thoại có thể sửa.');
    if (room.strings[textId] === value) continue;
    markChanged(room);
    room.strings[textId] = value;
  }
  return changed.size ? encodeScene(rooms.map((room) => changed.has(room.id) ? encodeRoom(room) : raw[room.id])) : source;
}

function addActor(room, actor) {
  const id = room.actors.length;
  integer(id + 1, 1, MAX_ROOM_ENTRIES, 'Số đối tượng trong phòng ' + room.name);
  room.actors.push({ id, ...actor });
  return id;
}

function addEvent(room, commands) {
  const id = room.events.length;
  integer(id + 1, 1, MAX_ROOM_ENTRIES, 'Số sự kiện trong phòng ' + room.name);
  room.events.push({ id, commands });
  return id;
}

function dialogue(room, name, message) {
  const id = room.strings.length;
  integer(id + 2, 2, LIMIT, 'Số chuỗi trong phòng ' + room.name);
  room.strings.push(name, message);
  return step(4, [-1, 0], [id, id + 1]);
}

export function patchStudioScenes({ mods, read, patches, loadMap, nativeSpriteIds, dialogs, resolvePet }) {
  const npcs = mods.npcs ?? [];
  const portals = mods.portals ?? [];
  if (!Array.isArray(npcs) || !Array.isArray(portals)) throw new Error('NPC và cổng phải là danh sách.');
  if (!npcs.length && !portals.length) return false;

  const scenes = new Map();
  const refs = new Map();
  const activeRooms = new Set();
  const occupied = new Set();
  const terrain = new Map();

  for (const scene of ORIGINAL_SCENES) {
    const path = scenePath(scene);
    // The same scene can already contain a modified starter event.
    const source = patches.get(path) ?? read(path);
    const rooms = readOriginalScene(bufferOf(source));
    const raw = rawRooms(source, rooms);
    for (const room of rooms) {
      const list = refs.get(room.mapId) ?? [];
      list.push({ scene, room });
      refs.set(room.mapId, list);
    }
    scenes.set(scene, { path, rooms, raw, originalCounts: rooms.map(({ actors }) => actors.length) });
  }

  function resolveRoom(mapId) {
    const candidates = refs.get(mapId) ?? [];
    if (candidates.length !== 1) {
      throw new Error('Map #' + mapId + (candidates.length ? ' có nhiều phòng cốt truyện. Chưa thể chọn phòng JAR từ cấu hình này.'
        : ' không có phòng gốc trong JAR.'));
    }
    const ref = candidates[0];
    if (!activeRooms.has(ref.room)) {
      if (!encodeRoom(ref.room).equals(scenes.get(ref.scene).raw[ref.room.id])) {
        throw new Error('Không thể bảo toàn dữ liệu gốc của phòng ' + ref.room.name + '.');
      }
      activeRooms.add(ref.room);
    }
    return ref;
  }

  function tile(ref, x, y, label, reserve = true) {
    const mapId = ref.room.mapId;
    if (!terrain.has(mapId)) terrain.set(mapId, loadMap(mapId));
    const map = terrain.get(mapId);
    integer(x, 0, map.width - 1, 'Cột ' + label);
    integer(y, 0, map.height - 1, 'Hàng ' + label);
    if (map.layers[0]?.grid?.[y]?.[x] !== 0) throw new Error(label + ' phải nằm trên ô đi được.');
    const key = mapId + ':' + x + ':' + y;
    const hasOriginal = ref.room.actors.some((actor) => actor.id < scenes.get(ref.scene).originalCounts[ref.room.id] &&
      Math.floor(actor.x / map.tileSize) === x && Math.floor(actor.y / map.tileSize) === y);
    if (hasOriginal || occupied.has(key)) throw new Error(label + ' trùng đối tượng hoặc cổng trên bản đồ.');
    if (reserve) occupied.add(key);
    return { x: x * map.tileSize + Math.floor(map.tileSize / 2), y: y * map.tileSize + Math.floor(map.tileSize / 2) };
  }

  const planned = portals.map((portal) => {
    if (!portal || typeof portal.id !== 'string') throw new Error('Cổng Studio thiếu mã.');
    const from = resolveRoom(portal.fromMapId);
    const to = resolveRoom(portal.toMapId);
    const position = tile(from, portal.x, portal.y, 'Cổng ' + portal.id);
    return { portal, from, to, position };
  });

  for (const npc of npcs) {
    if (!npc || typeof npc.id !== 'string' || typeof npc.name !== 'string' || !npc.name.trim()) {
      throw new Error('NPC Studio thiếu tên hoặc mã.');
    }
    if (npc.assetId) throw new Error('NPC ' + npc.name + ' cần dùng sprite JAR để đóng gói. Ảnh tải riêng chưa được hỗ trợ.');
    if (!nativeSpriteIds.has(npc.spriteId)) throw new Error('NPC ' + npc.name + ' dùng sprite JAR không hợp lệ.');
    const { scene, room } = resolveRoom(npc.mapId);
    const { x, y } = tile({ scene, room }, npc.x, npc.y, 'NPC ' + npc.name);
    const label = room.labels.push(npc.name.trim()) - 1;
    const actor = addActor(room, { recordSize: 13, type: 0, spriteId: npc.spriteId, parameter: 0,
      x, y, visibility: 1, mode: 1, args: [256, 0, 0, label] });
    const lines = npc.dialogIndex === undefined ? [npc.dialog] : dialogs()[npc.dialogIndex];
    if (!Array.isArray(lines) || lines.some((line) => typeof line !== 'string')) throw new Error('Lời thoại NPC không hợp lệ.');
    const text = lines.join('\n').trim() || '…';
    const pet = (model, role) => {
      if (!model) return;
      const native = resolvePet(model.petId);
      if (!native) throw new Error(npc.name + ' dùng pet chưa đóng gói cho ' + role + ' #' + model.petId + '.');
      return { ...native, level: integer(model.level, 1, 50, 'Cấp pet ' + role) };
    };
    const challenge = pet(npc.challenge, 'đấu NPC');
    const scriptDuel = (trigger) => [
      trigger, dialogue(room, npc.name, 'Hãy đấu với ' + challenge.name + '.'),
      step(37, [challenge.id, challenge.level, 1]), step(32, [0, 2]),
      // The native branch is one-based. A cancel falls through to the retry path.
      step(47, [8, 6, 6]), dialogue(room, npc.name, 'Khi sẵn sàng, hãy quay lại đấu tiếp.'), step(42),
      dialogue(room, npc.name, 'Bạn đã thắng trận.'), step(14),
    ];
    if (!npc.quest) {
      if (challenge) addEvent(room, scriptDuel(step(16, [actor])));
      addEvent(room, [step(16, [actor]), dialogue(room, npc.name, text), step(42)]);
      continue;
    }
    const quest = npc.quest;
    if (typeof quest.title !== 'string' || !quest.title.trim() || quest.targetMapId === npc.mapId) {
      throw new Error('Nhiệm vụ của ' + npc.name + ' cần tên và bản đồ đích khác bản đồ NPC.');
    }
    integer(quest.gold, 0, LIMIT, 'Vàng thưởng nhiệm vụ ' + quest.title);
    const required = quest.requiredPetId === undefined ? undefined : resolvePet(quest.requiredPetId);
    if (quest.requiredPetId !== undefined && !required) throw new Error(npc.name + ' dùng pet cần giao chưa đóng gói #' + quest.requiredPetId + '.');
    const petReward = pet(quest.petReward, 'thưởng');
    const target = resolveRoom(quest.targetMapId);
    // Earlier events consume the interaction first, according to the current quest state.
    const reward = addEvent(room, []);
    const duel = challenge ? addEvent(room, []) : undefined;
    const goal = text + '\n' + quest.title + '\nĐến ' + target.room.name + ' rồi quay lại gặp ' + npc.name + '.'
      + (required ? ' Mang ' + required.name + ' trong đội hình để giao và giữ lại ít nhất một pet còn HP.' : '')
      + (challenge ? ' Cần thắng trận đấu của NPC.' : '')
      + (petReward ? ' Phần thưởng có ' + petReward.name + ' cấp ' + petReward.level + '. Hãy chừa chỗ nhận pet.' : '');
    const accepted = addEvent(room, [step(16, [actor]), dialogue(room, npc.name, goal), step(14)]);
    const visited = addEvent(target.room, [step(15, [scene, room.id, accepted]), step(14)]);
    const extraRequirements = required || petReward ? [required?.id ?? -1, petReward ? 1 : 0] : [];
    const onReturn = step(79, [target.scene, target.room.id, visited, actor, ...extraRequirements]);
    if (duel !== undefined) room.events[duel].commands = scriptDuel(onReturn);
    room.events[reward].commands = [
      duel === undefined ? onReturn : step(79, [scene, room.id, duel, actor, ...extraRequirements]),
      dialogue(room, npc.name, 'Đã hoàn thành: ' + quest.title + (petReward ? '\nNhận ' + petReward.name + ' cấp ' + petReward.level + '.' : '')),
      ...(required ? [step(36, [1, required.id])] : []),
      ...(petReward ? [step(36, [0, petReward.id, petReward.level, 2, 0, 30, 45])] : []),
      ...(quest.gold ? [step(31, [0, 0, quest.gold])] : []),
      step(31, [0, 1, 1]),
      step(14),
    ];
    addEvent(room, [step(16, [actor]), dialogue(room, npc.name, text), step(42)]);
  }

  const destinations = new Map();
  for (const { portal, from, to, position } of planned) {
    const key = portal.toMapId + ':' + portal.toX + ':' + portal.toY;
    if (!destinations.has(key)) {
      const { x, y } = tile(to, portal.toX, portal.toY, 'Điểm đến ' + portal.id, false);
      // A room entered via an arrival actor shifts the player down by 32 pixels.
      destinations.set(key, addActor(to.room, { recordSize: 8, type: 2, spriteId: 223, parameter: 0,
        x, y: y - 32, visibility: 0, mode: 0, args: [0] }));
    }
    const { x, y } = position;
    // This native portal sprite triggers from any direction.
    addActor(from.room, { recordSize: 11, type: 1, spriteId: 310, parameter: 0,
      x, y, visibility: 1, mode: 1, args: [0, to.scene, to.room.id, destinations.get(key)] });
  }

  for (const { path, rooms, raw } of scenes.values()) {
    if (!rooms.some((room) => activeRooms.has(room))) continue;
    const encoded = rooms.map((room) => activeRooms.has(room) ? encodeRoom(room) : raw[room.id]);
    patches.set(path, encodeScene(encoded));
  }
  return true;
}
