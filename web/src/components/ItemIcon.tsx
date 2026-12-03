import React, { useEffect, useRef } from 'react';

interface ItemIconProps {
  iconIdx?: number;
  customUrl?: string;
  size?: number;
}

let sheetPromise: Promise<HTMLImageElement> | null = null;
export function loadItemSheet(): Promise<HTMLImageElement> {
  if (!sheetPromise) {
    sheetPromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = '/assets/img/img_810.png';
    });
  }
  return sheetPromise;
}

export const ItemIcon: React.FC<ItemIconProps> = ({
  iconIdx = 32,
  customUrl,
  size = 32,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (customUrl) return;
    let cancelled = false;
    loadItemSheet().then((img) => {
      if (cancelled || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 14, 14);
      const safeIdx = Math.max(0, Math.min(55, iconIdx));
      const sx = (safeIdx % 8) * 14;
      const sy = Math.floor(safeIdx / 8) * 14;
      ctx.drawImage(img, sx, sy, 14, 14, 0, 0, 14, 14);
    });
    return () => {
      cancelled = true;
    };
  }, [iconIdx, customUrl]);

  if (customUrl) {
    return (
      <img
        src={customUrl}
        alt=""
        className="pixel-canvas"
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          borderRadius: 6,
          background: '#2b1d12',
          border: '1px solid #8b5a2b',
          padding: 2,
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={14}
      height={14}
      className="pixel-canvas"
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        background: '#2b1d12',
        border: '1px solid #8b5a2b',
        padding: 2,
        flexShrink: 0,
      }}
    />
  );
};
