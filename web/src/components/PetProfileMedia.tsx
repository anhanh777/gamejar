import { useEffect, useRef } from 'react';
import { drawSkillEffect, loadSkillArt } from '../services/skillEffects';
import { drawBattleArtwork, loadBattleArtwork } from '../services/battleArtwork';
import type { BattleAnimations, BattlePose, SkillVideoEffect } from '../types/game';
import type { StudioImages } from '../services/studioArtwork';
import { drawSkillVideo, loadSkillVideo } from '../services/skillVideoEffect';

interface PetProfileMediaProps {
  spriteId: number;
  imageUrl?: string;
  targetSpriteId?: number;
  targetImageUrl?: string;
  animations?: BattleAnimations;
  targetAnimations?: BattleAnimations;
  images?: StudioImages;
  effectId?: number;
  videoEffect?: SkillVideoEffect;
  support?: boolean;
  motion: BattlePose;
  replay: number;
}

export function PetProfileMedia({ spriteId, imageUrl, targetSpriteId, targetImageUrl, animations, targetAnimations, images,
  effectId, videoEffect, support, motion, replay }: PetProfileMediaProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 320, 128);
    void Promise.all([
      loadBattleArtwork(spriteId, imageUrl, animations, images),
      targetSpriteId === undefined ? null : loadBattleArtwork(targetSpriteId, targetImageUrl, targetAnimations, images),
      effectId === undefined ? null : loadSkillArt(Math.floor(effectId / 10)),
      videoEffect && images ? loadSkillVideo(videoEffect, images) : null,
    ]).then(([sprite, target, , video]) => {
      if (cancelled) return;
      const start = performance.now();
      const sequence = sprite.poses[motion];
      const poseDuration = sequence ? sequence.frames.length * sequence.frameMs : 780;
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
        if (target) drawBattleArtwork(ctx, target, 'idle', elapsed, elapsed, tick % 4, 246, 92);
        drawBattleArtwork(ctx, sprite, elapsed < poseDuration ? motion : 'idle', elapsed, elapsed, tick % 4,
          x + lunge + shake, 98, Boolean(target));
        if (videoEffect && video) {
          drawSkillVideo(ctx, videoEffect, video, elapsed, { x, y: 98 }, { x: 246, y: 92 });
        } else if (effectId !== undefined && progress < 1) {
          drawSkillEffect(ctx, effectId, { x, y: 98 }, { x: 246, y: 92 }, progress, Boolean(support));
        }
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [spriteId, imageUrl, targetSpriteId, targetImageUrl, animations, targetAnimations, images, effectId, videoEffect, support, motion, replay]);

  return <canvas ref={canvas} className="pet-profile-preview pixel-canvas" width={320} height={128}
    role="img" aria-label={effectId === undefined ? 'Xem trước chuyển động sủng vật' : 'Xem trước hiệu ứng trên sủng vật đích'} />;
}
