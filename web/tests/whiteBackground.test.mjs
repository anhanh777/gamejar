import assert from 'node:assert/strict';
import test from 'node:test';
import { removeWhiteBackground } from '../src/services/whiteBackground.ts';

const width = 10, height = 10;
const white = [255, 255, 255, 255];
const lavender = [203, 177, 219, 255];

function frame(color) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(color, i);
  const offset = (x, y) => (y * width + x) * 4;
  return {
    data, width, height,
    set: (x, y, rgba) => data.set(rgba, offset(x, y)),
    get: (x, y) => [...data.slice(offset(x, y), offset(x, y) + 4)],
  };
}

test('removes white at the edges and through open gaps, preserving white details inside the sprite', () => {
  const image = frame([248, 249, 250, 255]);
  for (let y = 2; y < 8; y++) {
    for (let x = 2; x < 8; x++) image.set(x, y, lavender);
  }
  for (let x = 0; x <= 5; x++) image.set(x, 3, white);
  image.set(3, 6, white);

  assert.equal(removeWhiteBackground(image), true);
  assert.equal(image.get(0, 0)[3], 0);
  assert.equal(image.get(5, 3)[3], 0);
  assert.deepEqual(image.get(3, 6), white);
  assert.deepEqual(image.get(6, 6), lavender);
});

test('rejects a plain white canvas and an image with only a small white accent on the border', () => {
  const accent = frame(lavender);
  accent.set(0, 1, white);
  for (const image of [frame(white), accent]) {
    const original = image.data.slice();
    assert.equal(removeWhiteBackground(image), false);
    assert.deepEqual(image.data, original);
  }
});

test('allows a blank white video frame at the start or end of an effect', () => {
  const blank = frame(white);
  assert.equal(removeWhiteBackground(blank, true), true);
  assert.equal(blank.data.every((value, index) => index % 4 !== 3 || value === 0), true);
});

test('clears a large enclosed area in a video frame while retaining a white highlight', () => {
  const image = frame(lavender);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1 ||
          (x >= 3 && x <= 6 && y >= 3 && y <= 6)) image.set(x, y, white);
    }
  }
  image.set(2, 2, white);
  assert.equal(removeWhiteBackground(image, true), true);
  assert.equal(image.get(4, 4)[3], 0);
  assert.deepEqual(image.get(2, 2), white);
  assert.deepEqual(image.get(7, 7), lavender);
});
