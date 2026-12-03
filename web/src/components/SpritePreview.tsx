import React, { useEffect, useRef } from 'react';
import { drawSpriteFrame, loadFullSprite } from '../services/spriteRenderer';

interface SpritePreviewProps {
  spriteId: number;
  size?: number;
  frameIdx?: number;
}

export const SpritePreview: React.FC<SpritePreviewProps> = ({
  spriteId,
  size = 48,
  frameIdx = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadFullSprite(spriteId).then((sprite) => {
      if (cancelled || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      if (sprite) {
        drawSpriteFrame(ctx, sprite, frameIdx, canvasRef.current.width / 2, canvasRef.current.height - 6);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [spriteId, frameIdx]);

  return (
    <canvas
      ref={canvasRef}
      width={72}
      height={72}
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
