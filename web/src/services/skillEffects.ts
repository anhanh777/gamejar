type Point = { x: number; y: number };
type Motif = 'claw' | 'orb' | 'bolt' | 'beam' | 'ring' | 'helix' | 'bloom' | 'rain' | 'pillar' | 'shield'
  | 'wave' | 'burst' | 'crescent' | 'lattice' | 'rune' | 'dash' | 'vortex' | 'spike' | 'meteor' | 'focus';

// Each row follows the ten skill IDs for that element in db.mid.
const MOTIFS: readonly (readonly Motif[])[] = [
  ['claw', 'orb', 'burst', 'rain', 'rune', 'focus', 'crescent', 'helix', 'vortex', 'meteor'],
  ['helix', 'beam', 'lattice', 'bloom', 'shield', 'rune', 'crescent', 'rain', 'vortex', 'pillar'],
  ['wave', 'shield', 'helix', 'spike', 'rune', 'lattice', 'burst', 'pillar', 'vortex', 'meteor'],
  ['orb', 'spike', 'rain', 'pillar', 'rune', 'shield', 'vortex', 'bloom', 'lattice', 'beam'],
  ['bolt', 'dash', 'ring', 'wave', 'pillar', 'helix', 'burst', 'rain', 'beam', 'lattice'],
  ['spike', 'rune', 'orb', 'vortex', 'focus', 'helix', 'rain', 'lattice', 'bloom', 'pillar'],
  ['crescent', 'wave', 'ring', 'vortex', 'focus', 'shield', 'dash', 'helix', 'rune', 'rain'],
];

// Additional cues in effect.mid point to body flashes, pulses or layers in speffect.mid.
// Preserve their target side and order with web-native accents.
const CUES: Partial<Record<number, readonly number[]>> = {
  2: [12], 4: [9, 1], 5: [9, 1], 8: [12], 11: [-9], 12: [8], 15: [9], 17: [-9],
  21: [-9], 23: [8], 24: [1], 25: [7, 1], 26: [8], 27: [-9], 32: [9], 34: [7], 35: [7, 1],
  37: [9, 8], 38: [9], 41: [7], 42: [-9], 43: [7], 44: [9, 1], 45: [9, 1], 47: [7], 48: [-9],
  50: [9], 51: [9, 1], 52: [9, -9], 53: [9], 54: [9], 55: [12], 56: [9, 9], 57: [12, 1],
  58: [1, -9], 61: [1], 62: [9, -1], 64: [-9, -1], 65: [-9, -1], 67: [1], 68: [9, -1],
};

const PALETTES = [
  ['#ff773d', '#ffc273', '#fff2b1'], ['#74d74f', '#bdf98b', '#f2ffc9'], ['#cf8c54', '#f2bf88', '#ffebc2'],
  ['#4ab7ff', '#85e1ff', '#e7fbff'], ['#ffc83c', '#fff18c', '#fffad7'], ['#9d64e8', '#d199ff', '#f9d9ff'],
  ['#56d4c9', '#9bf8e5', '#e4fff8'],
];
const TAU = Math.PI * 2;

export function drawSkillEffect(ctx: CanvasRenderingContext2D, id: number, from: Point, to: Point, progress: number, unit: number, preview = false) {
  const element = Math.floor(id / 10);
  const motif = MOTIFS[element]?.[id % 10];
  if (!motif) return;
  const [color, light, bright] = PALETTES[element];
  const t = Math.max(0, Math.min(1, progress));
  const zoom = preview ? 1 : 1 + Math.floor((id % 10) / 3) * 0.11;
  const size = unit * zoom;
  const position = { x: from.x + (to.x - from.x) * Math.min(1, t * 1.65), y: from.y + (to.y - from.y) * Math.min(1, t * 1.65) };
  const anchor = motif === 'shield' || motif === 'focus' ? from : to;
  const turn = t * TAU;
  const pulse = Math.sin(Math.PI * t);
  const phase = id % 4 * 0.4;

  ctx.save();
  ctx.translate(anchor.x, anchor.y);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = light;
  ctx.fillStyle = color;
  ctx.lineWidth = 0.14;
  ctx.globalAlpha *= preview ? 1 : Math.min(1, (1 - t) * 4 + 0.22);

  const outline = (points: readonly (readonly [number, number])[], close = false) => {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
    if (close) {
      ctx.closePath();
      ctx.fill();
    }
    ctx.stroke();
  };
  const arc = (x: number, y: number, radius: number, start = 0, end = TAU) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, start, end);
    ctx.stroke();
  };
  const gem = (x: number, y: number, radius: number) => outline([[x, y - radius], [x + radius * 0.6, y], [x, y + radius], [x - radius * 0.6, y]], true);
  const radial = (count: number, radius: number, offset: number, draw: (x: number, y: number, angle: number) => void) => {
    for (let i = 0; i < count; i++) {
      const angle = offset + i * TAU / count;
      draw(Math.cos(angle) * radius, Math.sin(angle) * radius, angle);
    }
  };

  ctx.save();
  switch (motif) {
    case 'claw':
      ctx.rotate(-0.2 + t * 0.35);
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.47;
        outline([[x - 0.8, 0.76], [x + 0.22, -0.88], [x + 0.61, -1.03], [x + 0.28, -0.33]], true);
      }
      break;
    case 'orb': {
      const x = (position.x - to.x) / size;
      const y = (position.y - to.y) / size;
      ctx.translate(x, y);
      ctx.fillStyle = bright;
      arc(0, 0, 0.67 + pulse * 0.23);
      gem(0, 0, 0.38);
      radial(4, 1.1, turn, (a, b) => gem(a, b, 0.18));
      break;
    }
    case 'bolt':
      outline([[-0.28, -1.35], [0.65, -1.35], [0.12, -0.23], [0.76, -0.32], [-0.45, 1.24], [-0.12, 0.07], [-0.69, 0.22]], true);
      arc(0, 0.65, 0.89 * (0.5 + pulse), 0.09, 2.8);
      break;
    case 'beam': {
      const start = preview ? -1.18 : (from.x - to.x) / size;
      const height = preview ? 0 : (from.y - to.y) / size;
      outline([[start, height], [0.7, -0.22 - pulse * 0.25], [1.23, 0], [0.7, 0.22 + pulse * 0.25]], true);
      ctx.strokeStyle = bright;
      outline([[start, height], [1.03, 0]]);
      arc(0.48, 0, 0.61 + 0.35 * pulse);
      break;
    }
    case 'ring':
      arc(0, 0, 0.46 + t * 0.52);
      arc(0, 0, 0.88 + t * 0.4, turn, turn + Math.PI * 1.7);
      radial(4, 1.14, turn * 0.6, (x, y) => gem(x, y, 0.15));
      break;
    case 'helix':
      for (let lane = 0; lane < 2; lane++) {
        const points: [number, number][] = [];
        for (let i = 0; i <= 14; i++) points.push([Math.sin(i * 0.66 + turn + lane * Math.PI) * 0.78, 1.1 - i * 0.16]);
        outline(points);
      }
      break;
    case 'bloom':
      radial(6, 0.61 + pulse * 0.12, turn * 0.34, (x, y, angle) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(angle + Math.PI / 2);
        gem(0, 0, 0.52); ctx.restore();
      });
      ctx.fillStyle = bright;
      gem(0, 0, 0.23);
      break;
    case 'rain':
      for (let i = 0; i < 6; i++) {
        const x = -1.05 + i * 0.42;
        const y = ((t * 2.7 + i * 0.41) % 2.4) - 1.16;
        gem(x + y * 0.23, y, i % 2 ? 0.28 : 0.45);
      }
      break;
    case 'pillar':
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.53;
        const h = (i === 0 ? 1.9 : 1.2) * (0.55 + pulse * 0.45);
        outline([[x - 0.18, 0.84], [x - 0.16, 0.64 - h], [x, 0.46 - h], [x + 0.16, 0.64 - h], [x + 0.18, 0.84]], true);
      }
      break;
    case 'shield':
      outline([[0, -1.04], [0.94, -0.68], [0.74, 0.36], [0, 1.02], [-0.74, 0.36], [-0.94, -0.68]], true);
      ctx.strokeStyle = bright;
      outline([[-0.38, 0], [-0.07, 0.3], [0.47, -0.28]]);
      arc(0, 0, 1.26 + pulse * 0.15, turn * 0.4, turn * 0.4 + 2.1);
      break;
    case 'wave':
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(-1.13, i * 0.47 + 0.19);
        ctx.bezierCurveTo(-0.55, i * 0.47 - pulse, 0.25, i * 0.44 + pulse, 1.2, i * 0.42 - 0.19);
        ctx.stroke();
      }
      break;
    case 'burst': {
      const points: [number, number][] = [];
      radial(14, 1, phase + t, (x, y, angle) => {
        points.push([x * (0.83 + pulse * 0.38), y * (0.83 + pulse * 0.38)]);
        points.push([Math.cos(angle + 0.22) * 0.42, Math.sin(angle + 0.22) * 0.42]);
      });
      outline(points, true);
      gem(0.1, 0, 0.34);
      break;
    }
    case 'crescent':
      ctx.rotate(turn * 0.3 + phase);
      ctx.beginPath();
      ctx.moveTo(-0.82, -0.9);
      ctx.quadraticCurveTo(1.88, -0.46, 0.36, 1.07);
      ctx.quadraticCurveTo(0.95, 0.07, -0.82, -0.9);
      ctx.fill(); ctx.stroke();
      arc(-0.12, -0.04, 0.79, -0.8, 1.15);
      break;
    case 'lattice':
      ctx.rotate(phase * 0.5 + t * 0.3);
      gem(0, 0, 1.16);
      gem(0, 0, 0.61);
      outline([[-1.17, 0], [1.17, 0]]);
      outline([[0, -1.17], [0, 1.17]]);
      break;
    case 'rune':
      arc(0, 0, 1.08);
      ctx.rotate(turn * 0.4 + phase);
      outline([[0, -0.89], [0.79, 0.53], [-0.79, 0.53]], true);
      ctx.fillStyle = bright;
      gem(0, 0.07, 0.28);
      radial(3, 1.2, -Math.PI / 2, (x, y) => gem(x, y, 0.13));
      break;
    case 'dash': {
      const shift = preview ? 0 : (position.x - to.x) / size;
      for (let i = -1; i <= 1; i++) {
        outline([[shift - 1.13, i * 0.52], [shift + 0.37, i * 0.33 - 0.2], [shift + 1.14, i * 0.33], [shift + 0.37, i * 0.33 + 0.2]], true);
      }
      break;
    }
    case 'vortex':
      for (let i = 0; i < 4; i++) arc(0, 0, 0.3 + i * 0.25, turn + i, turn + i + Math.PI * 1.34);
      gem(0, 0, 0.23);
      break;
    case 'spike':
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.56;
        outline([[x - 0.43, 0.82], [x + i * 0.23, -0.96 + Math.abs(i) * 0.53], [x + 0.4, 0.82]], true);
      }
      break;
    case 'meteor':
      ctx.rotate(-0.44);
      ctx.translate(0, (t - 0.5) * 1.1);
      outline([[0, 0.91], [-0.58, 0.19], [-0.27, -1.05], [0, -0.37], [0.47, -1.18], [0.58, 0.17]], true);
      ctx.fillStyle = bright;
      gem(0, 0.27, 0.38);
      break;
    case 'focus':
      radial(5, 0.64 + pulse * 0.26, turn + phase, (x, y) => gem(x, y, 0.24));
      ctx.fillStyle = bright;
      gem(0, 0, 0.49);
      break;
  }
  ctx.restore();

  if (!preview) {
    ctx.strokeStyle = bright;
    CUES[id]?.forEach((cue, index) => {
      if (t < 0.26 + index * 0.19) return;
      const side = cue > 0 ? to : from;
      const x = (side.x - anchor.x) / size;
      const y = (side.y - anchor.y) / size;
      if (Math.abs(cue) === 9 || Math.abs(cue) === 12) arc(x, y, 0.5 + pulse * 0.87 + index * 0.19);
      else gem(x + (index - 0.5) * 0.53, y - 0.97 + pulse * 0.2, 0.31);
    });
  }
  ctx.restore();
}
