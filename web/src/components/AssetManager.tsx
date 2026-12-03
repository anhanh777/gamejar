import React, { useState } from 'react';
import { Upload, Image as ImageIcon, Trash2 } from 'lucide-react';
import { StudioModState } from '../types/game';

interface AssetManagerProps {
  mods: StudioModState;
  onUpdateMods: (next: StudioModState) => void;
}

const SAMPLE_IMG_IDS = Array.from({ length: 60 }, (_, i) => i);

export const AssetManager: React.FC<AssetManagerProps> = ({ mods, onUpdateMods }) => {
  const [filter, setFilter] = useState('');

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const key = file.name.replace(/\.[^.]+$/, '');
      onUpdateMods({
        ...mods,
        customAssets: {
          ...mods.customAssets,
          [key]: String(reader.result),
        },
      });
    };
    reader.readAsDataURL(file);
  };

  const customEntries = Object.entries(mods.customAssets);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 16,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 700 }}>Kho Tài Nguyên &amp; Sprite (242 img + 23 tex)</h2>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Xem trước các sprite gốc đã giải mã hoặc tải lên sprite PNG mới của bạn.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <input
            placeholder="Lọc theo ID (vd: 12)..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Upload Ảnh PNG Mới
            <input type="file" accept="image/png,image/webp" hidden onChange={handleUpload} />
          </label>
        </div>
      </div>

      {customEntries.length > 0 && (
        <div
          style={{
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
          }}
        >
          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>
            Ảnh Tự Tải Lên ({customEntries.length})
          </h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {customEntries.map(([name, dataUrl]) => (
              <div
                key={name}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 10,
                  width: 130,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <img
                  src={dataUrl}
                  alt={name}
                  className="pixel-canvas"
                  style={{ width: 64, height: 64, objectFit: 'contain' }}
                />
                <span style={{ fontSize: 11, wordBreak: 'break-all', textAlign: 'center' }}>
                  {name}
                </span>
                <button
                  className="btn btn-danger"
                  style={{ padding: '4px 8px', fontSize: 11 }}
                  onClick={() => {
                    const next = { ...mods.customAssets };
                    delete next[name];
                    onUpdateMods({ ...mods, customAssets: next });
                  }}
                >
                  <Trash2 size={12} /> Xóa
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 16,
        }}
      >
        <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
          <ImageIcon size={16} color="var(--accent)" /> Sprite &amp; Tileset Gốc (img_0 – img_59)
        </h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
            gap: 12,
          }}
        >
          {SAMPLE_IMG_IDS.filter((id) => !filter || String(id).includes(filter)).map((id) => (
            <div
              key={id}
              style={{
                background: '#0b1220',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <img
                src={`/assets/img/img_${id}.png`}
                alt={`img_${id}`}
                className="pixel-canvas"
                style={{ width: 72, height: 72, objectFit: 'contain' }}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.opacity = '0.2';
                }}
              />
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>img_{id}.png</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
