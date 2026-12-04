import { useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
import type { SkillVideoEffect } from '../types/game';
import { skillVideoLength } from '../services/skillArtwork';
import { drawSkillEffect, loadSkillArt } from '../services/skillEffects';
import { drawSkillVideo, loadSkillVideo } from '../services/skillVideoEffect';
import { decodeArtwork, imageSource, type StudioImages } from '../services/studioArtwork';

const WIDTH = 200;
const HEIGHT = 92;
const CASTER = { x: 54, y: 74 };
const TARGET = { x: 146, y: 74 };
const ORIGINAL_DURATION = 720;

export function SkillEffectPreview({ name, templateId, support, effect, images, playback, onPlay }: {
  name: string;
  templateId: number;
  support: boolean;
  effect?: SkillVideoEffect;
  images: StudioImages;
  playback?: object;
  onPlay: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    let cancelled = false;
    let animation = 0;

    function drawOriginal(progress: number) {
      if (!ctx) return;
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      drawSkillEffect(ctx, templateId, CASTER, TARGET, progress, support);
    }

    function drawCustom(frames: HTMLImageElement[], elapsed: number) {
      if (!ctx || !effect) return;
      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      drawSkillVideo(ctx, effect, frames, elapsed, CASTER, TARGET);
    }

    async function render() {
      const posterTime = Math.floor((effect?.frames.length ?? 0) / 2) * (effect?.frameMs ?? 0);
      const posterId = effect?.frames[Math.floor(effect.frames.length / 2)];
      const posterUrl = imageSource(images, posterId);
      const [, poster] = await Promise.all([
        loadSkillArt(Math.floor(templateId / 10)),
        posterUrl ? decodeArtwork(posterUrl) : null,
      ]);
      if (cancelled) return;
      const drawPoster = () => poster ? drawCustom([poster], posterTime) : drawOriginal(.48);
      drawPoster();
      if (!playback) return;

      const frames = effect ? await loadSkillVideo(effect, images) : null;
      if (cancelled) return;
      const duration = frames?.length ? skillVideoLength(effect) : ORIGINAL_DURATION;
      const start = performance.now();
      function tick(now: number) {
        const elapsed = now - start;
        if (elapsed >= duration) {
          drawPoster();
          return;
        }
        if (frames?.length) drawCustom(frames, elapsed);
        else drawOriginal(elapsed / duration);
        animation = requestAnimationFrame(tick);
      }
      animation = requestAnimationFrame(tick);
    }

    void render();
    return () => {
      cancelled = true;
      cancelAnimationFrame(animation);
    };
  }, [effect, images, playback, support, templateId]);

  return <button type="button" className="skill-effect-preview"
    aria-label={'Phát hiệu ứng ' + name} title={'Phát hiệu ứng ' + name} onClick={onPlay}
    onPointerEnter={(event) => {
      if (event.pointerType === 'mouse' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) onPlay();
    }}>
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} aria-hidden="true" />
    <Play className="skill-effect-play" size={16} aria-hidden="true" />
  </button>;
}
