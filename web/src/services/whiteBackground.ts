export function removeWhiteBackground(
  { data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>,
  videoFrame = false,
): boolean {
  if (width < 3 || height < 3) return false;

  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(seen.length);
  let count = 0;
  function add(pixel: number) {
    if (seen[pixel]) return;
    const i = pixel * 4;
    if (data[i + 3] < 250 || Math.min(data[i], data[i + 1], data[i + 2]) < 244) return;
    seen[pixel] = 1;
    queue[count++] = pixel;
  }
  for (let x = 0; x < width; x++) {
    add(x);
    add((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    add(y * width);
    add(y * width + width - 1);
  }
  if (count < (2 * (width + height) - 4) * .15) return false;

  function spread(start: number) {
    for (let head = start; head < count; head++) {
      const pixel = queue[head];
      const x = pixel % width;
      if (x > 0) add(pixel - 1);
      if (x + 1 < width) add(pixel + 1);
      if (pixel >= width) add(pixel - width);
      if (pixel < seen.length - width) add(pixel + width);
    }
  }
  spread(0);
  const hasSubject = seen.some((removed, pixel) => {
    const i = pixel * 4;
    return !removed && data[i + 3] >= 128 && Math.min(data[i], data[i + 1], data[i + 2]) < 230;
  });
  if (!hasSubject && !(videoFrame && count === seen.length)) return false;
  if (videoFrame) {
    // Compression can close a narrow gap between limbs. Clear large white pockets while keeping small highlights.
    const bigGap = Math.max(12, (seen.length - count) * .06);
    for (let pixel = 0; pixel < seen.length; pixel++) {
      const start = count;
      add(pixel);
      if (start === count) continue;
      spread(start);
      if (count - start < bigGap) {
        for (let index = start; index < count; index++) seen[queue[index]] = 2;
      }
    }
  }
  for (let index = 0; index < count; index++) {
    if (seen[queue[index]] === 1) data[queue[index] * 4 + 3] = 0;
  }
  return true;
}
