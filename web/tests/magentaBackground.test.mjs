import assert from 'node:assert/strict';
import test from 'node:test';
import { removeMagentaBackground } from '../src/services/magentaBackground.ts';

const key = [255, 0, 255, 255];
const ivory = [236, 220, 191, 255];

function frame(color = key) {
  const width = 14, height = 14;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(color, i);
  const offset = (x, y) => (y * width + x) * 4;
  return {
    data, width, height,
    set: (x, y, rgba) => data.set(rgba, offset(x, y)),
    get: (x, y) => [...data.slice(offset(x, y), offset(x, y) + 4)],
  };
}

test('removes the matte and enclosed pink gaps, preserving opaque detail and transparent pixels', () => {
  const image = frame([244, 9, 250, 255]);
  for (let y = 3; y < 11; y++) {
    for (let x = 3; x < 11; x++) image.set(x, y, ivory);
  }
  image.set(7, 7, key);
  const detail = [218, 53, 202, 255];
  image.set(5, 5, detail);
  const translucent = [234, 221, 201, 112];
  image.set(3, 5, translucent);

  assert.equal(removeMagentaBackground(image), true);
  assert.equal(image.get(0, 0)[3], 0);
  assert.equal(image.get(7, 7)[3], 0);
  assert.deepEqual(image.get(5, 5), detail);
  assert.deepEqual(image.get(4, 4), ivory);
  assert.deepEqual(image.get(3, 5), translucent);
});

test('unmattes softened edges without changing the adjacent opaque artwork', () => {
  const image = frame();
  image.set(6, 6, ivory);
  const coverage = .35;
  const blend = key.map((component, channel) => component * (1 - coverage) + ivory[channel] * coverage);
  image.set(5, 6, blend);

  assert.equal(removeMagentaBackground(image), true);
  assert.deepEqual(image.get(6, 6), ivory);
  const edge = image.get(5, 6);
  assert.ok(Math.abs(edge[3] - coverage * 255) < 2);
  assert.ok(edge.slice(0, 3).every((channel, index) => Math.abs(channel - ivory[index]) < 4));
});

test('accepts a tight portrait with artwork covering most of the border', () => {
  const image = frame([252, 1, 253, 255]);
  for (let y = 0; y < image.height; y++) {
    for (let x = 4; x < image.width; x++) image.set(x, y, ivory);
  }
  image.set(9, 6, key);

  assert.equal(removeMagentaBackground(image), true);
  assert.equal(image.get(0, 0)[3], 0);
  assert.equal(image.get(9, 6)[3], 0);
  assert.deepEqual(image.get(13, 0), ivory);
  assert.deepEqual(image.get(5, 6), ivory);
});

test('samples a muted pink matte with small color variations and preserves dark purple artwork', () => {
  const image = frame([204, 73, 182, 255]);
  const purple = [107, 45, 155, 255];
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width / 2; x++) image.set(x, y, [198, 68, 176, 255]);
  }
  for (let y = 3; y < 11; y++) {
    for (let x = 3; x < 11; x++) image.set(x, y, purple);
  }
  image.set(6, 6, [206, 77, 187, 255]);

  assert.equal(removeMagentaBackground(image), true);
  assert.equal(image.get(0, 0)[3], 0);
  assert.equal(image.get(13, 13)[3], 0);
  assert.equal(image.get(6, 6)[3], 0);
  assert.deepEqual(image.get(7, 7), purple);
});

test('leaves images without a supported matte or visible subject untouched', () => {
  const pinkAccent = frame(ivory);
  for (let x = 3; x < 7; x++) pinkAccent.set(x, 0, key);
  for (const image of [frame(), frame(ivory), frame([0, 0, 0, 0]), pinkAccent]) {
    const original = image.data.slice();
    assert.equal(removeMagentaBackground(image), false);
    assert.deepEqual(image.data, original);
  }
});
