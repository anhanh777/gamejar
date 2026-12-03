interface Bounds { left: number; top: number; right: number; bottom: number }
interface Component extends Bounds { pixels: number }
export interface BattleFraming { size: number; span: number; centerX: number; baseline: number }

export function subjectBounds({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): Bounds | undefined {
  const remaining = Uint8Array.from({ length: width * height }, (_, pixel) => Number(data[pixel * 4 + 3] >= 96));
  const stack = new Int32Array(remaining.length);
  const groups: Component[] = [];
  let largest = 0;
  for (let first = 0; first < remaining.length; first++) {
    if (!remaining[first]) continue;
    remaining[first] = 0;
    stack[0] = first;
    let top = 1;
    const group: Component = { left: width, top: height, right: 0, bottom: 0, pixels: 0 };
    while (top) {
      const pixel = stack[--top];
      const x = pixel % width, y = Math.floor(pixel / width);
      group.left = Math.min(group.left, x);
      group.top = Math.min(group.top, y);
      group.right = Math.max(group.right, x + 1);
      group.bottom = Math.max(group.bottom, y + 1);
      group.pixels++;
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const next = row * width + col;
          if (!remaining[next]) continue;
          remaining[next] = 0;
          stack[top++] = next;
        }
      }
    }
    largest = Math.max(largest, group.pixels);
    groups.push(group);
  }
  if (!largest) return undefined;
  const minPixels = largest * .025;
  let left = width, top = height, right = 0, bottom = 0;
  for (const group of groups) {
    if (group.pixels < minPixels) continue;
    left = Math.min(left, group.left);
    top = Math.min(top, group.top);
    right = Math.max(right, group.right);
    bottom = Math.max(bottom, group.bottom);
  }
  return { left, top, right, bottom };
}

export function describeFraming(bounds: Bounds, anchorX: number, anchorY: number): BattleFraming {
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  return {
    size: Math.sqrt(width * height),
    span: Math.max(width, height),
    centerX: (bounds.left + bounds.right) / 2 - anchorX,
    baseline: bounds.bottom - anchorY,
  };
}

export function typicalFraming(frames: BattleFraming[]): BattleFraming | undefined {
  if (!frames.length) return undefined;
  function median(key: keyof BattleFraming) {
    const sorted = frames.map((entry) => entry[key]).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
  }
  return { size: median('size'), span: median('span'), centerX: median('centerX'), baseline: median('baseline') };
}

export function standingFraming(frame: BattleFraming, frameSize: number, battleSize: number): BattleFraming {
  const nominal = battleSize / frameSize;
  const minimumSpan = battleSize * .88;
  const scale = Math.max(nominal, minimumSpan / frame.span);
  const zoomed = scale > nominal;
  return {
    size: frame.size * scale,
    span: frame.span * scale,
    centerX: zoomed ? 0 : frame.centerX * nominal,
    baseline: zoomed ? 0 : frame.baseline * nominal,
  };
}

export function matchFraming(pose: BattleFraming, reference: BattleFraming) {
  const scale = reference.size / pose.size;
  return { scale, x: reference.centerX - pose.centerX * scale, y: reference.baseline - pose.baseline * scale };
}
