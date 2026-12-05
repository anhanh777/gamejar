import { readFileSync, writeFileSync } from 'node:fs';
import { readOriginalScene, readOriginalTable } from '../web/src/services/originalData.ts';

const source = new URL('../web/public/assets/original/', import.meta.url);
const { files } = JSON.parse(readFileSync(new URL('index.json', source), 'utf8'));
const bytes = readFileSync(new URL('data.bin', source));
const read = ({ offset, length }) => bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + length);
const table = (path) => readOriginalTable(path, read(files.find((file) => file.path === path)))[0];
const areas = table('data/script/petArea.mid');
const strings = table('data/script/chs.mid');
const mapIds = new Map();
for (const file of files) {
  const match = /^data\/event\/scene_(\d+)\.mid$/.exec(file.path);
  if (!match) continue;
  for (const { id, mapId } of readOriginalScene(read(file))) {
    mapIds.set(match[1] + ':' + id, mapId);
  }
}
const rooms = areas.flatMap(([scene, room, count, minLevel, maxLevel, ...pool], id) => {
  const enabled = count !== -1;
  const mapId = mapIds.get(scene + ':' + room);
  if (mapId === undefined) {
    if (enabled) throw new Error('Không tìm thấy bản đồ của phòng gặp hoang dã #' + id);
    return [];
  }
  if (enabled && pool.length !== count * 4) throw new Error('Sai số bản ghi hoang dã của phòng #' + id);
  const species = [];
  for (let index = 0; index < pool.length; index += 4) {
    const [petId, terrain, minQuality, maxQuality] = pool.slice(index, index + 4);
    species.push({ petId, terrain, minQuality, maxQuality });
  }
  return [{ id, scene, room, mapId, name: strings[384 + id]?.join('') || 'Phòng #' + id,
    original: { enabled, minLevel: enabled ? minLevel : 1, maxLevel: enabled ? maxLevel : 1, species } }];
});
writeFileSync(new URL('../web/public/assets/map/encounters.json', import.meta.url),
  '[\n' + rooms.map((room) => '  ' + JSON.stringify(room)).join(',\n') + '\n]\n');
