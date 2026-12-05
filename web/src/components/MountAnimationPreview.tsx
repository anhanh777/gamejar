import { useEffect, useRef, useState } from 'react';
import { drawSpriteFrame, loadFullSprite } from '../services/spriteRenderer';
import { MOUNT_DIRECTIONS, MOUNT_FRAME_SIZE, MOUNT_POSES, MOUNT_TICK_MS, mountSequence, originalMounts,
  type MountAction, type MountDirection, type MountSequence } from '../services/mountProfiles';
import { decodeArtwork, imageSource, type StudioImages } from '../services/studioArtwork';
import type { MountProfile } from '../types/game';
import { SpritePreview } from './SpritePreview';

const menuSprite = 260; // game.h.bm selects one of its four unlocked animations.
type NativeMount = typeof originalMounts[number];
const directions = ['Xuống', 'Phải', 'Lên', 'Trái'] as const;

export function NativeMountPortrait({ mount }: { mount: NativeMount }) {
  return <MountAnimation spriteId={menuSprite} animation={mount.menuAnimation} menu />;
}

export function MountRidePreview({ profile, images }: { profile: MountProfile; images: StudioImages }) {
  const [direction, setDirection] = useState(1);
  const [moving, setMoving] = useState(true);
  return <div className="mount-ride-preview">
    <MountRideFrame profile={profile} images={images} action={moving ? 'move' : 'idle'}
      direction={MOUNT_DIRECTIONS[direction === 3 ? 1 : direction]} flip={direction === 3} />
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

export function MountRideFrame({ profile, images, action, direction, flip = false }: {
  profile: MountProfile; images: StudioImages; action: MountAction; direction: MountDirection; flip?: boolean;
}) {
  const label = 'Nhân vật cưỡi ' + (profile.name.trim() || 'thú cưỡi mới') + ' trên bản đồ';
  const native = originalMounts.find(({ id }) => id === profile.id);
  const sequence = mountSequence(profile, action, direction);
  if (sequence) return <UploadedMountAnimation sequence={sequence} images={images} flip={flip} label={label} />;
  if (native) {
    const animation = MOUNT_POSES.indexOf(action) * MOUNT_DIRECTIONS.length + MOUNT_DIRECTIONS.indexOf(direction);
    return <MountAnimation spriteId={native.rideSprite} animation={animation} flip={flip} label={label} />;
  }
  return <SpritePreview spriteId={profile.spriteId ?? -1} imageUrl={imageSource(images, profile.assetId)} size={96} fitArtwork />;
}

function UploadedMountAnimation({ sequence, images, flip, label }: {
  sequence: MountSequence; images: StudioImages; flip: boolean; label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 96, 96);
    let cancelled = false;
    let timer: number | undefined;
    void Promise.all(sequence.frames.map((id) => decodeArtwork(imageSource(images, id) ?? ''))).then((frames) => {
      if (cancelled) return;
      let index = 0;
      function draw() {
        if (!ctx) return;
        ctx.clearRect(0, 0, 96, 96);
        const frame = frames[index];
        if (frame) {
          const scale = MOUNT_FRAME_SIZE / Math.max(frame.naturalWidth, frame.naturalHeight);
          const width = Math.max(1, Math.round(frame.naturalWidth * scale));
          const height = Math.max(1, Math.round(frame.naturalHeight * scale));
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.translate(48, 87);
          if (flip) ctx.scale(-1, 1);
          ctx.drawImage(frame, -Math.ceil(width / 2), -height, width, height);
          ctx.restore();
        }
        index = (index + 1) % frames.length;
        if (frames.length > 1) timer = window.setTimeout(draw, sequence.frameMs);
      }
      draw();
    });
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [sequence, images, flip]);
  return <canvas ref={canvas} width={96} height={96} className="pixel-canvas mount-animation"
    role="img" aria-label={label} data-menu={false} />;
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
        const duration = Math.max(1, steps[step]) * MOUNT_TICK_MS;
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
