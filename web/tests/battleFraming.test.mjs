import assert from 'node:assert/strict';
import test from 'node:test';
import { subjectBounds } from '../src/services/battleFraming.ts';
import { placeBattlePose, validBattleHeight } from '../src/services/battleSpriteSheet.ts';

function silhouette(width, height, regions) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [left, top, right, bottom, alpha = 255] of regions) {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) data[(y * width + x) * 4 + 3] = alpha;
    }
  }
  return { data, width, height };
}

test('measures the visible sprite rather than transparent padding or a distant speck', () => {
  const frame = silhouette(96, 72, [[22, 22, 58, 60], [35, 13, 43, 19], [90, 64, 92, 66]]);
  assert.deepEqual(subjectBounds(frame), { left: 22, top: 13, right: 58, bottom: 60 });
  assert.equal(subjectBounds(silhouette(20, 20, [[1, 1, 18, 18, 20]])), undefined);
});

test('all poses use the same height and foot baseline without resizing each attack frame', () => {
  const standing = placeBattlePose([{ left: 15, top: 20, right: 55, bottom: 60 }], 48)[0];
  const attack = placeBattlePose([
    { left: 15, top: 32, right: 35, bottom: 52 },
    { left: 20, top: 32, right: 40, bottom: 52 },
    { left: 20, top: 36, right: 40, bottom: 52 },
  ], 48);
  const hit = placeBattlePose([{ left: 9, top: 14, right: 44, bottom: 44 }], 48)[0];
  assert.equal(standing.height, 48);
  assert.equal(attack[0].height, 48);
  assert.equal(hit.height, 48);
  assert.equal(standing.y + standing.height, 0);
  assert.equal(attack[0].y + attack[0].height, 0);
  assert.equal(hit.y + hit.height, 0);
  assert.equal(attack[1].x - attack[0].x, 12);
  assert.equal(attack[2].width, attack[0].width);
  assert.ok(attack[2].height < attack[0].height);
});

test('the size control accepts only supported whole-pixel heights', () => {
  assert.equal(validBattleHeight(32), true);
  assert.equal(validBattleHeight(72), true);
  assert.equal(validBattleHeight(96), true);
  assert.equal(validBattleHeight(31), false);
  assert.equal(validBattleHeight(97), false);
  assert.equal(validBattleHeight(48.5), false);
});
