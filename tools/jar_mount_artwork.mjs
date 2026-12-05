import { createAtlases, isJarImage } from './jar_image_atlas.mjs';
import { readOriginalTable } from '../web/src/services/originalData.ts';
import { MOUNT_DIRECTIONS, MOUNT_FRAME_SIZE, MOUNT_POSES, MOUNT_TICK_MS, originalMounts } from '../web/src/services/mountProfiles.ts';

const spriteTablePath = 'data/script/sprite.mid';
const columns = 4;

export function addMountArtwork(mods, read, encodeDb, patches, temporary) {
  const assets = mods.customAssets ?? {};
  const groups = originalMounts.flatMap(({ id, rideSprite }) => {
    const profile = mods.mountProfiles?.find((entry) => entry.id === id);
    const sequences = MOUNT_POSES.flatMap((action) => MOUNT_DIRECTIONS.map((direction) => profile?.animations?.[action]?.[direction]));
    const frameIds = [...new Set(sequences.flatMap((sequence) => sequence?.frames ?? []))];
    if (!frameIds.length) return [];
    const images = frameIds.map((frame) => {
      if (!Object.hasOwn(assets, frame) || !isJarImage(assets[frame])) throw new Error('Thiếu ảnh thú cưỡi: ' + frame);
      return assets[frame];
    });
    return [{ rideSprite, sequences, frameIds, images, size: MOUNT_FRAME_SIZE, columns, anchor: 'feet' }];
  });
  if (!groups.length) return;

  const table = patches.get(spriteTablePath) ?? read(spriteTablePath);
  const [sprites] = readOriginalTable(spriteTablePath, Uint8Array.from(table).buffer);
  const atlases = createAtlases(groups, temporary, 'mounts');
  for (const [index, group] of groups.entries()) {
    const row = sprites[group.rideSprite];
    const spritePath = 'data/spr/spr_' + row[0] + '_all(r)';
    const imageId = 30990 + group.rideSprite;
    patches.set(spritePath, encodeMountSprite(read(spritePath), group.sequences, group.frameIds, row.length - 1));
    patches.set('data/img/img_' + imageId + '.mid', atlases[index]);
    row.push(imageId);
  }
  patches.set(spriteTablePath, encodeDb([sprites]));
}

export function encodeMountSprite(source, sequences, frameIds, imageSlot) {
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
  const writeFlat = ({ width, data }) => [data.length / width, width, ...data];
  const writeRows = ({ width, rows }) => [rows.length, width, ...rows.flatMap((row) => [row.length / width, ...row])];
  const data = [...writeFlat(parts), ...writeRows(frames), ...writeRows(animations), ...boxes.flatMap(writeFlat)];
  const output = Buffer.alloc(data.length * 2);
  if (output.length > 20000) throw new Error('Sprite thú cưỡi vượt kích cỡ mà JAR đọc được.');
  data.forEach((number, index) => output.writeInt16BE(number, index * 2));
  return output;
}
