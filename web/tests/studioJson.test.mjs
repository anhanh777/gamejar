import assert from 'node:assert/strict';
import test from 'node:test';
import { readStudioJson } from '../src/services/studioJson.ts';
import { writeStudioExport } from '../src/services/studioExport.ts';

async function* split(text, step) {
  for (let offset = 0; offset < text.length; offset += step) yield text.slice(offset, offset + step);
}

test('streaming import preserves the JSON format across chunk boundaries', async () => {
  const packageText = '\uFEFF{ "pets":[{"name":"Bạch Kỳ Lân 🦄, \\"{}\\\"" }], "custom\\u0041ssets":{'
    + '"frame-1":"A:B\\"C\\\\D", "__proto__":"asset-value"}, "ignored":null, "__proto__":{"x":1} }\n';
  for (const step of [1, 2, 3, 13, 29, 512]) {
    const parsed = await readStudioJson(split(packageText, step));
    assert.deepEqual(parsed, JSON.parse(packageText.slice(1)));
    assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
  }
  assert.deepEqual(await readStudioJson(split('{"customAssets":null,"customAssets":{}}', 2)), { customAssets: {} });
});

test('streaming import rejects truncated or malformed files', async () => {
  for (const broken of ['', '[]', '{"x":', '{"x":1,}', '{"customAssets":{"x":"unclosed}', '{"customAssets":{"x":"y",}}',
    '{"x":"broken\\q"}', '{"customAssets":{} "x":1}', '{"x":[1}}', '{}true']) {
    await assert.rejects(readStudioJson(split(broken, 2)), SyntaxError, broken);
  }
});

test('export batches artwork and writes a lossless standard JSON document', async () => {
  const mods = { pets: [{ name: 'Rồng' }], deletedPetIds: undefined,
    customAssets: { 'a":': 'A'.repeat(2 * 1024 * 1024), b: 'B'.repeat(2 * 1024 * 1024) } };
  const batches = [];
  let size = 0;
  await writeStudioExport(mods, (batch) => { batches.push(batch); }, new AbortController().signal, (bytes) => { size = bytes; });
  const result = new Blob(batches);
  assert.ok(batches.length > 1);
  assert.equal(size, result.size);
  assert.equal(await result.text(), JSON.stringify(mods));
});
