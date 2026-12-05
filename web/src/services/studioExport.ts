import type { StudioModState } from '../types/game';

export const STUDIO_EXPORT_FILENAME = 'vqsv-studio-mods.json';
const EXPORT_BATCH_SIZE = 2 * 1024 * 1024;

function* jsonParts(mods: StudioModState): Generator<string> {
  yield '{';
  let separator = '';
  for (const [key, value] of Object.entries(mods)) {
    if (value === undefined) continue;
    const property = separator + JSON.stringify(key) + ':';
    separator = ',';
    if (key !== 'customAssets' || !mods.customAssets) {
      yield property + JSON.stringify(value);
      continue;
    }
    yield property + '{';
    let assetSeparator = '';
    for (const [id, data] of Object.entries(mods.customAssets)) {
      yield assetSeparator + JSON.stringify(id) + ':' + JSON.stringify(data);
      assetSeparator = ',';
    }
    yield '}';
  }
  yield '}';
}

export async function writeStudioExport(mods: StudioModState, write: (batch: Blob) => void | Promise<void>,
  signal: AbortSignal, onProgress: (size: number) => void) {
  let parts: string[] = [];
  let chars = 0;
  let written = 0;
  async function flush() {
    signal.throwIfAborted();
    const batch = new Blob(parts, { type: 'application/json' });
    await write(batch);
    written += batch.size;
    parts = [];
    chars = 0;
    onProgress(written);
    // Let the browser update the status and respond to navigation during a large export.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  for (const part of jsonParts(mods)) {
    parts.push(part);
    chars += part.length;
    if (chars >= EXPORT_BATCH_SIZE) await flush();
  }
  if (parts.length) await flush();
  signal.throwIfAborted();
}
