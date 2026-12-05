import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { packJar } from './repack_jar.mjs';
import { encodeBattleSprite } from './jar_custom_starter.mjs';
import { createStudioMods } from '../web/src/services/gameData.ts';
import { readOriginalScene, readOriginalTable } from '../web/src/services/originalData.ts';

const base = fileURLToPath(new URL('../vqsv-6.jar', import.meta.url));
const asset = (name) => JSON.parse(readFileSync(new URL('../web/public/assets/' + name + '.json', import.meta.url)));
const defaults = () => JSON.parse(JSON.stringify(createStudioMods({ db: asset('script/db'), chs: asset('script/chs') })));
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

test('native sprite keeps separate standing, attack and hit frames at the same foot anchor', () => {
  const sheet = { columns: 4, strideX: 80, strideY: 64, width: 78, height: 51, anchorX: 39, anchorY: 49 };
  const animations = {
    idle: { frames: ['idle'], frameMs: 132 },
    attack: { frames: ['attack'], frameMs: 132 },
    hit: { frames: ['hit-1', 'hit-2', 'hit-1'], frameMs: 132 },
  };
  const indices = { idle: new Map([['idle', 2]]), attack: new Map([['attack', 3]]), hit: new Map([['hit-1', 4], ['hit-2', 5]]) };
  const sprite = encodeBattleSprite(sheet, animations, indices, 6);
  let offset = 0;
  const next = () => { const value = sprite.readInt16BE(offset); offset += 2; return value; };
  const count = next();
  const partWidth = next();
  assert.equal(count, 6);
  assert.equal(partWidth, 5);
  assert.deepEqual(Array.from({ length: count }, () => Array.from({ length: partWidth }, next)).slice(4), [
    [0, 0, 64, 78, 51], [0, 80, 64, 78, 51],
  ]);
  assert.equal(next(), count);
  assert.equal(next(), 4);
  const frames = Array.from({ length: count }, () => Array.from({ length: 5 }, next));
  assert.deepEqual(frames.slice(1).map((row) => row.slice(2)), Array.from({ length: 5 }, () => [-39, -49, 0]));
  assert.equal(next(), 5);
  assert.equal(next(), 2);
  const poses = Array.from({ length: 5 }, () => Array.from({ length: next() * 2 }, next));
  assert.deepEqual(poses.slice(0, 3), [[2, 2], [2, 3], [2, 4, 2, 5, 2, 4]]);
  assert.deepEqual(poses.slice(3), [[2, 2], [2, 2]]);
});

function temporary(run) {
  const folder = mkdtempSync(join(tmpdir(), 'vqsv-repack-test-'));
  try {
    run(folder);
  } finally {
    if (dirname(folder) === resolve(tmpdir())) rmSync(folder, { recursive: true, force: true });
  }
}

function unpack(jar, folder) {
  mkdirSync(folder);
  execFileSync('jar', ['xf', jar], { cwd: folder });
  return Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return [path.slice(folder.length + 1).replaceAll('\\', '/'), hash(path)];
    }));
}

function table(folder, path) {
  const bytes = readFileSync(join(folder, path));
  return readOriginalTable(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

test('an empty or unchanged Studio export produces an identical JAR', () => temporary((folder) => {
  for (const [index, mods] of [{}, defaults()].entries()) {
    const output = join(folder, index + '.jar');
    assert.deepEqual(packJar(mods, base, output), []);
    assert.equal(hash(output), hash(base));
  }
}));

test('new skill IDs, explicit learning levels, effects, and save namespace are encoded', () => temporary((folder) => {
  const mods = defaults();
  mods.elements = { 7: { name: 'Tinh Quang' } };
  mods.skills = {
    73: { name: 'Phong Ấn Tinh Tú', templateId: 63, element: 6, power: 105, tier: 3, uses: 17 },
    80: { name: 'Tinh Quang Trảm', templateId: 2, element: 7, power: 90, tier: 0, uses: 22 },
  };
  Object.assign(mods.pets[98], { skillGroup: 2, skillLevels: { 73: 17, 61: 0 } });
  const output = join(folder, 'skills.jar');
  const paths = packJar(mods, base, output);
  assert.ok(paths.includes('game/StudioJarRules.class'));
  const original = join(folder, 'original');
  const patched = join(folder, 'patched');
  const before = unpack(base, original);
  const after = unpack(output, patched);
  assert.deepEqual(Object.keys(before).filter((key) => before[key] !== after[key]).sort(),
    paths.filter((key) => key !== 'game/StudioJarRules.class').sort());
  const db = table(patched, 'data/script/db.mid');
  const names = table(patched, 'data/script/chs.mid')[0];
  assert.equal(db[0][98][18], 2);
  assert.deepEqual(db[0][98].slice(23), [-1, 0, 61, 0, 70, 17]);
  assert.equal(names[db[8][11][0]][0], 'Tinh Quang');
  assert.deepEqual([db[1][71][0], db[1][71][3], db[1][71][5], db[1][71][10]], [7, 90, 22, 2]);
  const effect = table(patched, 'data/script/effect.mid')[0];
  assert.deepEqual(effect[70], effect[63]);
  assert.deepEqual(effect[71], effect[2]);
  const stores = readFileSync(join(patched, 'game/k.class'));
  assert.equal((stores.toString('latin1').match(/SK6_RMS_/g) ?? []).length, 10);
  assert.equal(stores.includes('PK6_RMS_'), false);
  const rejected = join(folder, 'invalid.jar');
  mods.pets[98].starterSkillId = 80;
  assert.throws(() => packJar(mods, base, rejected), /chiêu khác hệ/);
  assert.equal(existsSync(rejected), false);
}));

test('skill artwork rejects an unknown skill or a missing video frame before publishing a JAR', () => temporary((folder) => {
  const output = join(folder, 'artwork.jar');
  assert.throws(() => packJar({ skillArtwork: { 127: { iconAssetId: 'icon' } } }, base, output), /mã|#127/);
  assert.throws(() => packJar({ skillArtwork: { 0: {
    effect: { frames: ['missing'], frameMs: 140, placement: 'target' },
  } } }, base, output), /Thiếu ảnh kỹ năng.*missing/);
  assert.equal(existsSync(output), false);
}));

test('reordered items patch only the requested original row and append a private text reference', () => temporary((folder) => {
  const mods = defaults();
  mods.items.reverse();
  const item = mods.items.find((entry) => entry.id === 23);
  item.name = 'Sandwich thử nghiệm';
  item.power = 56;
  const output = join(folder, 'item.jar');
  assert.deepEqual(packJar(mods, base, output), ['data/script/db.mid', 'data/script/chs.mid']);
  const originalFolder = join(folder, 'original');
  const patchedFolder = join(folder, 'patched');
  const originalFiles = unpack(base, originalFolder);
  const patchedFiles = unpack(output, patchedFolder);
  assert.deepEqual(Object.keys(patchedFiles).sort(), Object.keys(originalFiles).sort());
  assert.deepEqual(Object.keys(originalFiles).filter((path) => patchedFiles[path] !== originalFiles[path]).sort(),
    ['data/script/chs.mid', 'data/script/db.mid']);
  const originalRows = table(originalFolder, 'data/script/db.mid');
  const patchedRows = table(patchedFolder, 'data/script/db.mid');
  const originalText = table(originalFolder, 'data/script/chs.mid')[0];
  const patchedText = table(patchedFolder, 'data/script/chs.mid')[0];
  assert.deepEqual(patchedText, [...originalText, [item.name]]);
  originalRows[4][4][0] = originalText.length;
  originalRows[4][4][6] = item.power;
  assert.deepEqual(patchedRows, originalRows);
}));

test('unsupported additions, deletions, and identifier conflicts fail without creating an output JAR', () => temporary((folder) => {
  const output = join(folder, 'rejected.jar');
  const missing = defaults();
  missing.items.shift();
  assert.throws(() => packJar(missing, base, output), /thiếu mã gốc/);
  const duplicate = defaults();
  duplicate.items.push(duplicate.items[0]);
  assert.throws(() => packJar(duplicate, base, output), /trùng mã/);
  const newItem = defaults();
  newItem.items.push({ id: 9000, isCustom: true });
  assert.throws(() => packJar(newItem, base, output), /bản ghi mới/);
  assert.throws(() => packJar({ npcs: [{ id: 'draft' }] }, base, output), /NPC/);
  assert.throws(() => packJar({ newGameChanges: [{ category: 'pet', petId: 0, level: 5 }] }, base, output),
    /chỉ hỗ trợ vàng và huy chương/);
  assert.equal(existsSync(output), false);
  assert.throws(() => packJar({}, base, base), /đã tồn tại/);
}));

test('Studio scenes append native NPC, portal, and quest records without replacing original story events', () => temporary((folder) => {
  const npc = { id: 'survey', mapId: 2, x: 4, y: 3, name: 'NPC Studio', spriteId: 66, dialog: 'Xin chào.',
    quest: { title: 'Khảo sát đường làng', targetMapId: 5, gold: 200 } };
  const portal = { id: 'bridge', fromMapId: 2, x: 6, y: 3, toMapId: 5, toX: 4, toY: 3 };
  const output = join(folder, 'scenes.jar');
  const scene = 'data/event/scene_1.mid';
  const stores = 'game/k.class';
  const manifest = 'META-INF/MANIFEST.MF';
  assert.deepEqual(packJar({ npcs: [npc], portals: [portal] }, base, output).sort(), [manifest, scene, stores]);
  const original = join(folder, 'original');
  const patched = join(folder, 'patched');
  const before = unpack(base, original);
  const after = unpack(output, patched);
  assert.deepEqual(Object.keys(before).filter((path) => before[path] !== after[path]).sort(), [manifest, scene, stores]);
  const rooms = (dir) => {
    const bytes = readFileSync(join(dir, scene));
    return readOriginalScene(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  };
  const [beforeStart, beforeTarget, ...beforeOther] = rooms(original);
  const [start, target, ...other] = rooms(patched);
  assert.deepEqual(other, beforeOther);
  for (const [current, previous] of [[start, beforeStart], [target, beforeTarget]]) {
    for (const key of ['events', 'actors', 'labels', 'strings']) {
      assert.deepEqual(current[key].slice(0, previous[key].length), previous[key]);
    }
  }

  const [actor, gate] = start.actors.slice(beforeStart.actors.length);
  assert.deepEqual([actor.type, actor.spriteId, actor.x, actor.y], [0, 66, 72, 56]);
  assert.equal(start.labels[actor.args[3]], npc.name);
  const arrival = target.actors.at(-1);
  assert.deepEqual([arrival.type, arrival.visibility, arrival.x, arrival.y + 32], [2, 0, 72, 56]);
  assert.deepEqual(gate.args.slice(1), [1, target.id, arrival.id]);
  const [reward, accept, repeat] = start.events.slice(beforeStart.events.length);
  const visit = target.events.at(-1);
  assert.deepEqual(reward.commands.map(({ opcode }) => opcode), [79, 4, 31, 31, 14]);
  assert.deepEqual(reward.commands[0].args, [1, target.id, visit.id, actor.id]);
  assert.deepEqual(reward.commands.slice(2, 4).map(({ args }) => args), [[0, 0, 200], [0, 1, 1]]);
  assert.deepEqual(visit.commands[0].args, [1, start.id, accept.id]);
  assert.deepEqual(repeat.commands.map(({ opcode }) => opcode), [16, 4, 42]);
  assert.match(readFileSync(join(patched, manifest), 'utf8'), /Studio [0-9A-F]{8}/);
  assert.notDeepEqual(before[stores], after[stores]);

  const invalid = join(folder, 'occupied.jar');
  assert.throws(() => packJar({ npcs: [{ ...npc, x: portal.x }], portals: [portal] }, base, invalid), /trùng/);
  assert.throws(() => packJar({ npcs: [{ ...npc, mapId: 4 }] }, base, invalid), /nhiều phòng cốt truyện/);
  assert.equal(existsSync(invalid), false);
}));

test('NPC quests export delivery, native trainer battle and a one-time pet reward', () => temporary((folder) => {
  const npc = { id: 'pet-quest', mapId: 2, x: 4, y: 3, name: 'Giao pet', spriteId: 66, dialog: 'Xin chào.',
    quest: { title: 'Nhiệm vụ pet', targetMapId: 5, gold: 30, requiredPetId: 4, petReward: { petId: 48, level: 6 } },
    challenge: { petId: 0, level: 1 } };
  const output = join(folder, 'quest-pet.jar');
  const path = 'data/event/scene_1.mid';
  assert.ok(packJar({ npcs: [npc] }, base, output).includes('game/c.class'));
  const dir = join(folder, 'output');
  unpack(output, dir);
  const data = readFileSync(join(dir, path));
  const [start, target] = readOriginalScene(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  const [reward, duel, accept] = start.events.slice(-4);
  assert.deepEqual(reward.commands.map(({ opcode }) => opcode), [79, 4, 36, 36, 31, 31, 14]);
  assert.deepEqual(reward.commands[0].args, [1, start.id, duel.id, start.actors.at(-1).id, 4, 1]);
  assert.deepEqual(reward.commands[2].args, [1, 4]);
  assert.deepEqual(reward.commands[3].args.slice(0, 3), [0, 48, 6]);
  assert.deepEqual(duel.commands[0].args.slice(0, 3), [1, target.id, target.events.at(-1).id]);
  assert.deepEqual(duel.commands[2].args, [0, 1, 1]);
  assert.deepEqual(duel.commands[3].args, [0, 2]);
  assert.equal(duel.commands[duel.commands[4].args[1] - 1].opcode, 4);
  assert.equal(duel.commands[6].opcode, 42);
  assert.equal(duel.commands.at(-1).opcode, 14);
  assert.deepEqual(target.events.at(-1).commands[0].args, [1, start.id, accept.id]);
  assert.throws(() => packJar({ npcs: [{ ...npc, challenge: { petId: 9999, level: 1 } }] }, base, join(folder, 'invalid.jar')),
    /pet chưa đóng gói/);
}));

test('original story pets can be replaced in single fights and boss teams without changing shared data', () => temporary((folder) => {
  const single = 'data/event/scene_1.mid';
  const team = 'data/event/scene_11.mid';
  const output = join(folder, 'original-pets.jar');
  assert.deepEqual(packJar({ nativeEdits: {
    [single]: { 'pet:0:6:6:0:id': 4, 'pet:0:6:6:0:level': 9 },
    [team]: { 'pet:3:7:38:0:id': 8, 'pet:3:7:38:1:id': 9, 'pet:3:7:38:1:level': 51 },
  } }, base, output).sort(), [single, team].sort());
  const origin = join(folder, 'base'), patched = join(folder, 'patched');
  unpack(base, origin);
  unpack(output, patched);
  const rooms = (dir, path) => {
    const bytes = readFileSync(join(dir, path));
    return readOriginalScene(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  };
  const [before, ...other] = rooms(origin, single);
  before.events[6].commands[6].args = [4, 9, 1];
  assert.deepEqual(rooms(patched, single), [before, ...other]);
  const teamBefore = rooms(origin, team), teamAfter = rooms(patched, team);
  const room = teamAfter[3], beforeRoom = teamBefore[3];
  const command = room.events[7].commands[38];
  assert.deepEqual(command.textIds.map((id) => room.strings[id]), ['8,9,47,63', '52,51,52,52', '5,5,5,5']);
  const originalTextIds = beforeRoom.events[7].commands[38].textIds;
  assert.deepEqual(originalTextIds.map((id) => room.strings[id]), ['15,31,47,63', '52,52,52,52', '5,5,5,5']);
  beforeRoom.strings.push('8,9,47,63', '52,51,52,52');
  beforeRoom.events[7].commands[38].textIds = command.textIds;
  assert.deepEqual(teamAfter, teamBefore);
  assert.throws(() => packJar({ nativeEdits: { [team]: { 'pet:3:7:38:0:level': 57 } } }, base, join(folder, 'invalid.jar')), /Cấp sủng vật/);
}));

test('original NPC edits preserve room indexes, quest commands, shared dialogue and the original save namespace', () => temporary((folder) => {
  const scenePath = 'data/event/scene_1.mid';
  const dialoguePath = 'data/script/npcDialog.mid';
  const output = join(folder, 'npc-original.jar');
  const edits = {
    'npc:0:33:sprite': 66, 'npc:0:33:x': 143, 'npcTalk:0:33': 'Lời thoại riêng của Hart.',
    'npc:0:34:hidden': 1, 'npcLine:0:35:7:1': 'Lời thoại riêng trong nhiệm vụ của Dodo.',
  };
  packJar({ nativeEdits: { [scenePath]: edits } }, base, output);
  const source = join(folder, 'original'), updated = join(folder, 'updated');
  const originalFiles = unpack(base, source), updatedFiles = unpack(output, updated);
  const readScene = (folder) => {
    const bytes = readFileSync(join(folder, scenePath));
    return readOriginalScene(Uint8Array.from(bytes).buffer);
  };
  const before = readScene(source), after = readScene(updated);
  assert.deepEqual(after.slice(1), before.slice(1));
  const old = before[0], room = after[0];
  assert.deepEqual(room.actors.map(({ id }) => id), old.actors.map(({ id }) => id));
  assert.deepEqual([room.actors[33].spriteId, room.actors[33].x, room.actors[34].spriteId], [66, 143, 324]);
  assert.deepEqual(room.actors[35], old.actors[35]);
  assert.deepEqual(room.strings.slice(0, old.strings.length), old.strings);
  assert.deepEqual(room.events.map(({ commands }) => commands.map(({ opcode, args }) => [opcode, args])),
    old.events.map(({ commands }) => commands.map(({ opcode, args }) => [opcode, args])));
  const dialogue = table(updated, dialoguePath)[0];
  const originalDialogue = table(source, dialoguePath)[0];
  assert.deepEqual(dialogue.slice(0, originalDialogue.length), originalDialogue);
  assert.equal(dialogue[room.actors[33].args[2]][0], edits['npcTalk:0:33']);
  assert.equal(room.strings[room.events[7].commands[1].textIds[1]], edits['npcLine:0:35:7:1']);
  assert.equal(originalFiles['META-INF/MANIFEST.MF'], updatedFiles['META-INF/MANIFEST.MF']);
  const loader = readFileSync(join(updated, 'game/k.class'));
  assert.ok(loader.includes(Buffer.from('PK6_RMS_ACTOR')));
  assert.ok(loader.includes(Buffer.from('game/StudioNpcPositions')));
  const positionTable = readFileSync(join(updated, 'data/studio/npc-positions.mid'));
  assert.deepEqual(Array.from({ length: 6 }, (_, index) => positionTable.readInt16BE(index * 2)), [1, 1, 0, 33, 143, 79]);
  for (const invalid of [{ 'npc:0:35:hidden': 1 }, { 'npc:0:35:x': 80 }]) {
    assert.throws(() => packJar({ nativeEdits: { [scenePath]: invalid } }, base, join(folder, 'rejected.jar')), /liên kết với nhiệm vụ/);
  }
}));

test('native records change values in place and protect structural fields', () => temporary((folder) => {
  const scene = 'data/event/scene_1.mid';
  const tasks = 'data/script/mTask.mid';
  const background = 'data/script/backPic.mid';
  const riding = 'data/script/petRide.mid';
  const output = join(folder, 'native.jar');
  const edits = {
    [scene]: { '0:0:5': 'Lời thoại Studio đã sửa' },
    [tasks]: { '0:0:0': 'Tên nhiệm vụ thử' },
    [background]: { '0:0:3': 42 },
    [riding]: { '0:0:0': 2 },
  };
  const sourceHash = hash(base);
  assert.deepEqual(packJar({ nativeEdits: edits, npcs: [
    { id: 'native-test', name: 'NPC thử', spriteId: 66, mapId: 2, x: 4, y: 3, dialog: 'Chào bạn.' },
  ] }, base, output).sort(), ['META-INF/MANIFEST.MF', scene, background, tasks, riding, 'game/k.class']);
  assert.equal(hash(base), sourceHash);
  const original = join(folder, 'original');
  const patched = join(folder, 'patched');
  unpack(base, original);
  unpack(output, patched);
  for (const path of [tasks, background, riding]) {
    const expected = table(original, path);
    for (const [key, value] of Object.entries(edits[path])) {
      const [group, row, column] = key.split(':').map(Number);
      expected[group][row][column] = value;
    }
    assert.deepEqual(table(patched, path), expected);
  }
  const rooms = (dir) => {
    const bytes = readFileSync(join(dir, scene));
    return readOriginalScene(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  };
  const [before, ...othersBefore] = rooms(original);
  const [after, ...othersAfter] = rooms(patched);
  before.strings[5] = edits[scene]['0:0:5'];
  assert.deepEqual(after.strings.slice(0, before.strings.length), before.strings);
  assert.deepEqual(after.events.slice(0, before.events.length), before.events);
  assert.deepEqual(othersAfter, othersBefore);
  assert.equal(after.actors.length, before.actors.length + 1);

  const invalid = join(folder, 'rejected-native.jar');
  assert.throws(() => packJar({ nativeEdits: { [scene]: { '0:0:0': 'Tham số gốc' } } }, base, invalid), /không thuộc hội thoại/);
  assert.throws(() => packJar({ nativeEdits: { [riding]: { '0:0:4': 2 } } }, base, invalid), /Không tìm thấy trường/);
  assert.throws(() => packJar({ nativeEdits: { [background]: { '0:0:3': 300 } } }, base, invalid), /không hợp lệ/);
  assert.equal(existsSync(invalid), false);
}));

test('accepts retired Studio species IDs without altering the JAR and rejects remaining references', () => temporary((folder) => {
  const output = join(folder, 'retired-id.jar');
  assert.deepEqual(packJar({ deletedPetIds: [103] }, base, output), []);
  assert.deepEqual(readFileSync(output), readFileSync(base));
  const rejected = join(folder, 'retired-conflict.jar');
  assert.throws(() => packJar({ deletedPetIds: [0] }, base, rejected), /Mã loài tùy chỉnh đã xóa/);
  assert.throws(() => packJar({ deletedPetIds: [103],
    newGameChanges: [{ category: 'pet', petId: 103, level: 5, destination: 'party' }],
  }, base, rejected), /tham chiếu tới loài đã xóa/);
  assert.equal(existsSync(rejected), false);
}));

test('adds two custom starters with distinct sprites, native elements and a separate save namespace', () => temporary((folder) => {
  const mods = defaults();
  const portrait = readFileSync(new URL('../web/public/assets/icon.png', import.meta.url)).toString('base64');
  mods.customAssets.pet = 'data:image/png;base64,' + portrait;
  const pet = { hp: 180, atk: 80, def: 25, spd: 28, spriteId: 86, isCustom: true, wild: false, battleAssetId: 'pet' };
  mods.pets.unshift({ ...pet, id: 102, name: 'mada', element: 0 }, { ...pet, id: 101, name: 'Diepanan', element: 6 });
  mods.deletedPetIds = [103];
  mods.newGameChanges = [
    { category: 'pet', petId: 101, level: 5, destination: 'party' },
    { category: 'pet', petId: 102, level: 7, destination: 'party' },
  ];
  const output = join(folder, 'two-starters.jar');
  packJar(mods, base, output);
  const extracted = join(folder, 'patched');
  unpack(output, extracted);
  const [pets] = table(extracted, 'data/script/db.mid');
  const [names] = table(extracted, 'data/script/chs.mid');
  const [sprites] = table(extracted, 'data/script/sprite.mid');
  assert.equal(pets.length, 102);
  assert.deepEqual(pets.slice(100).map((row) => [names[row[0]][0], row[1], sprites[row[17]][1]]),
    [['Diepanan', 6, 31000], ['mada', 0, 31001]]);
  const scene = readFileSync(join(extracted, 'data/event/scene_1.mid'));
  const commands = readOriginalScene(scene.buffer.slice(scene.byteOffset, scene.byteOffset + scene.length))[0].events[3].commands;
  assert.deepEqual(commands.slice(15, 17).map(({ opcode, args }) => [opcode, args[1], args[2], args[5], args[7]]),
    [[87, 100, 5, 60, 0], [87, 101, 7, 0, 1]]);
  const manifest = readFileSync(join(extracted, 'META-INF/MANIFEST.MF'), 'utf8');
  const [key] = manifest.match(/(?<=Studio )[A-F0-9]{8}/);
  const stores = readFileSync(join(extracted, 'game/k.class'), 'latin1');
  assert.equal(stores.split(key).length - 1, 10);
  assert.doesNotMatch(stores, /(?:PK6|SK6|DP6)_RMS_/);
  const rejected = join(folder, 'too-many.jar');
  mods.newGameChanges = Array(6).fill(mods.newGameChanges[0]);
  assert.throws(() => packJar(mods, base, rejected), /tối đa 5 chỗ/);
  assert.equal(existsSync(rejected), false);
}));

test('patches only the JAR constructor for the starting balances, leaving all data files intact', () => temporary((folder) => {
  const output = join(folder, 'starting-currency.jar');
  assert.deepEqual(packJar({ newGameChanges: [
    { category: 'currency', currency: 'gold', mode: 'add', quantity: 24000 },
    { category: 'currency', currency: 'medal', mode: 'set', quantity: 70000 },
  ] }, base, output), ['game/g.class']);
  const original = unpack(base, join(folder, 'original'));
  const patched = unpack(output, join(folder, 'patched'));
  assert.deepEqual(Object.keys(patched).sort(), Object.keys(original).sort());
  assert.deepEqual(Object.keys(original).filter((path) => patched[path] !== original[path]), ['game/g.class']);
  const code = execFileSync('javap', ['-c', '-p', join(folder, 'patched/game/g.class')], { encoding: 'utf8' });
  assert.match(code, /494:\s+ldc_w\s+#\d+\s+\/\/ int 25000\s+497:\s+putfield\s+#87/);
  assert.match(code, /501:\s+ldc_w\s+#\d+\s+\/\/ int 70000\s+504:\s+putfield\s+#88/);
  assert.throws(() => packJar({ newGameChanges: [
    { category: 'currency', currency: 'gold', mode: 'add', quantity: 2147483647 },
  ] }, base, join(folder, 'invalid.jar')), /vượt giới hạn/);
}));

test('only-currency mode explicitly builds from a full export without touching its data', () => temporary((folder) => {
  const input = join(folder, 'studio.json');
  const output = join(folder, 'currency.jar');
  const original = '\uFEFF' + JSON.stringify({
    ...defaults(),
    customAssets: { draft: 'test-only-picture' },
    newGameChanges: [
      { category: 'pet', petId: 101, level: 5, destination: 'party' },
      { category: 'currency', currency: 'gold', mode: 'set', quantity: 80000 },
    ],
  });
  writeFileSync(input, original);
  const cli = fileURLToPath(new URL('./repack_jar.mjs', import.meta.url));
  assert.throws(() => execFileSync(process.execPath, [cli, input, output, base], { stdio: 'pipe' }), /customAssets/);
  assert.equal(existsSync(output), false);
  const run = execFileSync(process.execPath, [cli, '--chi-tien', input, output, base], { encoding: 'utf8' });
  assert.match(run, /game\/g\.class/);
  assert.equal(readFileSync(input, 'utf8'), original);
  const patched = join(folder, 'extracted');
  unpack(output, patched);
  const code = execFileSync('javap', ['-c', '-p', join(patched, 'game/g.class')], { encoding: 'utf8' });
  assert.match(code, /494:\s+ldc_w\s+#\d+\s+\/\/ int 80000/);
}));

test('equipment, key items, pet names and NPC dialogue keep their original table coordinates', () => temporary((folder) => {
  const mods = defaults();
  mods.items.find(({ id }) => id === 1).power = 31;
  mods.items.find(({ id }) => id === 1000).description = 'Mô tả trứng mới';
  mods.pets[0].name = 'Tên loài mới';
  const originalDialog = asset('script/npcDialog');
  const lines = originalDialog[0].slice();
  lines[0] = 'Hội thoại thử nghiệm';
  mods.editedDialogs[0] = lines;
  const output = join(folder, 'tables.jar');
  assert.deepEqual(packJar(mods, base, output), ['data/script/db.mid', 'data/script/chs.mid', 'data/script/npcDialog.mid']);
  const extracted = join(folder, 'extracted');
  unpack(output, extracted);
  const originalDb = asset('script/db');
  const text = table(extracted, 'data/script/chs.mid')[0];
  const db = table(extracted, 'data/script/db.mid');
  assert.deepEqual(text[db[5][0][2]], ['Mô tả trứng mới']);
  assert.deepEqual(text[db[0][0][0]], ['Tên loài mới']);
  originalDb[3][0][5] = 31;
  originalDb[5][0][2] = db[5][0][2];
  originalDb[0][0][0] = db[0][0][0];
  assert.deepEqual(db, originalDb);
  originalDialog[0] = lines;
  assert.deepEqual(table(extracted, 'data/script/npcDialog.mid')[0], originalDialog);
}));

test('a single map cell edit preserves all other JAR entries and map bytes', () => temporary((folder) => {
  const map = asset('map/map_0');
  map.layers[0].grid[6][7] = 1;
  const output = join(folder, 'map.jar');
  const path = 'data/map/map_0.mid';
  assert.deepEqual(packJar({ editedMaps: { 0: map } }, base, output), [path]);
  const originalFolder = join(folder, 'original');
  const patchedFolder = join(folder, 'patched');
  const originalFiles = unpack(base, originalFolder);
  const patchedFiles = unpack(output, patchedFolder);
  assert.deepEqual(Object.keys(patchedFiles).sort(), Object.keys(originalFiles).sort());
  assert.deepEqual(Object.keys(originalFiles).filter((entry) => originalFiles[entry] !== patchedFiles[entry]), [path]);
  const original = readFileSync(join(originalFolder, path));
  const patched = readFileSync(join(patchedFolder, path));
  assert.equal(patched.length, original.length);
  const changed = [...original.keys()].filter((index) => original[index] !== patched[index]);
  assert.equal(changed.length, 1);
  assert.equal(patched[changed[0]], 1);
  assert.deepEqual([...patched.subarray(changed[0] - 3, changed[0] - 1)], [7, 6]);
}));

test('wild encounter edits target a room and leave other rooms sharing the map untouched', () => temporary((folder) => {
  const path = 'data/script/petArea.mid';
  const sourceFolder = join(folder, 'original');
  const outputFolder = join(folder, 'patched');
  const output = join(folder, 'encounter.jar');
  const rooms = asset('map/encounters').filter((room) => room.mapId === 4);
  assert(rooms.length > 1);
  const { id, scene, room } = rooms[0];
  const species = [{ petId: 33, terrain: 0, minQuality: 1, maxQuality: 3 }];
  assert.deepEqual(packJar({ editedEncounters: { [id]: { enabled: true, minLevel: 12, maxLevel: 14, species } } },
    base, output), [path]);
  const beforeFiles = unpack(base, sourceFolder);
  const afterFiles = unpack(output, outputFolder);
  assert.deepEqual(Object.keys(afterFiles).filter((file) => beforeFiles[file] !== afterFiles[file]), [path]);
  const [before] = table(sourceFolder, path);
  const [after] = table(outputFolder, path);
  before[id] = [scene, room, 1, 12, 14, 33, 0, 1, 3];
  assert.deepEqual(after, before);
}));
