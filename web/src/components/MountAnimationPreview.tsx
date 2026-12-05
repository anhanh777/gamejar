import { useEffect, useRef, useState } from 'react';
import { drawSpriteFrame, loadFullSprite } from '../services/spriteRenderer';
import { originalMounts } from '../services/mountProfiles';

const jarTickMs = 66; // an.A / an.B and game.e set the original game tick.
const menuSprite = 260; // game.h.bm selects one of its four unlocked animations.
type NativeMount = typeof originalMounts[number];
const directions = ['Xuống', 'Phải', 'Lên', 'Trái'] as const;

export function NativeMountPortrait({ mount }: { mount: NativeMount }) {
  return <MountAnimation spriteId={menuSprite} animation={mount.menuAnimation} menu />;
}

export function MountRidePreview({ mount }: { mount: NativeMount }) {
  const [direction, setDirection] = useState(1);
  const [moving, setMoving] = useState(true);
  // game.g.b uses right-facing art for left and mirrors it in the renderer.
  const animation = (moving ? 3 : 0) + (direction === 3 ? 1 : direction);

  return <div className="mount-ride-preview">
    <MountAnimation spriteId={mount.rideSprite} animation={animation} flip={direction === 3}
      label={'Nhân vật cưỡi ' + mount.name + ' trên bản đồ'} />
    <div className="manager-filters">
      <label className="settings-field">Trạng thái<select value={moving ? 'move' : 'idle'}
        onChange={(event) => setMoving(event.target.value === 'move')}>
        <option value="idle">Đứng</option><option value="move">Di chuyển</option>
      </select></label>
      <label className="settings-field">Hướng<select value={direction} onChange={(event) => setDirection(Number(event.target.value))}>
        {directions.map((name, index) => <option value={index} key={name}>{name}</option>)}
      </select></label>
    </div>
  </div>;
}

function MountAnimation({ spriteId, animation, menu = false, flip = false, label }: {
  spriteId: number;
  animation: number;
  menu?: boolean;
  flip?: boolean;
  label?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const size = menu ? 64 : 96;

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    let cancelled = false;
    let timer: number | undefined;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    setFailed(false);
    void loadFullSprite(spriteId).then((sprite) => {
      if (cancelled) return;
      const steps = sprite?.def.anims?.[animation];
      if (!sprite || !steps?.length) {
        ctx.clearRect(0, 0, size, size);
        setFailed(true);
        return;
      }
      // Menu sprites have a single part anchored at the upper left; riding sprites use a foot anchor.
      const part = (sprite.def.frames?.[steps[1]]?.[0] ?? 0) * 5;
      const x = menu ? (size - (sprite.def.parts?.[part + 3] ?? size)) / 2 : size / 2;
      const y = menu ? (size - (sprite.def.parts?.[part + 4] ?? size)) / 2 + 2 : size - 9;
      let step = 0;
      function draw() {
        if (!sprite || !steps || !ctx) return;
        ctx.clearRect(0, 0, size, size);
        ctx.imageSmoothingEnabled = false;
        drawSpriteFrame(ctx, sprite, steps[step + 1], x, y, flip);
        if (menu && reducedMotion.matches) return;
        const duration = Math.max(1, steps[step]) * jarTickMs;
        step = (step + 2) % steps.length;
        timer = window.setTimeout(draw, duration);
      }
      draw();
      if (menu) {
        const reset = () => { window.clearTimeout(timer); step = 0; draw(); };
        reducedMotion.addEventListener('change', reset);
        removeListener = () => reducedMotion.removeEventListener('change', reset);
      }
    });
    let removeListener: (() => void) | undefined;
    return () => { cancelled = true; window.clearTimeout(timer); removeListener?.(); };
  }, [spriteId, animation, menu, flip, size]);

  return <canvas ref={canvas} width={size} height={size} className="pixel-canvas mount-animation"
    role={label || failed ? 'img' : undefined} aria-label={failed ? 'Không tải được sprite JAR' : label}
    aria-hidden={!label && !failed} data-menu={menu} />;
}
