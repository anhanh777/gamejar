import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addStudioQuestExample, createPlayerSave, createStudioMods, parsePlayerSave, parseStudioMods } from '../src/services/gameData.ts';
import { artworkKey, draftArtwork, imageReferences, imageSource, omitArtwork, petPortraitSource, unlinkPetArtwork } from '../src/services/studioArtwork.ts';
import { npcTestSpawn, withNpcDraft } from '../src/services/studioNpc.ts';

const read = (name) => JSON.parse(readFileSync(new URL('../public/assets/' + name + '.json', import.meta.url)));
const defaults = addStudioQuestExample(createStudioMods({ db: read('script/db'), chs: read('script/chs') }));
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRz8AAAAASUVORK5CYII=';

test('old mod and player save parse unchanged with optional artwork fields', () => {
  const save = createPlayerSave();
  assert.deepEqual(parsePlayerSave(JSON.stringify(save)), save);
  const legacyMods = JSON.stringify(defaults);
  assert.deepEqual(parseStudioMods(legacyMods), JSON.parse(legacyMods));
  assert.equal(petPortraitSource(defaults.customAssets, defaults.pets[0]), undefined);
});

test('portrait artwork follows battle artwork by default and sprite overrides take precedence', () => {
  const assets = { Sable: png };
  const pet = { ...defaults.pets[0], battleAssetId: 'Sable' };
  assert.equal(petPortraitSource(assets, pet), png);
  assert.equal(petPortraitSource(assets, { ...pet, portraitSpriteId: 88 }), undefined);
  assert.equal(petPortraitSource(assets, { ...pet, portraitSpriteId: 88, portraitAssetId: 'Sable' }), png);
  assert.equal(imageSource(assets, 'constructor'), undefined);
  assert.equal(artworkKey('Sable.png', { ...assets, 'Sable (2)': png }), 'Sable (3)');
});

test('mod artwork survives round-trip and imports reject missing files', () => {
  const pet = { ...defaults.pets[0], battleAssetId: 'Sable', portraitAssetId: 'Sable' };
  const npc = { ...defaults.npcs[0], assetId: 'Sable' };
  const complete = { ...defaults, pets: [pet, ...defaults.pets.slice(1)], npcs: [npc], customAssets: { Sable: png } };
  const parsed = parseStudioMods(JSON.stringify(complete));
  assert.deepEqual(imageReferences(parsed, 'Sable'), [pet.name, npc.name]);
  assert.throws(() => parseStudioMods(JSON.stringify({ ...complete, customAssets: {} })), /thiếu ảnh đã gán/);
  assert.deepEqual(draftArtwork({ Sable: png, Unused: png }, ['Sable', undefined]), { Sable: png });
});

test('NPC draft renders near its real coordinates without changing saved NPCs or player save', () => {
  const original = defaults.npcs[0];
  const npc = { ...original, name: 'NPC thử ảnh', assetId: 'Sable' };
  const map = read('map/map_0');
  const save = createPlayerSave();
  const snapshot = withNpcDraft(defaults, npc, { Sable: png });
  const spawn = npcTestSpawn(map, npc, snapshot, save);
  const offsets = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const [dx, dy] = offsets[spawn.direction];
  assert.deepEqual([spawn.x + dx, spawn.y + dy], [npc.x, npc.y]);
  assert.equal(snapshot.npcs.find((entry) => entry.id === npc.id).assetId, 'Sable');
  assert.deepEqual(defaults.npcs[0], original);
  assert.equal(defaults.customAssets.Sable, undefined);
  assert.deepEqual(save.party, createPlayerSave().party);
});

test('removing a frame only unlinks that slot and refuses to orphan shared artwork', () => {
  const pet = { ...defaults.pets[0], portraitAssetId: 'Sable', battleAnimations: {
    idle: { frames: ['Sable', 'Sable'], frameMs: 110 }, attack: { frames: ['Other'], frameMs: 170 },
  } };
  const first = unlinkPetArtwork(pet, 'Sable', { pose: 'idle', index: 0 });
  assert.deepEqual(first.battleAnimations.idle.frames, ['Sable']);
  assert.equal(first.portraitAssetId, 'Sable');
  assert.equal(unlinkPetArtwork(first, 'Other', { pose: 'idle', index: 0 }), first);
  const second = unlinkPetArtwork(first, 'Sable', { pose: 'idle', index: 0 });
  assert.equal(second.battleAnimations.idle, undefined);
  assert.deepEqual(second.battleAnimations.attack, pet.battleAnimations.attack);
  const unlinked = unlinkPetArtwork(second, 'Sable', 'portrait');
  const npc = { ...defaults.npcs[0], assetId: 'Sable' };
  assert.deepEqual(imageReferences({ ...defaults, pets: [unlinked], npcs: [npc] }, 'Sable'), [npc.name]);
  assert.deepEqual(imageReferences({ ...defaults, pets: [unlinked] }, 'Sable'), []);
  const images = { Sable: png, Other: png };
  assert.deepEqual(omitArtwork(images, ['Sable']), { Other: png });
  assert.equal(images.Sable, png);
});
