import { useEffect, useRef } from 'react';
import { drawSkillEffect, loadSkillArt } from '../services/skillEffects';
import { drawBattleArtwork, HIGH_DETAIL_DENSITY, loadBattleArtwork } from '../services/battleArtwork';
import type { BattleAnimations, BattleDetail, BattleFacing, BattlePose, SkillVideoEffect } from '../types/game';
import type { StudioImages } from '../services/studioArtwork';
import { drawSkillVideo, loadSkillVideo } from '../services/skillVideoEffect';

interface PetProfileMediaProps {
  spriteId: number;
  imageUrl?: string;
  targetSpriteId?: number;
  targetImageUrl?: string;
  animations?: BattleAnimations;
  targetAnimations?: BattleAnimations;
  battleHeight?: number;
  targetBattleHeight?: number;
  battleFacing?: BattleFacing;
  targetBattleFacing?: BattleFacing;
  battleDetail?: BattleDetail;
  targetBattleDetail?: BattleDetail;
  staticOnly?: boolean;
  jarPreview?: boolean;
  images?: StudioImages;
  effectId?: number;
  videoEffect?: SkillVideoEffect;
  support?: boolean;
  motion: BattlePose;
  replay: number;
}

export function PetProfileMedia({ spriteId, imageUrl, targetSpriteId, targetImageUrl, animations, targetAnimations, images,
  battleHeight, targetBattleHeight, battleFacing, targetBattleFacing, battleDetail, targetBattleDetail, staticOnly, jarPreview,
  effectId, videoEffect, support, motion, replay }: PetProfileMediaProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const width = jarPreview ? 240 : 320;
  const height = jarPreview ? 320 : 128;
  const density = !jarPreview && (battleDetail === 'high' || targetBattleDetail === 'high') ? HIGH_DETAIL_DENSITY : 1;
  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.clearRect(0, 0, width, height);
    void Promise.all([
      loadBattleArtwork(spriteId, imageUrl, animations, images, battleHeight, battleFacing, battleDetail, jarPreview),
      targetSpriteId === undefined ? null : loadBattleArtwork(targetSpriteId, targetImageUrl, targetAnimations,
        images, targetBattleHeight, targetBattleFacing, targetBattleDetail, jarPreview),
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
        const x = jarPreview ? 55 : target ? 77 : 160;
        const allyY = jarPreview ? 221 : Math.max(98, Math.ceil(sprite.anchorY / sprite.density) + 4);
        const enemyX = jarPreview ? 177 : 246;
        const enemyY = jarPreview ? 103 : Math.max(92, target ? Math.ceil(target.anchorY / target.density) + 4 : 0);
        const lunge = !jarPreview && motion === 'attack' && effectId === undefined ? Math.round(Math.sin(progress * Math.PI) * 23) : 0;
        const shake = !jarPreview && motion === 'hit' && progress > .25 && progress < .8 ? (tick % 2 ? 4 : -4) : 0;
        ctx.clearRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = false;
        if (jarPreview) {
          ctx.fillStyle = '#20354b';
          for (const [groundX, groundY] of [[x, allyY], [enemyX, enemyY]]) {
            ctx.beginPath();
            ctx.ellipse(groundX, groundY + 3, 34, 7, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (target) drawBattleArtwork(ctx, target, 'idle', elapsed, elapsed, tick % 4, enemyX, enemyY);
        drawBattleArtwork(ctx, sprite, elapsed < poseDuration ? motion : 'idle', elapsed, elapsed, tick % 4,
          x + lunge + shake, allyY, true, staticOnly);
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
  }, [spriteId, imageUrl, targetSpriteId, targetImageUrl, animations, targetAnimations, images, battleHeight,
    targetBattleHeight, battleFacing, targetBattleFacing, battleDetail, targetBattleDetail,
    staticOnly, jarPreview, width, height, density, effectId, videoEffect, support, motion, replay]);

  return <canvas ref={canvas} className={'pet-profile-preview pixel-canvas' + (jarPreview ? ' pet-jar-preview' : '')}
    width={width * density} height={height * density} role="img" aria-label={jarPreview ? 'Xem trước JAR 240 × 320' :
      effectId === undefined ? 'Xem trước chuyển động sủng vật' : 'Xem trước hiệu ứng trên sủng vật đích'} />;
}
