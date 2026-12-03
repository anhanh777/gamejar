import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createPlayerSave, createStudioMods, parsePlayerSave, parseStudioMods } from '../src/services/gameData.ts';
import { initializePetSkillbooks, learnedPetSkills } from '../src/services/petSkillbook.ts';
import { isSkillArtworkCatalog, skillEffectVisualId, skillVideoLength } from '../src/services/skillArtwork.ts';
import { imageReferences, referencedArtwork } from '../src/services/studioArtwork.ts';

const asset = (name) => JSON.parse(readFileSync(new URL('../public/assets/script/' + name + '.json', import.meta.url)));
const db = { db: asset('db'), chs: asset('chs') };
const defaults = createStudioMods(db);
const png = 'data:image/png;base64,AA==';
const effect = { frames: ['frame-1', 'frame-2'], frameMs: 140, placement: 'projectile' };
const mod = { ...defaults, skillArtwork: { 0: { iconAssetId: 'icon', effect } },
  customAssets: { icon: png, 'frame-1': png, 'frame-2': png } };

test('checks imported skill artwork, playback time, and references shared with the artwork library', () => {
  assert.equal(isSkillArtworkCatalog(mod.skillArtwork), true);
  assert.equal(isSkillArtworkCatalog({ 0: { effect: { ...effect, frames: [] } } }), false);
  assert.equal(isSkillArtworkCatalog({ 0: { effect: { ...effect, placement: 'unknown' } } }), false);
  assert.equal(isSkillArtworkCatalog({ 0: { effect: { ...effect, frameMs: 1 } } }), false);
  assert.equal(skillVideoLength(effect), 280);
  assert.deepEqual(referencedArtwork(mod), ['icon', 'frame-1', 'frame-2']);
  assert.deepEqual(imageReferences(mod, 'icon'), ['Kỹ năng #0']);
  assert.deepEqual(parseStudioMods(JSON.stringify(mod)).skillArtwork, mod.skillArtwork);
  assert.throws(() => parseStudioMods(JSON.stringify({ ...mod, customAssets: {} })), /thiếu ảnh/);
});

test('global artwork and local template selection preserve skills and remaining uses per individual', () => {
  const save = createPlayerSave();
  save.party[0].skillUses = { 0: 6 };
  save.party.push({ ...save.party[0], instanceId: 'pet-other', skillUses: { 0: 12 } });
  const parsed = parsePlayerSave(JSON.stringify(save));
  const first = mod.pets[0];
  const changed = { ...first, skillEffects: { 0: 4 }, skillLevels: { 0: 20 } };
  const updated = { ...mod, pets: [changed, ...mod.pets.slice(1)] };
  assert.equal(skillEffectVisualId(0, first), 0);
  assert.equal(skillEffectVisualId(0, changed), 4);
  assert.deepEqual(initializePetSkillbooks(parsed, db, updated), parsed);
  const remaining = (pet) => [parsed.party[0], parsed.party[2]].map(slot => learnedPetSkills(db, pet, slot)[0].remaining);
  assert.deepEqual(remaining(changed), remaining(first));
  assert.deepEqual(remaining(changed), [39, 33]);
});
