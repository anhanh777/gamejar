import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readOriginalScene, readOriginalTable } from '../src/services/originalData.ts';

const asset = (path) => readFileSync(new URL('../public/assets/' + path, import.meta.url));
const index = JSON.parse(asset('original/index.json'));
const bytes = asset('original/data.bin');
const read = (file) => bytes.buffer.slice(bytes.byteOffset + file.offset, bytes.byteOffset + file.offset + file.length);
const fileFor = (name) => index.files.find(({ path }) => path === 'data/script/' + name + '.mid');

test('source bundle indexes each original file exactly once with no gaps', () => {
  assert.equal(index.version, 1);
  assert.equal(index.byteLength, bytes.length);
  assert.equal(new Set(index.files.map(({ path }) => path)).size, index.files.length);
  let offset = 0;
  for (const file of index.files) {
    assert.equal(file.offset, offset);
    offset += file.length;
  }
  assert.equal(offset, bytes.length);
});

test('all standard scenes parse completely and the other original scene is retained', () => {
  const scenes = index.files.filter(({ path }) => /^data\/event\/scene_\d+\.mid$/.test(path));
  assert.equal(scenes.length, 12);
  for (const file of scenes) assert.ok(readOriginalScene(read(file)).length > 0, file.path);
  assert.ok(index.files.some(({ path }) => path === 'data/event/scene_13.mib'));

  const lateScene = scenes.find(({ path }) => path === 'data/event/scene_11.mid');
  const room = readOriginalScene(read(lateScene)).find(({ mapId }) => mapId === 93);
  assert.ok(room.actors.some(({ spriteId }) => spriteId === 84));
  assert.ok(room.actors.some(({ spriteId }) => spriteId === 85));
  const battle = room.events.flatMap(({ commands }) => commands).find(({ opcode }) => opcode === 54);
  assert.deepEqual(battle.textIds.map((id) => room.strings[id]), ['15,31,47,63', '52,52,52,52', '5,5,5,5']);
});

test('source tables agree with the existing web tables and provide the missing quest tables', () => {
  for (const name of ['db', 'chs', 'npcDialog', 'sprite']) {
    const file = fileFor(name);
    const tables = readOriginalTable(file.path, read(file));
    const data = name === 'db' ? tables : name === 'chs' ? tables[0].map((row) => row.join('')) : tables[0];
    assert.deepEqual(data, JSON.parse(asset('script/' + name + '.json')));
  }
  for (const name of ['bTask', 'mTask', 'bqTask', 'petArea']) {
    const file = fileFor(name);
    assert.ok(readOriginalTable(file.path, read(file)).every((table) => table.length > 0), name);
  }
  for (const name of ['backPic', 'blood', 'bufDebuf', 'cpos', 'effect', 'petRide', 'pos', 'speffect']) {
    const file = fileFor(name);
    assert.ok(readOriginalTable(file.path, read(file)), name);
  }
});
