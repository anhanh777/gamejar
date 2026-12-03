import assert from 'node:assert/strict';
import test from 'node:test';
import { removeCheckerboard } from '../src/services/checkerboard.ts';

function image(paint) {
  const width = 64, height = 64;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

test('clears a regular checkerboard and enclosed gaps without removing white sprite details', () => {
  const source = image((x, y) => {
    const inSprite = x >= 12 && x < 52 && y >= 12 && y < 52;
    const inGap = x >= 22 && x < 34 && y >= 22 && y < 34;
    if (inSprite && !inGap) return x >= 38 && x < 46 ? [255, 255, 255, 255] : [30, 60, 180, 255];
    const gray = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 222 : 255;
    return [gray, gray, gray, 255];
  });
  const result = removeCheckerboard(source);
  const alpha = (data, x, y) => data[(y * source.width + x) * 4 + 3];
  assert.deepEqual(result.bounds, { left: 12, top: 12, right: 52, bottom: 52 });
  assert.equal(alpha(result.data, 0, 0), 0);
  assert.equal(alpha(result.data, 25, 25), 0);
  assert.equal(alpha(result.data, 41, 24), 255);
  assert.equal(alpha(source.data, 0, 0), 255);
});

test('leaves opaque solid colors and already transparent sprites alone', () => {
  assert.equal(removeCheckerboard(image(() => [255, 255, 255, 255])), undefined);
  assert.equal(removeCheckerboard(image((x) => [x < 32 ? 40 : 255, 255, 255, x < 32 ? 255 : 0])), undefined);
});

test('handles a repeated checker row and a compressed seam along the image edge', () => {
  const source = image((x, y) => {
    if (x >= 16 && x < 48 && y >= 16 && y < 48) return [22, 48, 120, 255];
    const row = Math.floor(y / 4) - Number(y >= 32);
    const gray = x === 0 && y >= 20 && y < 24 ? 240 : (Math.floor(x / 4) + row) % 2 ? 223 : 255;
    return [gray, gray, gray, 255];
  });
  const result = removeCheckerboard(source);
  assert.deepEqual(result.bounds, { left: 16, top: 16, right: 48, bottom: 48 });
  assert.equal(result.data[(21 * 64) * 4 + 3], 0);
});
