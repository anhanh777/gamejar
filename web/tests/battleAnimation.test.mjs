import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { battleFrameIds, clipStepMs, frameIndex, isBattleAnimations, poseDuringHit } from '../src/services/battleAnimation.ts';
import { createPlayerSave, createStudioMods, parsePlayerSave, parseStudioMods } from '../src/services/gameData.ts';
import { imageReferences, referencedArtwork } from '../src/services/studioArtwork.ts';

const asset = (name) => JSON.parse(readFileSync(new URL('../public/assets/script/' + name + '.json', import.meta.url)));
const mods = createStudioMods({ db: asset('db'), chs: asset('chs') });
const sequences = {
  idle: { frames: ['a', 'b'], frameMs: 110 },
  attack: { frames: ['c', 'd'], frameMs: 210 },
  hit: { frames: ['e', 'c'], frameMs: 350 },
};

test('frame timing repeats idle and holds the final frame of on-hit or attack sequences', () => {
  assert.deepEqual([0, 109, 110, 220, 330].map((ms) => frameIndex(2, 110, ms, true)), [0, 0, 1, 0, 1]);
  assert.deepEqual([0, 109, 110, 220, 330].map((ms) => frameIndex(2, 110, ms, false)), [0, 0, 1, 1, 1]);
});

test('combat uses distinct attacker and hit poses, and leaves a dodging target idle', () => {
  const hit = { target: 'ally', enemyCast: true, damage: 15 };
  assert.equal(poseDuringHit(hit, 'enemy', 0), 'attack');
  assert.equal(poseDuringHit(hit, 'ally', 2), 'idle');
  assert.equal(poseDuringHit(hit, 'ally', 3), 'hit');
  assert.equal(poseDuringHit({ ...hit, damage: 0 }, 'ally', 3), 'idle');
  assert.equal(poseDuringHit({ ...hit, passive: true }, 'enemy', 4), 'idle');
  assert.equal(clipStepMs(hit), 85);
  assert.equal(clipStepMs(hit, sequences, sequences), 100);
  assert.equal(clipStepMs({ ...hit, delayed: true }, sequences, sequences), 115);
});

test('frame IDs are recorded as artwork references and checked when importing a mod', () => {
  const battleAnimations = { ...sequences, hit: { ...sequences.hit, framing: { facing: 'left' } } };
  const pet = { ...mods.pets[0], battleFacing: 'right', battleDetail: 'high', battleAnimations };
  const customAssets = Object.fromEntries(battleFrameIds(sequences).map((id) => [id, 'data:image/png;base64,AA==']));
  const updated = { ...mods, pets: [pet, ...mods.pets.slice(1)], customAssets };
  assert.equal(isBattleAnimations(sequences), true);
  assert.equal(isBattleAnimations({ attack: { frames: [], frameMs: 110 } }), false);
  assert.equal(isBattleAnimations({ hit: { frames: ['a'], frameMs: 0 } }), false);
  assert.equal(isBattleAnimations({ hit: { ...sequences.hit, framing: { facing: 'up' } } }), false);
  const imported = parseStudioMods(JSON.stringify(updated)).pets[0];
  assert.equal(imported.battleFacing, 'right');
  assert.equal(imported.battleDetail, 'high');
  assert.deepEqual(imported.battleAnimations, battleAnimations);
  assert.deepEqual(referencedArtwork(updated), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(imageReferences(updated, 'c'), [pet.name]);
  assert.throws(() => parseStudioMods(JSON.stringify({ ...updated, customAssets: { ...customAssets, e: '' } })), /thiếu ảnh/);
  const save = createPlayerSave();
  save.party[0].skillUses = { 0: 4 };
  assert.deepEqual(parsePlayerSave(JSON.stringify(save)), save);
});
