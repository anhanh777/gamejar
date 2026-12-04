import { createBattleAtlas, isJarImage } from './jar_image_atlas.mjs';
import { isBattleFacing, validPoseFraming } from '../web/src/services/battleAnimation.ts';
import { BATTLE_HEIGHT, validBattleDetail, validBattleHeight } from '../web/src/services/battleSpriteSheet.ts';
import { readOriginalScene } from '../web/src/services/originalData.ts';

const scenePath = 'data/event/scene_1.mid';
const spritePath = 'data/script/sprite.mid';
const atlasId = 31000;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function shorts(values) {
  const buffer = Buffer.alloc(values.length * 2);
  values.forEach((value, index) => buffer.writeInt16BE(value, index * 2));
  return buffer;
}

function replaceOnce(buffer, bytes, offset, value) {
  const signature = Buffer.from(bytes);
  const position = buffer.indexOf(signature);
  check(position >= 0 && buffer.indexOf(signature, position + 1) < 0, 'Không tìm thấy vị trí mở rộng số loài trong JAR.');
  buffer[position + offset] = value;
}

function resizeSpeciesArrays(original) {
  const result = Buffer.from(original);
  replaceOnce(result, [0x59, 0x10, 6, 0x10, 12, 0x4f, 0xb5, 0, 78], 4, 13);
  replaceOnce(result, [0x2a, 0xb4, 0, 57, 0x10, 6, 0x10, 12, 0xbc, 8, 0x53], 7, 13);
  return result;
}

function separateSaves(original, prefix) {
  const result = Buffer.from(original);
  let count = 0;
  for (let position = result.indexOf('PK6_RMS_'); position >= 0; position = result.indexOf('PK6_RMS_', position + 8)) {
    result.write(prefix, position, 'ascii');
    count++;
  }
  check(count === 10, 'Không tìm thấy đủ 10 kho lưu tiến trình gốc.');
  return result;
}

function encodeEvent(commands) {
  return Buffer.concat([shorts([commands.length]), ...commands.map(({ opcode, args, textIds }) => Buffer.concat([
    shorts([opcode]), Buffer.from([args.length + textIds.length, args.length]), shorts([...args, ...textIds]),
  ]))]);
}

function parseScene(data) {
  return readOriginalScene(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
}

function insertStarter(original, args) {
  const commands = parseScene(original)[0].events[3].commands;
  check(commands.length === 18 && commands[15].opcode === 3 && [6, 10, 14].every((index) =>
    commands[index].opcode === 41 && commands[index].args[0] === 16), 'Sự kiện chọn sủng vật gốc không đúng cấu trúc.');
  // All three branches already jump to this slot. Insert before the common ending.
  const oldEvent = encodeEvent(commands);
  const newEvent = encodeEvent([...commands.slice(0, 15), { opcode: 87, args, textIds: [] }, ...commands.slice(15)]);
  const headerSize = 2 + original.readInt16BE(0) * 2;
  const length = original.readInt16BE(2);
  const room = original.subarray(headerSize, headerSize + length);
  const position = room.indexOf(oldEvent);
  check(position >= 0 && room.indexOf(oldEvent, position + 1) === -1, 'Không xác định được vị trí sự kiện trong Thủy Mộc Thôn.');
  const start = headerSize + position;
  const result = Buffer.concat([original.subarray(0, start), newEvent, original.subarray(start + oldEvent.length)]);
  result.writeInt16BE(length + newEvent.length - oldEvent.length, 2);
  check(parseScene(result)[0].events[3].commands[15].args.every((value, index) => value === args[index]),
    'Không đọc được lệnh thêm sủng vật sau khi ghi.');
  return result;
}

function spriteFor(pet, assets, temporary) {
  const frames = [...new Set([pet.portraitAssetId ?? pet.battleAssetId, pet.battleAssetId,
    ...Object.values(pet.battleAnimations ?? {}).flatMap((animation) => animation.frames)])];
  check(frames.length <= 64 && frames.every((id) => isJarImage(assets[id])),
    'Ảnh sủng vật phải là PNG, WebP hoặc JPEG và tối đa 64 khung khác nhau.');
  const groups = { still: [frames.indexOf(pet.battleAssetId)] };
  const framing = {};
  const indices = {};
  let frameCount = 2;
  for (const name of ['idle', 'attack', 'hit']) {
    const animation = pet.battleAnimations?.[name];
    if (!animation) continue;
    check(animation.frames.length && Number.isInteger(animation.frameMs) &&
      animation.frameMs >= 30 && animation.frameMs <= 2000, 'Tốc độ hoặc số khung hình không hợp lệ.');
    const unique = [...new Set(animation.frames)];
    check(animation.framing === undefined || validPoseFraming(animation.framing), 'Hướng bộ khung không hợp lệ: ' + name);
    groups[name] = unique.map((id) => frames.indexOf(id));
    framing[name] = animation.framing;
    indices[name] = new Map(unique.map((id, index) => [id, frameCount + index]));
    frameCount += unique.length;
  }
  const height = pet.battleHeight ?? BATTLE_HEIGHT.default;
  check(validBattleHeight(height), `Kích cỡ trong trận phải từ ${BATTLE_HEIGHT.min} đến ${BATTLE_HEIGHT.max} px.`);
  const sheet = createBattleAtlas(frames.map((id) => assets[id]), groups, height, temporary, framing, pet.battleFacing, pet.battleDetail);
  return { sprite: encodeBattleSprite(sheet, pet.battleAnimations, indices, frameCount), atlas: sheet.atlas };
}

export function encodeBattleSprite(sheet, animations, indices, frameCount) {
  const pose = (name) => {
    const animation = animations?.[name];
    if (!animation) return [1, 2, 1];
    // an.B() returns the MIDlet's 66 ms update interval. Carry rounding across the sequence.
    return [animation.frames.length, ...animation.frames.flatMap((id, index) => [
      Math.max(1, Math.round((index + 1) * animation.frameMs / 66) - Math.round(index * animation.frameMs / 66)),
      indices[name].get(id),
    ])];
  };
  return shorts([
    frameCount, 5, ...Array.from({ length: frameCount }, (_, index) => [
      0, index % sheet.columns * sheet.strideX, Math.floor(index / sheet.columns) * sheet.strideY,
      index ? sheet.width : 64, index ? sheet.height : 64,
    ]).flat(),
    frameCount, 4, ...Array.from({ length: frameCount }, (_, index) =>
      [1, index, index ? -sheet.anchorX : -32, index ? -sheet.anchorY : -64, 0]).flat(),
    5, 2, ...pose('idle'), ...pose('attack'), ...pose('hit'), ...pose('idle'), ...pose('idle'),
    0, 0, 0, 0,
  ]);
}

export function addCustomStarter({ pet, starter, assets, db, textReference, read, tables, encodeDb, patches, temporary, applySkillProfile }) {
  const fields = new Set(['id', 'name', 'element', 'hp', 'atk', 'def', 'spd', 'spriteId', 'isCustom', 'wild',
    'archived', 'speciesKey', 'battleAssetId', 'portraitAssetId', 'battleAnimations', 'battleHeight', 'battleFacing', 'battleDetail',
    'skillGroup', 'starterSkillId', 'skillLevels', 'skillEffects']);
  check(Object.keys(pet).every((field) => fields.has(field)), 'Hồ sơ có thiết lập sủng vật mới chưa hỗ trợ trong JAR.');
  check(pet.battleFacing === undefined || isBattleFacing(pet.battleFacing), 'Hướng ảnh chiến đấu không hợp lệ.');
  check(pet.battleDetail === undefined || validBattleDetail(pet.battleDetail), 'Chế độ thu nhỏ ảnh chiến đấu không hợp lệ.');
  check(db[0].length === 100 && pet.element >= 6 && pet.wild === false && !pet.archived && pet.battleAssetId,
    'JAR hiện hỗ trợ một sủng vật hệ Phong hoặc hệ mới, có ảnh chiến đấu và không xuất hiện hoang dã.');
  check(Object.keys(pet.battleAnimations ?? {}).every((name) => ['idle', 'attack', 'hit'].includes(name)),
    'Bộ khung có hành động chưa hỗ trợ.');
  check(starter.destination === 'party' && Number.isInteger(starter.level) && starter.level >= 1 && starter.level <= 50,
    'Sủng vật mới cần được đặt vào đội hình khi chơi mới, cấp 1 đến 50.');
  check(typeof pet.name === 'string' && pet.name.trim(), 'Sủng vật mới cần có tên.');

  const nativeId = db[0].length;
  const sprites = tables(spritePath)[0];
  const spriteId = sprites.length;
  const row = [...db[0][98]];
  row[0] = textReference(pet.name, 'Tên sủng vật mới');
  row[17] = spriteId;
  const skillId = applySkillProfile(pet, row);
  for (const [stat, index, divisor] of [['hp', 5, 1], ['atk', 8, 1], ['def', 11, 10], ['spd', 14, 10]]) {
    const growth = (level) => Math.floor(row[index + 1] * level / divisor) + row[index + 2];
    row[index] = pet[stat] - growth(starter.level);
    check(Number.isInteger(pet[stat]) && row[index] + growth(1) > 0 && row[index] + growth(50) <= 26213,
      `Chỉ số ${stat} không hợp lệ trong phạm vi cấp của JAR.`);
  }
  db[0].push(row);
  sprites.push([spriteId, atlasId]);
  const art = spriteFor(pet, assets, temporary);
  patches.set(spritePath, encodeDb([sprites]));
  patches.set(`data/spr/spr_${spriteId}_all(r)`, art.sprite);
  patches.set(`data/img/img_${atlasId}.mid`, art.atlas);
  patches.set(scenePath, insertStarter(read(scenePath), [0, nativeId, starter.level, 3, 2, skillId, db[1][skillId][5], 0]));
  patches.set('game/g.class', resizeSpeciesArrays(patches.get('game/g.class') ?? read('game/g.class')));
}

export function isolateStudioJar(read, patches, skillCatalog) {
  patches.set('game/k.class', separateSaves(read('game/k.class'), skillCatalog ? 'SK6_RMS_' : 'DP6_RMS_'));
  const manifestPath = 'META-INF/MANIFEST.MF';
  const manifest = read(manifestPath).toString('utf8');
  const title = skillCatalog ? 'Vuong Quoc Sung Vat - Studio Skills' : 'Vuong Quoc Sung Vat - Studio Mod';
  const updatedManifest = manifest.replace(/^MIDlet-Name:[^\r\n]*/m, `MIDlet-Name: ${title}`)
    .replace(/^MIDlet-1:[^,]+,/m, `MIDlet-1: ${title},`);
  check(updatedManifest.includes(`MIDlet-Name: ${title}`) && updatedManifest.includes(`MIDlet-1: ${title},`),
    'Không tìm thấy tên ứng dụng để cài riêng bản mod.');
  patches.set(manifestPath, Buffer.from(updatedManifest));
}
