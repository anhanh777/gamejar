import { useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { GameDatabase, StudioModState } from '../types/game';
import { normalizeStudioMods, parseStudioMods, resetStudioMods } from '../services/gameData';

interface DataManagerProps {
  mods: StudioModState;
  gameDb: GameDatabase;
  onUpdateMods: (next: StudioModState) => void;
}

export function DataManager({ mods, gameDb, onUpdateMods }: DataManagerProps) {
  const [message, setMessage] = useState('');

  function exportMods() {
    const blob = new Blob([JSON.stringify(mods, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vqsv-studio-mods.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importMods(file: File) {
    try {
      const mods = normalizeStudioMods(parseStudioMods(await file.text()), gameDb);
      onUpdateMods(mods);
      setMessage('Đã nạp và lưu gói mod.');
    } catch {
      setMessage('Không thể nạp gói mod. Hãy kiểm tra cấu trúc và dung lượng tệp JSON.');
    }
  }

  return <div className="studio-cards">
    <section className="panel studio-card">
      <h2>Nhập và xuất gói mod</h2>
      <p className="muted">Bản đồ, NPC, hội thoại, sủng vật, vật phẩm và ảnh tải lên được lưu trong trình duyệt. Xuất JSON để sao lưu hoặc chuyển sang máy khác.</p>
      <div className="sheet-actions">
        <button className="btn btn-primary" onClick={exportMods}><Download size={18} /> Xuất JSON</button>
        <label className="btn btn-secondary file-button"><Upload size={18} /> Nhập JSON
          <input type="file" accept=".json" aria-label="Nhập gói mod JSON" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importMods(file);
            event.target.value = '';
          }} />
        </label>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
    <section className="panel studio-card">
      <h2>Dữ liệu hiện tại</h2>
      <p>{mods.items.length} vật phẩm · {mods.pets.length} sủng vật · {mods.npcs.length} NPC</p>
      <p className="muted">{Object.keys(mods.editedMaps).length} bản đồ đã chỉnh · {mods.portals.length} cổng</p>
      <button className="btn btn-danger" onClick={() => {
        if (!window.confirm('Khôi phục sẽ xóa các chỉnh sửa mod đang lưu trên trình duyệt. Bạn có muốn tiếp tục?')) return;
        resetStudioMods();
        window.location.reload();
      }}><RotateCcw size={17} /> Khôi phục dữ liệu mod</button>
    </section>
  </div>;
}
