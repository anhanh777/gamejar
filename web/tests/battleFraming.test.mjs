import assert from 'node:assert/strict';
import test from 'node:test';
import { describeFraming, matchFraming, subjectBounds, typicalFraming } from '../src/services/battleFraming.ts';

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

test('matches action size and ground position to standing art without cancelling motion', () => {
  const standing = describeFraming({ left: 105, top: 88, right: 151, bottom: 150 }, 128, 160);
  const attack = [
    describeFraming({ left: 115, top: 117, right: 138, bottom: 148 }, 128, 160),
    describeFraming({ left: 109, top: 116, right: 132, bottom: 147 }, 128, 160),
    describeFraming({ left: 104, top: 117, right: 127, bottom: 148 }, 128, 160),
  ];
  const reference = typicalFraming(attack);
  const placed = matchFraming(reference, standing);
  assert.equal(placed.scale, 2);
  assert.equal(reference.baseline * placed.scale + placed.y, standing.baseline);
  assert.equal(reference.centerX * placed.scale + placed.x, standing.centerX);
  const first = attack[0].centerX * placed.scale + placed.x;
  const last = attack.at(-1).centerX * placed.scale + placed.x;
  assert.equal(first - last, 22);
});
