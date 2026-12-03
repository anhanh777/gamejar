import assert from 'node:assert/strict';
import test from 'node:test';
import { videoFramePlan, videoSubjectCrop, MAX_VIDEO_FRAMES } from '../src/services/videoFrames.ts';

const options = { start: 1.13, end: 4.97, count: 16, loop: true, removeDarkBackground: false };

test('plans a looping clip without duplicating the final position', () => {
  const { times, frameMs } = videoFramePlan(10.026, options);
  assert.equal(times.length, 16);
  assert.equal(times[0], 1.13);
  assert.ok(Math.abs(times.at(-1) - 4.73) < 1e-9);
  assert.equal(frameMs, 240);
});

test('includes the final pose in actions and stops before the media endpoint', () => {
  const result = videoFramePlan(2, { ...options, start: 0, end: 2, count: 4, loop: false });
  assert.deepEqual(result.times, [0, 2 / 3, 4 / 3, 1.984]);
  assert.equal(result.frameMs, 500);
  assert.equal(videoFramePlan(20, { ...options, start: 0, end: 20, count: 2 }).frameMs, 1000);
  assert.equal(videoFramePlan(.1, { ...options, start: 0, end: .1, count: 16 }).frameMs, 40);
});

test('rejects incomplete, reversed, out-of-range, or oversized requests', () => {
  for (const values of [
    { start: NaN }, { end: 10.1 }, { start: 5 }, { start: 4.95 },
    { count: 1 }, { count: 2.5 }, { count: MAX_VIDEO_FRAMES + 1 },
  ]) assert.throws(() => videoFramePlan(10, { ...options, ...values }));
});

test('crops a pet video around the body across the sequence and ignores a far-away speck', () => {
  const frames = [20, 30].map((left) => {
    const width = 100, height = 80;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 24; y < 54; y++) {
      for (let x = left; x < left + 22; x++) data[(y * width + x) * 4 + 3] = 255;
    }
    data[(72 * width + 93) * 4 + 3] = 255;
    return { width, height, data };
  });
  assert.deepEqual(videoSubjectCrop(frames), { left: 18, top: 22, right: 54, bottom: 56 });
});
