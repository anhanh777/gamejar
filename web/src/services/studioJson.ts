type JsonObject = Record<string, unknown>;

function invalidJson(): never {
  throw new SyntaxError('Gói mod JSON không hợp lệ hoặc bị tải thiếu.');
}

function setProperty(target: JsonObject, key: string, value: unknown) {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
}

const isSpace = (char: string) => char === ' ' || char === '\n' || char === '\r' || char === '\t';

// Parse one top-level property or artwork entry at a time, so an entire package
// can exceed the JavaScript string limit and still be a standard JSON object.
export async function readStudioJson(chunks: AsyncIterable<string>, signal?: AbortSignal): Promise<JsonObject> {
  const root: JsonObject = {};
  let target = root;
  let phase: 'open' | 'key' | 'assetValue' | 'value' | 'afterAssets' | 'done' = 'open';
  let key: string | undefined;
  let parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let canClose = true;
  let firstChunk = true;
  const special = /["\\]/g;

  function closeObject(): 'done' | 'afterAssets' {
    key = undefined;
    if (target === root) return 'done';
    setProperty(root, 'customAssets', target);
    target = root;
    return 'afterAssets';
  }

  function nextKey(): 'key' {
    key = undefined;
    canClose = false;
    return 'key';
  }

  for await (const input of chunks) {
    signal?.throwIfAborted();
    const chunk = firstChunk ? input.replace(/^\uFEFF/, '') : input;
    if (input.length) firstChunk = false;
    let start = 0;
    for (let index = 0; index < chunk.length; index++) {
      const char = chunk[index];
      if (quoted) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') quoted = false;
        else {
          // Skip the Base64 contents of quoted asset values in larger runs.
          special.lastIndex = index;
          const match = special.exec(chunk);
          index = match ? match.index - 1 : chunk.length;
        }
        continue;
      }
      if (phase === 'open' || phase === 'done' || phase === 'afterAssets' || phase === 'assetValue') {
        if (isSpace(char)) { start = index + 1; continue; }
        if (phase === 'open' && char === '{') {
          phase = 'key';
          start = index + 1;
          continue;
        }
        if (phase === 'afterAssets' && char === ',') {
          phase = nextKey();
          start = index + 1;
          continue;
        }
        if (phase === 'afterAssets' && char === '}') {
          phase = closeObject();
          start = index + 1;
          continue;
        }
        if (phase !== 'assetValue') invalidJson();
        if (char === '{') {
          target = {};
          key = undefined;
          phase = 'key';
          canClose = true;
          start = index + 1;
          continue;
        }
        phase = 'value';
      }
      if (phase === 'key' && char === ':') {
        key = JSON.parse(parts.join('') + chunk.slice(start, index)) as string;
        if (typeof key !== 'string') invalidJson();
        phase = target === root && key === 'customAssets' ? 'assetValue' : 'value';
        parts = [];
        start = index + 1;
        continue;
      }
      if (char === '"') {
        quoted = true;
        continue;
      }
      if (depth === 0 && (char === ',' || char === '}')) {
        const raw = parts.join('') + chunk.slice(start, index);
        if (phase === 'value' && key !== undefined) {
          setProperty(target, key, JSON.parse(raw));
        } else if (!(phase === 'key' && char === '}' && canClose && /^[\t\r\n ]*$/.test(raw))) {
          invalidJson();
        }
        phase = char === ',' ? nextKey() : closeObject();
        parts = [];
        start = index + 1;
        continue;
      }
      if (phase === 'value') {
        if (char === '{' || char === '[') depth++;
        if (char === '}' || char === ']') depth--;
        if (depth < 0) invalidJson();
      }
    }
    if (start < chunk.length) parts.push(chunk.slice(start));
  }
  if (phase !== 'done') invalidJson();
  return root;
}

export async function* readStudioFile(file: File): AsyncGenerator<string> {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
