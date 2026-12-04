const KEY_RANGE = 48;
const BACKGROUND_RANGE = 28;
const EDGE_RANGE = 90;
const OPAQUE = 250;

export function removeMagentaBackground(
  { data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>,
): boolean {
  if (width < 3 || height < 3) return false;

  // Estimate the matte from the border to tolerate small shifts in exported colors.
  const key = [0, 0, 0];
  let samples = 0;
  let longestSideFraction = 0;
  let softPink = false;
  function sampleBorder(x: number, y: number) {
    const i = (y * width + x) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (data[i + 3] < OPAQUE) return false;
    // Some generators export muted pink with uneven lighting instead of pure magenta.
    const matches = softPink
      ? r - g >= 80 && b - g >= 65 && r - b >= -16 && r - b <= 70
      : Math.max(255 - r, g, 255 - b) <= KEY_RANGE;
    if (!matches) return false;
    for (let channel = 0; channel < 3; channel++) key[channel] += data[i + channel];
    samples++;
    return true;
  }
  function scanSide(x: number, y: number, dx: number, dy: number, length: number) {
    let run = 0;
    for (let offset = 0; offset < length; offset++) {
      run = sampleBorder(x + offset * dx, y + offset * dy) ? run + 1 : 0;
      longestSideFraction = Math.max(longestSideFraction, run / length);
    }
  }
  function scanBorder() {
    samples = 0;
    longestSideFraction = 0;
    key.fill(0);
    scanSide(0, 0, 1, 0, width);
    scanSide(0, height - 1, 1, 0, width);
    scanSide(0, 1, 0, 1, height - 2);
    scanSide(width - 1, 1, 0, 1, height - 2);
    return samples / (2 * (width + height) - 4);
  }
  const borderCoverage = scanBorder();
  // Close-up artwork can cover whole edges. Require a continuous matte segment on another edge.
  if (borderCoverage < .65 && (borderCoverage < .15 || longestSideFraction < .45)) {
    softPink = true;
    if (scanBorder() < .40 || longestSideFraction < .50) return false;
  }
  for (let channel = 0; channel < 3; channel++) key[channel] /= samples;

  const distance = (i: number) => Math.max(
    Math.abs(data[i] - key[0]), Math.abs(data[i + 1] - key[1]), Math.abs(data[i + 2] - key[2]),
  );
  const backgroundRange = softPink ? 24 : BACKGROUND_RANGE;
  const removed = new Uint8Array(width * height);
  let hasSubject = false;
  for (let pixel = 0; pixel < removed.length; pixel++) {
    const i = pixel * 4;
    if (data[i + 3] >= OPAQUE && distance(i) <= backgroundRange) removed[pixel] = 1;
    else if (data[i + 3] >= 128 && distance(i) >= EDGE_RANGE) hasSubject = true;
  }
  if (!hasSubject) return false;

  for (let pixel = 0; pixel < removed.length; pixel++) {
    const i = pixel * 4;
    if (removed[pixel]) {
      data[i + 3] = 0;
      continue;
    }
    if (data[i + 3] < OPAQUE) continue;
    const delta = distance(i);
    if (delta >= EDGE_RANGE) continue;
    const x = pixel % width, y = Math.floor(pixel / width);
    const neighbors = [
      x > 0 ? pixel - 1 : pixel, x + 1 < width ? pixel + 1 : pixel,
      y > 0 ? pixel - width : pixel, y + 1 < height ? pixel + width : pixel,
    ];
    if (!neighbors.some((neighbor) => removed[neighbor])) continue;

    // Remove pink spill on the edge without resampling or changing the interior.
    const foregroundDistance = Math.max(EDGE_RANGE, ...neighbors.map((neighbor) =>
      data[neighbor * 4 + 3] >= OPAQUE ? distance(neighbor * 4) : 0));
    const coverage = delta / foregroundDistance;
    data[i + 3] = Math.round(data[i + 3] * coverage);
    for (let channel = 0; channel < 3; channel++) {
      data[i + channel] = (data[i + channel] - key[channel] * (1 - coverage)) / coverage;
    }
  }
  return true;
}
