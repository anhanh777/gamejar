import React, { useState } from 'react';
import { Download, Upload, RotateCcw, Rocket } from 'lucide-react';
import { GameDatabase, StudioModState } from '../types/game';
import { normalizeStudioMods, parseStudioMods, resetStudioMods } from '../services/gameData';

interface DataManagerProps {
  mods: StudioModState;
  gameDb: GameDatabase;
  onUpdateMods: (next: StudioModState) => void;
}

export const DataManager: React.FC<DataManagerProps> = ({ mods, gameDb, onUpdateMods }) => {
  const [msg, setMsg] = useState<string | null>(null);

  const handleExportMods = () => {
    const blob = new Blob([JSON.stringify(mods, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vqsv-studio-mods.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportMods = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = normalizeStudioMods(parseStudioMods(String(reader.result)), gameDb);
        onUpdateMods(parsed);
        setMsg('Đã nạp gói dữ liệu game thành công!');
      } catch {
        setMsg('File JSON không hợp lệ!');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 700 }}>Quản Lý Dữ Liệu Mod &amp; Lưu Trữ</h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Mọi chỉnh sửa về Vật phẩm, Sủng vật, Map, Portal, NPC và Hội thoại được tự động lưu trên
          trình duyệt (`localStorage`). Bạn có thể xuất ra file JSON để sao lưu hoặc chia sẻ.
        </p>

        {msg && (
          <div
            style={{
              padding: '8px 12px',
              background: 'rgba(34,197,94,0.15)',
              border: '1px solid var(--success)',
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            {msg}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn btn-primary" onClick={handleExportMods}>
            <Download size={15} /> Xuất gói Mod (JSON)
          </button>
          <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Nạp gói Mod
            <input type="file" accept=".json" hidden onChange={handleImportMods} />
          </label>
          <button
            className="btn btn-danger"
            onClick={() => {
              resetStudioMods();
              window.location.reload();
            }}
          >
            <RotateCcw size={15} /> Khôi phục bản gốc
          </button>
        </div>

        <div
          style={{
            marginTop: 8,
            padding: 12,
            background: 'var(--bg-card)',
            borderRadius: 8,
            fontSize: 12,
            color: 'var(--text-muted)',
          }}
        >
          Thống kê hiện tại: {mods.items.length} vật phẩm · {mods.pets.length} sủng vật ·{' '}
          {mods.portals.length} portal · {mods.npcs.length} NPC ·{' '}
          {Object.keys(mods.editedMaps).length} map đã sửa.
        </div>
      </div>

      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Rocket size={18} color="var(--accent)" /> Đẩy lên Vercel
        </h2>
        <ol style={{ paddingLeft: 18, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7 }}>
          <li>Push thư mục <code>web/</code> lên GitHub repository của bạn.</li>
          <li>Vào <strong>vercel.com</strong> → <em>Add New Project</em> → chọn repo vừa push.</li>
          <li>
            Đặt <strong>Root Directory</strong> là <code>web</code> (Framework Preset:{' '}
            <strong>Vite</strong>).
          </li>
          <li>Nhấn <strong>Deploy</strong> — bạn sẽ có link web chơi game ngay lập tức!</li>
        </ol>
      </div>
    </div>
  );
};
