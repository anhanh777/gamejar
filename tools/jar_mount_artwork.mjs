import { createAtlases, isJarImage } from './jar_image_atlas.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readOriginalScene, readOriginalTable } from '../web/src/services/originalData.ts';
import { MAX_CUSTOM_JAR_MOUNTS, MOUNT_DIRECTIONS, MOUNT_FRAME_SIZE, MOUNT_POSES, MOUNT_TICK_MS,
  mountFrameIds, mountRoomKey, mountRoomOffsets, mountSequence, originalMounts } from '../web/src/services/mountProfiles.ts';

const spriteTablePath = 'data/script/sprite.mid';
const columns = 4;
const originalGroundSprite = 'data/spr/spr_1_all(r)';
const menuSize = 36;
const toolsDir = fileURLToPath(new URL('./', import.meta.url));

export function patchMountRuntime(read, patches, temporary) {
  const folder = join(temporary, 'mount-runtime');
  mkdirSync(join(folder, 'game'), { recursive: true });
  const classes = ['game/g.class', 'game/h.class', 'game/k.class'];
  for (const path of classes) writeFileSync(join(folder, path), patches.get(path) ?? read(path));
  execFileSync('javac', ['--release', '8', '-Xlint:-options', '-d', folder, join(toolsDir, 'StudioMounts.java')]);
  const exports = ['--add-exports=java.base/jdk.internal.org.objectweb.asm=ALL-UNNAMED',
    '--add-exports=java.base/jdk.internal.org.objectweb.asm.tree=ALL-UNNAMED'];
  execFileSync('java', [...exports, join(toolsDir, 'PatchStudioMounts.java'), folder]);
  for (const path of [...classes, 'game/StudioMounts.class']) patches.set(path, readFileSync(join(folder, path)));
}

export function addMountArtwork(mods, read, encodeDb, patches, temporary) {
  const assets = mods.customAssets ?? {};
  function artwork(frame) {
    if (!Object.hasOwn(assets, frame) || !isJarImage(assets[frame])) throw new Error('Thiếu ảnh thú cưỡi: ' + frame);
    return assets[frame];
  }
  const groups = originalMounts.flatMap(({ id, rideSprite }) => {
    const profile = mods.mountProfiles?.find((entry) => entry.id === id);
    const sequences = MOUNT_POSES.flatMap((action) => MOUNT_DIRECTIONS.map((direction) => profile?.animations?.[action]?.[direction]));
    const frameIds = [...new Set(sequences.flatMap((sequence) => sequence?.frames ?? []))];
    if (!frameIds.length) return [];
    const images = frameIds.map(artwork);
    return [{ rideSprite, sequences, frameIds, images, size: MOUNT_FRAME_SIZE, columns, anchor: 'feet' }];
  });
  const custom = (mods.mountProfiles ?? []).filter((profile) => profile.acquisition);
  if (custom.length > MAX_CUSTOM_JAR_MOUNTS) throw new Error('Gói JAR có quá nhiều thú cưỡi tự tạo.');
  if (!groups.length && !custom.length) return false;
  if (custom.some((profile) => profile.rideRooms !== undefined)) {
    const ridePath = 'data/script/petRide.mid';
    const [permissions] = readOriginalTable(ridePath, Uint8Array.from(read(ridePath)).buffer);
    const scenes = new Set(custom.flatMap(({ rideRooms }) => (rideRooms ?? []).map(({ scene }) => scene)));
    const roomKeys = new Set();
    for (const scene of scenes) {
      let source;
      try {
        source = read('data/event/scene_' + scene + '.mid');
      } catch (error) {
        if (error.code === 'ENOENT') throw new Error('JAR gốc không có cảnh #' + scene + ' cho quyền cưỡi.');
        throw error;
      }
      for (const { id } of readOriginalScene(Uint8Array.from(source).buffer)) {
        if (permissions[mountRoomOffsets[scene] + id] !== undefined) roomKeys.add(mountRoomKey({ scene, room: id }));
      }
    }
    const rules = custom.map(({ name, rideRooms }) => {
      if (!rideRooms) return [-1];
      return rideRooms.map((entry) => {
        const key = mountRoomKey(entry);
        if (!roomKeys.has(key)) throw new Error('Phòng JAR không tồn tại cho thú cưỡi ' + name + ': ' + entry.scene + '/' + entry.room);
        return key;
      });
    });
    patches.set('data/studio/mount-rooms.mid', Buffer.concat([
      Buffer.from([rules.length]), ...rules.map((keys) => shorts([keys.length, ...keys])),
    ]));
  }
  const authored = custom.map((profile, index) => {
    const frameIds = [...new Set(mountFrameIds(profile.animations))];
    if (!frameIds.length) throw new Error('Thú cưỡi ' + profile.name + ' cần ít nhất một bộ khung chuyển động.');
    const sequences = MOUNT_POSES.flatMap((pose) => MOUNT_DIRECTIONS.map((direction) => mountSequence(profile, pose, direction)));
    return {
      profile, frameIds, sequences, imageId: 30900 + index, iconId: 30930 + index,
      atlas: { images: frameIds.map(artwork), size: MOUNT_FRAME_SIZE, columns, anchor: 'feet' },
      menu: { images: [artwork(profile.assetId ?? frameIds[0])], size: menuSize, columns: 1, anchor: 'center' },
    };
  });

  const table = patches.get(spriteTablePath) ?? read(spriteTablePath);
  const [sprites] = readOriginalTable(spriteTablePath, Uint8Array.from(table).buffer);
  const atlases = createAtlases([...groups, ...authored.flatMap(({ atlas, menu }) => [atlas, menu])], temporary, 'mounts');
  for (const [index, group] of groups.entries()) {
    const row = sprites[group.rideSprite];
    const spritePath = 'data/spr/spr_' + row[0] + '_all(r)';
    const imageId = 30990 + group.rideSprite;
    patches.set(spritePath, encodeMountSprite(read(spritePath), group.sequences, group.frameIds, row.length - 1));
    patches.set('data/img/img_' + imageId + '.mid', atlases[index]);
    row.push(imageId);
  }
  if (authored.length) {
    const records = [Buffer.from([authored.length])];
    const ground = read(originalGroundSprite);
    const groundImages = sprites[1].slice(1, 3);
    for (const [index, mount] of authored.entries()) {
      const { profile, frameIds, sequences, imageId, iconId } = mount;
      const rideSprite = sprites.length, iconSprite = rideSprite + 1;
      if (iconSprite >= 1000) throw new Error('Bảng sprite của JAR đã đầy.');
      sprites.push([rideSprite, ...groundImages, imageId], [iconSprite, iconId]);
      const atlasIndex = groups.length + index * 2;
      patches.set('data/img/img_' + imageId + '.mid', atlases[atlasIndex]);
      patches.set('data/img/img_' + iconId + '.mid', atlases[atlasIndex + 1]);
      patches.set('data/spr/spr_' + rideSprite + '_all(r)', encodeMountSprite(ground, sequences, frameIds, groundImages.length, true));
      patches.set('data/spr/spr_' + iconSprite + '_all(r)', shorts([
        1, 5, 0, 0, 0, menuSize, menuSize,
        1, 4, 1, 0, 0, 0, 0,
        12, 2, ...Array.from({ length: 12 }, () => [1, 2, 0]).flat(), 0, 0, 0, 0,
      ]));
      const chars = (text) => text.split('').map((letter) => (letter.charCodeAt(0) << 16) >> 16);
      const data = [rideSprite, iconSprite, profile.acquisition.mode === 'start' ? -128 : profile.acquisition.milestone,
        profile.name.length, ...chars(profile.name), ...chars(profile.id)];
      records.push(shorts([data.length, ...data]));
    }
    patches.set('data/studio/mounts.mid', Buffer.concat(records));
  }
  patches.set(spriteTablePath, encodeDb([sprites]));
  return authored.length > 0;
}

function shorts(values) {
  const output = Buffer.alloc(values.length * 2);
  values.forEach((number, index) => output.writeInt16BE(number, index * 2));
  return output;
}

export function encodeMountSprite(source, sequences, frameIds, imageSlot, custom = false) {
  let offset = 0;
  function short() {
    const value = source.readInt16BE(offset);
    offset += 2;
    return value;
  }
  const values = (count) => Array.from({ length: count }, short);
  function flatBlock() {
    const count = short(), width = short();
    return { width, data: values(count * width) };
  }
  function rowBlock() {
    const count = short(), width = short();
    return { width, rows: Array.from({ length: count }, () => values(short() * width)) };
  }
  const parts = flatBlock();
  const frames = rowBlock();
  const animations = rowBlock();
  const boxes = [flatBlock(), flatBlock()];
  if (offset !== source.length || parts.width !== 5 || frames.width !== 4 || animations.width !== 2 ||
      animations.rows.length < sequences.length || boxes.some(({ width }) => width !== 5)) {
    throw new Error('Cấu trúc sprite thú cưỡi gốc không hợp lệ.');
  }
  const originalBoxes = boxes.map(({ data }) => {
    const byFrame = new Map();
    for (let index = 0; index < data.length; index += 5) {
      const frame = data[index];
      byFrame.set(frame, [...byFrame.get(frame) ?? [], data.slice(index + 1, index + 5)]);
    }
    return byFrame;
  });
  // Keep the original foot collision rectangles, including for replaced poses.
  for (const [index, sequence] of sequences.entries()) {
    if (!sequence) continue;
    const original = animations.rows[index];
    const originalCount = original.length / 2;
    animations.rows[index] = sequence.frames.flatMap((id, step) => {
      const partIndex = parts.data.length / parts.width;
      const cell = frameIds.indexOf(id);
      parts.data.push(imageSlot, (cell % columns) * MOUNT_FRAME_SIZE, Math.floor(cell / columns) * MOUNT_FRAME_SIZE,
        MOUNT_FRAME_SIZE, MOUNT_FRAME_SIZE);
      const frame = frames.rows.length;
      frames.rows.push([partIndex, -MOUNT_FRAME_SIZE / 2, -MOUNT_FRAME_SIZE, 0]);
      const reference = original[Math.floor(step * originalCount / sequence.frames.length) * 2 + 1];
      boxes.forEach(({ data }, box) => {
        for (const rectangle of originalBoxes[box].get(reference) ?? []) data.push(frame, ...rectangle);
      });
      return [sequence.frameMs / MOUNT_TICK_MS, frame];
    });
  }
  if (custom) {
    for (let index = 6; index < animations.rows.length; index++) animations.rows[index] = animations.rows[index % 6];
  }
  const writeFlat = ({ width, data }) => [data.length / width, width, ...data];
  const writeRows = ({ width, rows }) => [rows.length, width, ...rows.flatMap((row) => [row.length / width, ...row])];
  const data = [...writeFlat(parts), ...writeRows(frames), ...writeRows(animations), ...boxes.flatMap(writeFlat)];
  const output = shorts(data);
  if (output.length > 20000) throw new Error('Sprite thú cưỡi vượt kích cỡ mà JAR đọc được.');
  return output;
}
