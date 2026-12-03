import type { SkillVideoEffect } from '../types/game';
import { frameIndex } from './battleAnimation';
import { skillVideoLength } from './skillArtwork';
import { decodeArtwork, imageSource } from './studioArtwork';
import type { StudioImages } from './studioArtwork';

interface Point { x: number; y: number }
interface VideoFrames {
  images: StudioImages;
  pending: Promise<HTMLImageElement[] | null>;
  decoded?: HTMLImageElement[] | null;
}

const cache = new WeakMap<SkillVideoEffect, VideoFrames>();

export function loadSkillVideo(effect: SkillVideoEffect, images: StudioImages) {
  const existing = cache.get(effect);
  if (existing?.images === images) return existing.pending;
  const pending = Promise.all(effect.frames.map((id) => {
    const url = imageSource(images, id);
    return url ? decodeArtwork(url) : null;
  })).then((frames) => frames.every((frame) => frame !== null) ? frames : null);
  const entry = { images, pending } as VideoFrames;
  cache.set(effect, entry);
  void pending.then((frames) => { entry.decoded = frames; });
  return pending;
}

export function loadedSkillVideo(effect: SkillVideoEffect, images: StudioImages) {
  const entry = cache.get(effect);
  if (entry?.images === images) return entry.decoded;
}

export function drawSkillVideo(ctx: CanvasRenderingContext2D, effect: SkillVideoEffect, frames: HTMLImageElement[],
  elapsed: number, from: Point, to: Point) {
  const duration = skillVideoLength(effect);
  if (!frames.length || elapsed >= duration) return;
  const image = frames[frameIndex(frames.length, effect.frameMs, elapsed, false)];
  const travel = effect.placement === 'projectile' ? Math.min(1, elapsed / (duration * .45))
    : effect.placement === 'target' ? 1 : 0;
  const x = from.x + (to.x - from.x) * travel;
  const y = from.y + (to.y - from.y) * travel - 31;
  const scale = 90 / Math.max(image.naturalWidth, image.naturalHeight);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));
  if (from.x > to.x) ctx.scale(-1, 1);
  ctx.drawImage(image, -Math.floor(width / 2), -Math.floor(height / 2), width, height);
  ctx.restore();
}
