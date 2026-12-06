import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { extractDefaultItems, extractDefaultPets } from '../web/src/services/gameData.ts';
import { readStudioJson } from '../web/src/services/studioJson.ts';
import { readOriginalTable } from '../web/src/services/originalData.ts';
import { isEncounterEdits } from '../web/src/services/mapEncounters.ts';
import { initialJarBalances, patchStartingCurrency } from './jar_starting_currency.mjs';
import { addCustomSpecies, isolateStudioJar } from './jar_custom_starter.mjs';
import { patchSkillRuntime, planSkillCatalog } from './jar_skill_catalog.mjs';
import { addSkillArtwork } from './jar_skill_artwork.mjs';
import { addMountArtwork, patchMountRuntime } from './jar_mount_artwork.mjs';
import { isJarImage } from './jar_image_atlas.mjs';
import { createNativeNpcContext, patchSceneEdits, patchStudioScenes } from './jar_studio_scenes.mjs';
import { isNativeEdits, isNativeScene, nativeColumnIsEditable, nativeEditFormat } from '../web/src/services/nativeEdits.ts';
import { parseNativeNpcKey } from '../web/src/services/nativeNpcs.ts';
import { isMountProfiles } from '../web/src/services/mountProfiles.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const baseDigest = 'f6d92a8325234095afd98353f79446e03832c85122f406a6bd61ff676e6474d4';
const itemTables = [
  { table: 3, firstId: 1, powerColumn: 5 },
  { table: 4, firstId: 19, powerColumn: 6 },
  { table: 5, firstId: 1000 },
];
const currencies = ['gold', 'medal', 'unavailable'];
const dbPath = 'data/script/db.mid';
const textPath = 'data/script/chs.mid';
const dialogPath = 'data/script/npcDialog.mid';

function fail(message) {
  throw new Error(message);
}

function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label + ' phải là đối tượng JSON.');
  return value;
}

function integer(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) fail(`${label} phải là số nguyên từ ${min} đến ${max}.`);
  return value;
}

function text(value, label) {
  if (typeof value !== 'string' || value.length > 32767) fail(label + ' phải là chuỗi tối đa 32767 ký tự UTF-16.');
  return value;
}

class Writer {
  chunks = [];
  byte(value) { this.chunks.push(Buffer.from([value])); }
  short(value) {
    const bytes = Buffer.alloc(2);
    bytes.writeInt16BE(value);
    this.chunks.push(bytes);
  }
  bytes(value) { this.chunks.push(value); }
  finish() { return Buffer.concat(this.chunks); }
}

function encodeStrings(rows) {
  const writer = new Writer();
  writer.short(rows.length);
  for (const row of rows) {
    writer.short(row.length);
    for (const value of row) {
      writer.byte(Math.min(value.length, 255));
      if (value.length >= 255) writer.short(value.length);
      for (let index = 0; index < value.length; index++) writer.short((value.charCodeAt(index) << 16) >> 16);
    }
  }
  return writer.finish();
}

function encodeDb(tables, byteValues = false) {
  const writer = new Writer();
  for (const table of tables) {
    writer.short(table.length);
    for (const row of table) {
      writer.short(row.length);
      for (const value of row) {
        if (byteValues) writer.byte(value);
        else writer.short(value);
      }
    }
  }
  return writer.finish();
}

function matchRecords(input, defaults, label) {
  if (input === undefined) return [];
  if (!Array.isArray(input)) fail(label + ' phải là một danh sách.');
  const originals = new Map(defaults.map((entry) => [entry.id, entry]));
  const seen = new Set();
  const pairs = input.map((entry) => {
    record(entry, label);
    if (seen.has(entry.id)) fail(`${label} trùng mã #${entry.id}.`);
    seen.add(entry.id);
    const original = originals.get(entry.id);
    if (!original || entry.isCustom) fail(`${label} #${entry.id} là bản ghi mới. Hiện chỉ hỗ trợ sửa bản ghi gốc.`);
    return { entry, original };
  });
  const deleted = defaults.find((entry) => !seen.has(entry.id));
  if (deleted) fail(`${label} thiếu mã gốc #${deleted.id}. Hiện chưa hỗ trợ xóa hay gửi danh sách thiếu bản ghi.`);
  return pairs;
}

function differences(entry, original, allowed, label) {
  const changes = [];
  for (const [field, value] of Object.entries(entry)) {
    if (isDeepStrictEqual(value, original[field])) continue;
    if (!allowed.includes(field)) fail(`${label} chưa hỗ trợ thay đổi trường ${field}.`);
    changes.push(field);
  }
  return changes;
}

function patchMap(raw, before, after, tileLimit) {
  const label = 'Map #' + before.id;
  record(after, label);
  for (const key of ['id', 'version', 'width', 'height', 'tilesetId', 'tileSize']) {
    if (after[key] !== before[key]) fail(`${label} chưa hỗ trợ đổi ${key}.`);
  }
  differences(after, before, ['layers'], label);
  if (!Array.isArray(after.layers) || after.layers.length !== before.layers.length) fail(label + ' đã thay đổi số lớp.');
  const { version, width, height } = before;
  const coordSize = version === 1 ? 1 : 2;
  const recordSize = coordSize * 2 + 2;
  const headerSize = 4 + coordSize * 2;
  const count = raw.readInt8(headerSize - 1);
  const readCoord = (buffer, position) => coordSize === 1 ? buffer.readInt8(position) : buffer.readInt16BE(position);
  if (raw[0] !== version || raw.readInt8(1) !== before.tilesetId || readCoord(raw, 2) !== width ||
    readCoord(raw, 2 + coordSize) !== height || raw.readInt8(headerSize - 2) !== before.tileSize ||
    count !== before.layers.length) fail(label + ' không khớp với dữ liệu gốc.');
  const writer = new Writer();
  writer.bytes(raw.subarray(0, headerSize));
  let offset = headerSize;
  for (let index = 0; index < count; index++) {
    const layerId = raw.readInt8(offset);
    const type = raw.readInt8(offset + 1);
    const entries = raw.readInt16BE(offset + 2);
    const end = offset + 4 + entries * recordSize;
    const previous = before.layers[layerId];
    const updated = after.layers[layerId];
    if (entries < 0 || end > raw.length - 1 || previous?.type !== type) fail(label + ' có lớp không hợp lệ.');
    if (isDeepStrictEqual(previous, updated)) {
      writer.bytes(raw.subarray(offset, end));
    } else {
      if (!previous?.grid || !updated?.grid || (type !== 0 && type !== 1)) fail(label + ' chưa hỗ trợ sửa lớp đối tượng.');
      differences(updated, previous, ['grid'], `${label}, lớp ${layerId}`);
      if (updated.grid.length !== height || updated.grid.some((row) => !Array.isArray(row) || row.length !== width)) {
        fail(label + ' có kích thước lưới không hợp lệ.');
      }
      const data = Buffer.from(raw.subarray(offset + 4, end));
      const cells = new Map();
      for (let pos = 0; pos < data.length; pos += recordSize) {
        const x = readCoord(data, pos);
        const y = readCoord(data, pos + coordSize);
        if (x >= 0 && x < width && y >= 0 && y < height) cells.set(y * width + x, pos + coordSize * 2);
      }
      const inserted = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const next = updated.grid[y][x];
          if (next === previous.grid[y][x]) continue;
          const at = `${label}, ô (${x}, ${y})`;
          integer(next, 0, type === 0 ? 2 : Math.min(32767, tileLimit - 1), at);
          const position = cells.get(y * width + x);
          const oldValue = position === undefined ? -1 : type === 0
            ? data.readUInt16BE(position) & 0x0fff
            : data.readInt16BE(position);
          if (oldValue !== previous.grid[y][x]) fail(at + ' không khớp với dữ liệu gốc.');
          if (position !== undefined) {
            const flags = type === 0 ? data.readUInt16BE(position) & 0xf000 : 0;
            data.writeUInt16BE(flags | next, position);
          } else {
            const entry = Buffer.alloc(recordSize);
            if (coordSize === 1) {
              entry.writeInt8(x);
              entry.writeInt8(y, coordSize);
            } else {
              entry.writeInt16BE(x);
              entry.writeInt16BE(y, coordSize);
            }
            entry.writeInt16BE(next, coordSize * 2);
            inserted.push(entry);
          }
        }
      }
      writer.bytes(raw.subarray(offset, offset + 2));
      writer.short(integer(entries + inserted.length, 0, 32767, label + ' số ô'));
      writer.bytes(data);
      for (const entry of inserted) writer.bytes(entry);
    }
    offset = end;
  }
  if (offset !== raw.length - 1 || raw[offset] !== 0xff) fail(label + ' có cấu trúc kết thúc chưa hỗ trợ.');
  writer.bytes(raw.subarray(offset));
  return writer.finish();
}

function planPatches(mods, read, temporary) {
  record(mods, 'Gói mod');
  const allowed = ['itemSchema', 'items', 'pets', 'portals', 'npcs', 'editedMaps', 'editedDialogs', 'customAssets',
    'skillArtwork', 'elements', 'skills', 'nextPetId', 'deletedPetIds', 'newGameChanges', 'editedEncounters', 'nativeEdits', 'mountProfiles'];
  const extra = Object.keys(mods).find((key) => !allowed.includes(key));
  if (extra) fail('Gói mod có trường chưa hỗ trợ: ' + extra);
  if (mods.mountProfiles !== undefined && !isMountProfiles(mods.mountProfiles)) fail('Hồ sơ thú cưỡi Studio không hợp lệ.');
  if (mods.itemSchema !== undefined && mods.itemSchema !== 2) fail('Cần xuất lại gói từ Studio dùng itemSchema 2.');
  if (mods.items !== undefined && mods.itemSchema !== 2) fail('Danh sách vật phẩm cần itemSchema 2 để xác định mã gốc.');
  if (mods.newGameChanges !== undefined && !Array.isArray(mods.newGameChanges)) fail('Cấu hình Khi chơi mới phải là một danh sách.');
  const customPets = Array.isArray(mods.pets) ? mods.pets.filter((entry) => entry?.isCustom) : [];
  const starters = (mods.newGameChanges ?? []).filter((change) => change?.category === 'pet');
  const encounters = mods.editedEncounters ?? {};
  if (!isEncounterEdits(encounters)) fail('Cấu hình gặp hoang dã không hợp lệ.');
  const assets = record(mods.customAssets ?? {}, 'customAssets');
  if (Object.values(assets).some((asset) => !isJarImage(asset))) fail('customAssets chứa ảnh không đúng định dạng.');
  const patches = new Map();
  const tables = (file) => {
    const data = read(file);
    return readOriginalTable(file, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  };
  const strings = tables(textPath)[0];
  const chs = strings.map((row) => row.join(''));
  const db = tables(dbPath);
  const textReference = (value, label) => {
    text(value, label);
    integer(strings.length + 1, 0, 32767, 'Số mục văn bản');
    return strings.push([value]) - 1;
  };
  const originalItems = extractDefaultItems({ db, chs });
  const originalPets = extractDefaultPets({ db, chs });
  if (mods.deletedPetIds !== undefined && !Array.isArray(mods.deletedPetIds)) {
    fail('deletedPetIds phải là danh sách mã loài tùy chỉnh đã xóa.');
  }
  // Studio retains retired IDs to avoid reusing them. The native JAR has no entries for those species.
  const deletedPets = new Set((mods.deletedPetIds ?? []).map((id) =>
    integer(id, originalPets.length, Number.MAX_SAFE_INTEGER, 'Mã loài tùy chỉnh đã xóa')));
  if (customPets.some((entry) => deletedPets.has(entry.id)) || starters.some((entry) => deletedPets.has(entry.petId))
    || Object.values(encounters).some((config) => config.enabled && config.species.some((entry) => deletedPets.has(entry.petId)))) {
    fail('Gói mod vẫn tham chiếu tới loài đã xóa. Kiểm tra danh mục, đội hình khi chơi mới và phòng hoang dã.');
  }
  const customIds = new Set(customPets.map((entry) => entry.id));
  if (customIds.size !== customPets.length) fail('Sủng vật tùy chỉnh trùng mã.');
  if (originalPets.length + customPets.length > 127) fail('Danh mục JAR chỉ chứa được tối đa 127 loài.');
  const customStarters = starters.filter((entry) => customIds.has(entry.petId));
  if (customStarters.length > 5) fail('Đội hình đầu game còn tối đa 5 chỗ ngoài sủng vật được chọn trong cốt truyện.');
  for (const entry of customStarters) {
    if (entry.destination !== 'party') fail('Sủng vật tùy chỉnh khi chơi mới cần được thêm vào đội hình.');
    integer(entry.level, 1, 50, 'Cấp sủng vật khi chơi mới');
  }
  const startingIds = new Set(customStarters.map((entry) => entry.petId));
  const wildIds = new Set(Object.values(encounters).flatMap((config) =>
    config.enabled ? config.species.map((entry) => entry.petId) : []));
  const species = customPets.toSorted((first, second) => first.id - second.id);
  for (const entry of species) {
    integer(entry.id, originalPets.length, 32767, 'Mã sủng vật Studio');
    if (!startingIds.has(entry.id) && !wildIds.has(entry.id)) {
      fail('Sủng vật #' + entry.id + ' ' + entry.name + ' cần được gán vào đội hình khi chơi mới hoặc một phòng hoang dã.');
    }
  }
  const start = initialJarBalances((mods.newGameChanges ?? []).filter((change) => !customStarters.includes(change)));
  if (start) patches.set('game/g.class', patchStartingCurrency(read('game/g.class'), start));
  const originalDb = encodeDb(db);
  const originalTextCount = strings.length;
  const skillCatalog = planSkillCatalog({ mods, db, tables, textReference, patches });

  for (const { entry, original } of matchRecords(mods.items, originalItems, 'Vật phẩm')) {
    const label = 'Vật phẩm #' + entry.id;
    const changes = differences(entry, { ...original, isCustom: false }, ['name', 'description', 'price', 'power', 'currency', 'iconIdx'], label);
    const location = itemTables.find(({ table, firstId }) => entry.id >= firstId && entry.id < firstId + db[table].length);
    const row = db[location.table][entry.id - location.firstId];
    for (const field of changes) {
      if (field === 'name' || field === 'description') {
        if (field === 'name' && !text(entry.name, label + ' tên').trim()) fail(label + ' cần tên.');
        row[field === 'name' ? 0 : 2] = textReference(entry[field], `${label} ${field}`);
      } else if (field === 'iconIdx') {
        row[1] = integer(entry.iconIdx, 0, 55, label + ' biểu tượng gốc');
      } else {
        const column = { price: 3, currency: 4, power: location.powerColumn }[field];
        if (column === undefined || column >= row.length) fail(`${label} không có trường ${field} trong bảng JAR.`);
        row[column] = integer(field === 'currency' ? currencies.indexOf(entry[field]) : entry[field],
          0, field === 'currency' ? currencies.length - 1 : 32767, `${label} ${field}`);
      }
    }
  }
  for (const { entry, original } of matchRecords(Array.isArray(mods.pets) ? mods.pets.filter((entry) => !entry?.isCustom) : mods.pets,
    originalPets, 'Sủng vật')) {
    const label = 'Sủng vật #' + entry.id;
    const fields = differences(entry, { ...original, isCustom: false, archived: false, wild: true },
      ['name', 'element', 'hp', 'atk', 'def', 'spd', 'skillGroup', 'starterSkillId', 'skillLevels', 'skillEffects'], label);
    const row = db[0][entry.id];
    if (fields.includes('name')) {
      if (!text(entry.name, label + ' tên').trim()) fail(label + ' cần tên.');
      row[0] = textReference(entry.name, label + ' tên');
    }
    // Studio stores display values for the original roster. Apply the edit as a
    // delta to the native base so the level-growth coefficients stay intact.
    for (const [stat, index, divisor] of [['hp', 5, 1], ['atk', 8, 1], ['def', 11, 10], ['spd', 14, 10]]) {
      if (!fields.includes(stat)) continue;
      const amount = integer(entry[stat], stat === 'hp' ? 1 : 0, 32767, label + ' ' + stat);
      const base = row[index] + amount - original[stat];
      const growth = (level) => Math.trunc(row[index + 1] * level / divisor) + row[index + 2];
      integer(base, -32768, 32767, label + ' ' + stat);
      for (const level of [1, 50]) integer(base + growth(level), 1, 26213, label + ' ' + stat + ' ở cấp ' + level);
      row[index] = base;
    }
    skillCatalog.applyProfile(entry, row);
  }
  const nativePetIds = species.length
    ? addCustomSpecies({
      species, starters: customStarters, wildIds, assets, db, textReference,
      read, tables, encodeDb, patches, temporary, applySkillProfile: skillCatalog.applyProfile,
    })
    : new Map();
  if (Object.keys(encounters).length) {
    const path = 'data/script/petArea.mid';
    const [areas] = tables(path);
    const rooms = JSON.parse(readFileSync(join(root, 'web/public/assets/map/encounters.json'), 'utf8'));
    const validRooms = new Set(rooms.map((room) => room.id));
    for (const [key, config] of Object.entries(encounters)) {
      const id = Number(key);
      if (!validRooms.has(id) || !areas[id]) fail('Không tìm thấy phòng JAR #' + id);
      const [scene, room] = areas[id];
      const entries = config.species.flatMap(({ petId, terrain, minQuality, maxQuality }) => {
        const nativeId = nativePetIds.get(petId) ?? (petId < originalPets.length ? petId : -1);
        if (config.enabled && nativeId === -1) fail('Phòng #' + id + ' tham chiếu tới pet chưa đóng gói #' + petId);
        return [nativeId, terrain, minQuality, maxQuality];
      });
      areas[id] = config.enabled ? [scene, room, config.species.length, config.minLevel, config.maxLevel, ...entries]
        : [scene, room, -1];
    }
    const updated = encodeDb([areas]);
    if (!updated.equals(read(path))) patches.set(path, updated);
  }
  const updatedDb = encodeDb(db);
  if (!updatedDb.equals(originalDb)) patches.set(dbPath, updatedDb);
  if (strings.length !== originalTextCount) patches.set(textPath, encodeStrings(strings));
  const hasArtwork = addSkillArtwork(mods, skillCatalog, db, nativePetIds, patches, temporary);
  const customMounts = addMountArtwork(mods, read, encodeDb, patches, temporary);
  const resolvePet = (id) => {
    if (!Number.isInteger(id) || id < 0) return;
    const nativeId = nativePetIds.get(id) ?? (id < originalPets.length ? id : undefined);
    if (nativeId === undefined) return;
    const pet = mods.pets?.find((entry) => entry.id === id) ?? originalPets[id];
    if (pet) return { id: nativeId, name: pet.name };
  };
  const nativeEdits = mods.nativeEdits ?? {};
  if (!isNativeEdits(nativeEdits)) fail('Bản sửa dữ liệu JAR không hợp lệ.');
  const loadEditedMap = (id) => mods.editedMaps?.[id] ??
    JSON.parse(readFileSync(join(root, 'web/public/assets/map', `map_${id}.json`), 'utf8'));
  const npcContext = Object.values(nativeEdits).some((edits) => Object.keys(edits).some(parseNativeNpcKey))
    ? createNativeNpcContext(read, loadEditedMap, mods) : undefined;
  for (const [path, edits] of Object.entries(nativeEdits)) {
    if (!Object.keys(edits).length) continue;
    const source = patches.get(path) ?? read(path);
    if (isNativeScene(path)) {
      const output = patchSceneEdits(path, source, edits, resolvePet, npcContext);
      if (!output.equals(source)) patches.set(path, output);
      continue;
    }
    const original = readOriginalTable(path, source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength));
    const format = nativeEditFormat(path);
    const encode = (data) => format === 'text' ? encodeStrings(data[0]) : encodeDb(data, format === 'byte');
    if (!encode(original).equals(source)) fail('Không thể bảo toàn bảng gốc ' + path + '.');
    for (const [key, value] of Object.entries(edits)) {
      const [table, row, column] = key.split(':').map(Number);
      if (!nativeColumnIsEditable(path, column, original[table]?.[row] ?? [])) {
        fail('Không tìm thấy trường có thể sửa ' + key + ' trong ' + path + '.');
      }
      original[table][row][column] = value;
    }
    const output = encode(original);
    if (!output.equals(source)) patches.set(path, output);
  }
  const hasScenes = patchStudioScenes({
    mods, read, patches,
    loadMap: loadEditedMap,
    nativeSpriteIds: mods.npcs?.length ? new Set(tables('data/script/sprite.mid')[0].map(([id]) => id)) : new Set(),
    dialogs: () => tables(dialogPath)[0].map((lines, id) => mods.editedDialogs?.[id] ?? lines),
    resolvePet,
  });
  if (mods.npcs?.some(({ quest }) => quest && (quest.requiredPetId !== undefined || quest.petReward))) {
    const file = join(temporary, 'quest-events.class');
    writeFileSync(file, read('game/c.class'));
    const asm = ['asm', 'asm.tree'].flatMap((name) =>
      ['--add-exports', `java.base/jdk.internal.org.objectweb.${name}=ALL-UNNAMED`]);
    execFileSync('java', [...asm, join(root, 'tools', 'PatchStudioQuest.java'), file]);
    patches.set('game/c.class', readFileSync(file));
  }
  const expandedRoster = species.length > 1 || species.some((entry) => entry.element < 6);
  if (skillCatalog.active || hasArtwork || expandedRoster) patchSkillRuntime(read, patches, temporary, hasArtwork);
  if (species.length || skillCatalog.active || hasScenes) {
    // An older mod save may refer to different species or have a shorter bestiary.
    const rosterKey = expandedRoster || hasScenes ? createHash('sha256')
      .update(JSON.stringify(species.map(({ id, speciesKey, name }) => [id, speciesKey ?? name])))
      .update(hasScenes ? JSON.stringify(['studio-scenes-v1', mods.npcs ?? [], mods.portals ?? []]) : '')
      .digest('hex').slice(0, 8).toUpperCase() : undefined;
    isolateStudioJar(read, patches, skillCatalog.active, rosterKey);
  }

  if (npcContext?.positions.size) {
    const folder = join(temporary, 'npc-positions');
    mkdirSync(folder);
    const loader = join(folder, 'k.class');
    writeFileSync(loader, patches.get('game/k.class') ?? read('game/k.class'));
    const asm = ['asm', 'asm.tree'].flatMap((name) =>
      ['--add-exports', `java.base/jdk.internal.org.objectweb.${name}=ALL-UNNAMED`]);
    execFileSync('java', [...asm, join(root, 'tools/PatchStudioNpcPositions.java'), loader]);
    execFileSync('javac', ['--release', '8', '-Xlint:-options', '-d', folder, join(root, 'tools/StudioNpcPositions.java')]);
    patches.set('game/k.class', readFileSync(loader));
    patches.set('game/StudioNpcPositions.class', readFileSync(join(folder, 'game/StudioNpcPositions.class')));
    const records = new Writer();
    records.short(integer(npcContext.positions.size, 1, 32767, 'Số vị trí NPC'));
    for (const record of npcContext.positions.values()) record.forEach((value) => records.short(value));
    patches.set('data/studio/npc-positions.mid', records.finish());
  }

  const dialogEdits = record(mods.editedDialogs ?? {}, 'Hội thoại');
  if (Object.keys(dialogEdits).length || npcContext?.fallbackDialogs.length) {
    const source = patches.get(dialogPath) ?? read(dialogPath);
    const dialog = readOriginalTable(dialogPath, source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength))[0];
    let changed = false;
    for (const [key, lines] of Object.entries(dialogEdits)) {
      const id = integer(Number(key), 0, dialog.length - 1, 'Mã hội thoại');
      if (String(id) !== key || !Array.isArray(lines) || lines.length !== dialog[id].length) {
        fail(`Hội thoại #${key} phải giữ số dòng gốc.`);
      }
      for (const line of lines) text(line, 'Hội thoại #' + id);
      if (!isDeepStrictEqual(lines, dialog[id])) {
        dialog[id] = lines;
        changed = true;
      }
    }
    if (npcContext?.fallbackDialogs.length) dialog.push(...npcContext.fallbackDialogs);
    if (changed || npcContext?.fallbackDialogs.length) patches.set(dialogPath, encodeStrings(dialog));
  }

  for (const [key, map] of Object.entries(record(mods.editedMaps ?? {}, 'Bản đồ'))) {
    if (!/^(0|[1-9][0-9]*)$/.test(key)) fail('Mã bản đồ không hợp lệ: ' + key);
    const mapPath = `data/map/map_${key}.mid`;
    const jsonPath = join(root, 'web/public/assets/map', `map_${key}.json`);
    if (!existsSync(jsonPath)) fail('Không có bản đồ gốc #' + key);
    const before = JSON.parse(readFileSync(jsonPath, 'utf8'));
    if (isDeepStrictEqual(map, before)) continue;
    const tiles = JSON.parse(readFileSync(join(root, 'web/public/assets/mod', `mod_${before.tilesetId}.json`), 'utf8'));
    patches.set(mapPath, patchMap(read(mapPath), before, map, tiles.length));
  }
  if (customMounts) patchMountRuntime(read, patches, temporary);
  return patches;
}

export function packJar(mods, source, output) {
  source = resolve(source);
  output = resolve(output);
  if (existsSync(output)) fail('Tệp đầu ra đã tồn tại. Chọn tên JAR mới: ' + output);
  const original = readFileSync(source);
  const digest = createHash('sha256').update(original).digest('hex');
  if (digest !== baseDigest) fail('JAR đầu vào không khớp vqsv-6.jar gốc mà Studio đang dùng.');
  const temporary = mkdtempSync(join(tmpdir(), 'vqsv-repack-'));
  try {
    const patched = join(temporary, 'patched.jar');
    writeFileSync(patched, original);
    const read = (file) => {
      execFileSync('jar', ['xf', patched, file], { cwd: temporary });
      return readFileSync(join(temporary, file));
    };
    const patches = planPatches(mods, read, temporary);
    const entries = () => execFileSync('jar', ['tf', patched], { encoding: 'utf8' })
      .split(/\r?\n/).filter((entry) => entry && !entry.endsWith('/')).sort();
    const expectedEntries = patches.size ? [...new Set([...entries(), ...patches.keys()])].sort() : [];
    const manifest = patches.size ? (patches.get('META-INF/MANIFEST.MF') ?? read('META-INF/MANIFEST.MF')) : undefined;
    for (const [file, data] of patches) {
      const target = join(temporary, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data);
    }
    if (patches.size) {
      const update = patches.has('META-INF/MANIFEST.MF') ? 'ufM' : 'uf';
      execFileSync('jar', [update, patched, ...patches.keys()], { cwd: temporary });
      if (!isDeepStrictEqual(entries(), expectedEntries)) fail('JAR mới bị thay đổi danh sách tệp ngoài dự kiến.');
      const check = join(temporary, 'verify');
      mkdirSync(check);
      const expected = new Map(patches);
      expected.set('META-INF/MANIFEST.MF', manifest);
      execFileSync('jar', ['xf', patched, ...expected.keys()], { cwd: check });
      for (const [file, contents] of expected) {
        if (!readFileSync(join(check, file)).equals(contents)) fail('Kiểm tra lại JAR thất bại ở ' + file);
      }
    }
    copyFileSync(patched, output, constants.COPYFILE_EXCL);
    return [...patches.keys()];
  } finally {
    if (dirname(temporary) === resolve(tmpdir())) rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    const flags = args.filter((arg) => arg.startsWith('--'));
    const [input, requestedOutput, source = join(root, 'vqsv-6.jar'), extra] = args.filter((arg) => !arg.startsWith('--'));
    if (!input || extra || flags.some((flag) => !['--chi-tien', '--tu-dat-ten'].includes(flag))) {
      fail('Cách dùng: node tools/repack_jar.mjs [--chi-tien] [--tu-dat-ten] <gói-mod.json> [JAR-mới] [JAR-gốc]');
    }
    const onlyCurrency = flags.includes('--chi-tien');
    const autoName = flags.includes('--tu-dat-ten');
    let output = requestedOutput ?? join(root, onlyCurrency ? 'vqsv-modded-tien.jar' : 'vqsv-modded.jar');
    if (autoName && !requestedOutput) {
      let index = 1;
      do {
        const number = String(index++).padStart(2, '0');
        output = join(root, `vqsv-build-${number}${onlyCurrency ? '-tien' : ''}.jar`);
      } while (existsSync(output));
    }

    const original = await readStudioJson(createReadStream(input, { encoding: 'utf8' }));
    let mods = original;
    if (onlyCurrency) {
      record(original, 'Gói mod');
      if (!Array.isArray(original.newGameChanges)) fail('Gói JSON chưa có cấu hình tiền khởi đầu.');
      const currency = original.newGameChanges.filter((change) => change?.category === 'currency');
      if (!currency.length) fail('Gói JSON chưa có thay đổi vàng hoặc huy chương khởi đầu.');
      mods = { newGameChanges: currency };
      console.log('Chế độ chỉ tiền: chỉ áp dụng vàng và huy chương khi chơi mới.');
    }
    const changed = packJar(mods, resolve(source), resolve(output));
    if (mods.mountProfiles?.length) console.log('JAR áp dụng bộ khung thú gốc và thêm các thú tự tạo đã đặt cách nhận trong tab Mod.');
    console.log(changed.length ? 'Đã ghi: ' + changed.join(', ') : 'Gói không có chỉnh sửa. Đã sao chép nguyên JAR gốc.');
    if (changed.length) console.log('Đã kiểm tra danh sách tệp, manifest và các tệp đã ghi.');
    console.log('JAR mới: ' + resolve(output));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
