import { useEffect, useRef } from 'react';
import { drawSkillEffect, loadSkillArt } from '../services/skillEffects';
import { drawEntitySprite, loadEntitySprite } from '../services/spriteRenderer';

interface PetProfileMediaProps {
  spriteId: number;
  imageUrl?: string;
  targetSpriteId?: number;
  targetImageUrl?: string;
  effectId?: number;
  support?: boolean;
  motion: 'idle' | 'attack' | 'hit';
  replay: number;
}

export function PetProfileMedia({ spriteId, imageUrl, targetSpriteId, targetImageUrl, effectId, support, motion, replay }: PetProfileMediaProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 320, 128);
    void Promise.all([
      loadEntitySprite(spriteId, imageUrl),
      targetSpriteId === undefined ? null : loadEntitySprite(targetSpriteId, targetImageUrl),
      effectId === undefined ? null : loadSkillArt(Math.floor(effectId / 10)),
    ]).then(([sprite, target]) => {
      if (cancelled) return;
      const start = performance.now();
      function draw(now: number) {
        if (!ctx) return;
        const elapsed = now - start;
        const tick = Math.floor(elapsed / 110);
        const progress = Math.min(1, elapsed / 780);
        const x = target ? 77 : 160;
        const lunge = motion === 'attack' && effectId === undefined ? Math.round(Math.sin(progress * Math.PI) * 23) : 0;
        const shake = motion === 'hit' && progress > .25 && progress < .8 ? (tick % 2 ? 4 : -4) : 0;
        ctx.clearRect(0, 0, 320, 128);
        ctx.imageSmoothingEnabled = false;
        if (target) drawEntitySprite(ctx, target, tick % 4, 246, 92);
        if (sprite) drawEntitySprite(ctx, sprite, tick % 4, x + lunge + shake, 98, Boolean(target));
        if (effectId !== undefined && progress < 1) {
          drawSkillEffect(ctx, effectId, { x, y: 98 }, { x: 246, y: 92 }, progress, Boolean(support));
        }
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [spriteId, imageUrl, targetSpriteId, targetImageUrl, effectId, support, motion, replay]);

  return <canvas ref={canvas} className="pet-profile-preview pixel-canvas" width={320} height={128}
    role="img" aria-label={effectId === undefined ? 'Xem trước chuyển động sủng vật' : 'Xem trước hiệu ứng trên sủng vật đích'} />;
}
