import { subjectBounds } from './battleFraming.ts';

export function removeCheckerboard({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>) {
  const neutral = (pixel: number) => {
    const at = pixel * 4;
    const r = data[at], g = data[at + 1], b = data[at + 2];
    return data[at + 3] >= 240 && Math.max(r, g, b) - Math.min(r, g, b) <= 9
      ? Math.round((r + g + b) / 3) : -1;
  };
  const edge = [...Array.from({ length: width }, (_, x) => x),
    ...Array.from({ length: height }, (_, y) => y * width),
    ...Array.from({ length: width }, (_, x) => (height - 1) * width + x),
    ...Array.from({ length: height }, (_, y) => y * width + width - 1)];
  const histogram = new Map<number, number>();
  for (const pixel of edge) {
    const value = neutral(pixel);
    if (value < 148) continue;
    const bucket = Math.min(255, Math.round(value / 4) * 4);
    histogram.set(bucket, (histogram.get(bucket) ?? 0) + 1);
  }
  const colors = [...histogram].sort((a, b) => b[1] - a[1]);
  if (!colors.length) return;
  const first = colors[0][0];
  const second = colors.find(([value, count]) => Math.abs(value - first) >= 12 && count >= edge.length * .10)?.[0];
  if (second === undefined) return;
  const classify = (pixel: number) => {
    const value = neutral(pixel);
    const a = Math.abs(value - first), b = Math.abs(value - second);
    return Math.min(a, b) > 8 ? -1 : Number(b < a);
  };

  function pattern(length: number, stride: number) {
    const values = Int8Array.from({ length }, (_, index) => classify(index * stride));
    const changes: number[] = [];
    for (let index = 1; index < length; index++) {
      if (values[index] >= 0 && values[index - 1] >= 0 && values[index] !== values[index - 1]) changes.push(index);
    }
    if (changes.length < 4) return;
    const gaps = changes.slice(1).map((value, index) => value - changes[index]).sort((a, b) => a - b);
    const size = gaps[Math.floor(gaps.length / 2)];
    if (size < 2 || gaps.filter((gap) => Math.abs(gap - Math.round(gap / size) * size) <= 1).length < gaps.length * .85) return;
    const phases = new Uint16Array(size);
    for (const index of changes) phases[index % size]++;
    const phase = phases.indexOf(Math.max(...phases));
    const inferred = new Int8Array(length);
    let agreement = 0;
    const tiles: Array<{ left: number; right: number; color: number }> = [];
    const detectedChanges: number[] = [];
    for (let start = phase ? phase - size : 0; start < length; start += size) {
      const left = Math.max(0, start), right = Math.min(length, start + size);
      let dark = 0, light = 0;
      for (let index = left; index < right; index++) {
        if (values[index] === 0) dark++;
        if (values[index] === 1) light++;
      }
      tiles.push({ left, right, color: dark || light ? Number(light > dark) : -1 });
      agreement += Math.max(dark, light);
    }
    if (agreement < length * .85) return;
    const firstKnown = tiles.findIndex(({ color }) => color >= 0);
    for (const [index, tile] of tiles.entries()) {
      const color = tile.color >= 0 ? tile.color : index < firstKnown
        ? tiles[firstKnown].color ^ ((firstKnown - index) & 1) : inferred[tile.left - 1] ^ 1;
      if (tile.left && color !== inferred[tile.left - 1]) detectedChanges.push(tile.left);
      inferred.fill(color, tile.left, tile.right);
    }
    if (detectedChanges.length < (tiles.length - 1) * .75) return;
    return { values: inferred, changes: detectedChanges, size };
  }
  const horizontal = pattern(width, 1);
  const vertical = pattern(height, width);
  if (!horizontal || !vertical || Math.abs(horizontal.size - vertical.size) > 1) return;
  const corner = horizontal.values[0];
  const matches = (pixel: number) => {
    const x = horizontal.values[pixel % width], y = vertical.values[Math.floor(pixel / width)];
    return x >= 0 && y >= 0 && classify(pixel) === (x ^ y ^ corner);
  };
  if (edge.filter(matches).length < edge.length * .85) return;

  const queue = new Int32Array(width * height);
  const removed = new Uint8Array(queue.length);
  let head = 0, tail = 0;
  const add = (pixel: number) => {
    if (pixel < 0 || pixel >= removed.length || removed[pixel]) return;
    if (!matches(pixel)) {
      const color = classify(pixel);
      if (color < 0) return;
      const x = pixel % width, y = Math.floor(pixel / width);
      const step = horizontal.size;
      const dx = x + step < width ? step : -step;
      const dy = y + step < height ? step * width : -step * width;
      // Some generated images restart the grid partway across the background.
      if (classify(pixel + dx) !== 1 - color || classify(pixel + dy) !== 1 - color ||
        classify(pixel + dx + dy) !== color) return;
    }
    removed[pixel] = 1;
    queue[tail++] = pixel;
  };
  for (const pixel of edge) add(pixel);
  // A genuine checker intersection can seed transparent gaps enclosed by the sprite.
  const inset = Math.max(1, Math.floor(horizontal.size / 3));
  for (const y of vertical.changes) {
    for (const x of horizontal.changes) {
      if (x < inset || x + inset >= width || y < inset || y + inset >= height) continue;
      const corners = [
        (y - inset) * width + x - inset, (y - inset) * width + x + inset,
        (y + inset) * width + x - inset, (y + inset) * width + x + inset,
      ];
      if (corners.every(matches)) corners.forEach(add);
    }
  }
  while (head < tail) {
    const pixel = queue[head++];
    if (pixel % width > 0) add(pixel - 1);
    if (pixel % width < width - 1) add(pixel + 1);
    add(pixel - width);
    add(pixel + width);
  }
  if (tail < removed.length * .15 || tail > removed.length * .985) return;
  // Follow the confirmed background from the image edge through compressed grey seams.
  const minimum = Math.min(first, second) - 8, maximum = Math.max(first, second) + 8;
  const visited = new Uint8Array(removed.length);
  head = 0;
  tail = 0;
  const followEdge = (pixel: number) => {
    if (pixel < 0 || pixel >= visited.length || visited[pixel]) return;
    const value = neutral(pixel);
    if (!removed[pixel] && (value < minimum || value > maximum || classify(pixel) >= 0)) return;
    visited[pixel] = 1;
    removed[pixel] = 1;
    queue[tail++] = pixel;
  };
  for (const pixel of edge) if (removed[pixel]) followEdge(pixel);
  while (head < tail) {
    const pixel = queue[head++];
    if (pixel % width > 0) followEdge(pixel - 1);
    if (pixel % width < width - 1) followEdge(pixel + 1);
    followEdge(pixel - width);
    followEdge(pixel + width);
  }
  const cleaned = new Uint8ClampedArray(data);
  for (let index = 0; index < removed.length; index++) if (removed[index]) cleaned[index * 4 + 3] = 0;
  const bounds = subjectBounds({ data: cleaned, width, height });
  return bounds ? { data: cleaned, bounds } : undefined;
}
