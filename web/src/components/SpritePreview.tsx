import React, { useEffect, useRef } from 'react';
import { subjectBounds } from '../services/battleFraming';
import { drawEntitySprite, loadEntitySprite } from '../services/spriteRenderer';

interface SpritePreviewProps {
  spriteId: number;
  size?: number;
  frameIdx?: number;
  imageUrl?: string;
  fitArtwork?: boolean;
}

function drawFittedArtwork(ctx: CanvasRenderingContext2D, image: HTMLImageElement) {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  const ratio = Math.min(1, 160 / Math.max(sourceWidth, sourceHeight));
  const sample = document.createElement('canvas');
  sample.width = Math.max(1, Math.round(sourceWidth * ratio));
  sample.height = Math.max(1, Math.round(sourceHeight * ratio));
  const probe = sample.getContext('2d', { willReadFrequently: true });
  if (!probe) return false;
  probe.imageSmoothingQuality = 'high';
  probe.drawImage(image, 0, 0, sample.width, sample.height);
  const bounds = subjectBounds(probe.getImageData(0, 0, sample.width, sample.height));
  if (!bounds) return false;

  // Use the small canvas for measuring transparency only. Draw from the original pixels.
  const xScale = sourceWidth / sample.width, yScale = sourceHeight / sample.height;
  const left = Math.max(0, bounds.left - 1) * xScale;
  const top = Math.max(0, bounds.top - 1) * yScale;
  const width = Math.min(sourceWidth, (bounds.right + 1) * xScale) - left;
  const height = Math.min(sourceHeight, (bounds.bottom + 1) * yScale) - top;
  const fit = (ctx.canvas.width * .92) / Math.max(width, height);
  const destWidth = Math.max(1, Math.round(width * fit));
  const destHeight = Math.max(1, Math.round(height * fit));
  ctx.imageSmoothingEnabled = fit < 1;
  if (fit < 1) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, left, top, width, height, Math.round((ctx.canvas.width - destWidth) / 2),
    Math.round((ctx.canvas.height - destHeight) / 2), destWidth, destHeight);
  return true;
}

export const SpritePreview: React.FC<SpritePreviewProps> = ({
  spriteId,
  size = 48,
  frameIdx = 0,
  imageUrl,
  fitArtwork = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasSize = fitArtwork && imageUrl ? Math.max(72, Math.round(size * 2)) : 72;

  useEffect(() => {
    let cancelled = false;
    loadEntitySprite(spriteId, imageUrl).then((sprite) => {
      if (cancelled || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      if (sprite) {
        if (fitArtwork && 'image' in sprite && drawFittedArtwork(ctx, sprite.image)) return;
        ctx.save();
        ctx.scale(canvasSize / 72, canvasSize / 72);
        drawEntitySprite(ctx, sprite, frameIdx, 36, 66);
        ctx.restore();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [spriteId, frameIdx, imageUrl, fitArtwork, canvasSize]);

  return (
    <canvas
      ref={canvasRef}
      width={canvasSize}
      height={canvasSize}
      className="pixel-canvas"
      style={{
        width: size,
        height: size,
        background: '#0b1220',
        borderRadius: 6,
        border: '1px solid var(--border)',
        flexShrink: 0,
      }}
    />
  );
};
