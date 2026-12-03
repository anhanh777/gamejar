import React, { useState } from 'react';
import { Plus, Search, Trash2, Gift } from 'lucide-react';
import { CustomItem, PlayerSaveState, StudioModState } from '../types/game';

interface ItemEditorProps {
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState) => void;
  onUpdateSave: (next: PlayerSaveState) => void;
}

const DEFAULT_ICON_OPTIONS = [
  { label: 'Thuốc / Bình', url: '/assets/tex/blood_1.png' },
  { label: 'Cầu thu phục', url: '/assets/tex/star2.png' },
  { label: 'Ngọc lửa', url: '/assets/tex/fire1.png' },
  { label: 'Vàng / Tiền', url: '/assets/tex/gold.png' },
  { label: 'Ngôi sao', url: '/assets/tex/star0.png' },
  { label: 'Huy hiệu', url: '/assets/tex/ikon_1.png' },
];

export function getItemIconUrl(item: CustomItem, mods: StudioModState): string {
  if (item.iconId) {
    if (mods.customAssets[item.iconId]) return mods.customAssets[item.iconId];
    if (item.iconId.startsWith('/') || item.iconId.startsWith('data:')) return item.iconId;
  }
  if (item.category === 'capture') return '/assets/tex/star2.png';
  if (item.category === 'equipment') return '/assets/tex/ikon_1.png';
  if (item.category === 'key') return '/assets/tex/star0.png';
  return '/assets/tex/blood_1.png';
}

export const ItemEditor: React.FC<ItemEditorProps> = ({
  mods,
  playerSave,
  onUpdateMods,
  onUpdateSave,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<number>(mods.items[0]?.id ?? 1);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  const filtered = mods.items.filter((item) => {
    const matchCat = categoryFilter === 'all' || item.category === categoryFilter;
    const matchText =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.description.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchText;
  });

  const selected = mods.items.find((i) => i.id === selectedId) ?? filtered[0];

  const handleFieldChange = (field: keyof CustomItem, value: string | number) => {
    if (!selected) return;
    const nextItems = mods.items.map((item) =>
      item.id === selected.id ? { ...item, [field]: value } : item
    );
    onUpdateMods({ ...mods, items: nextItems });
  };

  const handleAddNew = () => {
    const maxId = mods.items.reduce((m, i) => Math.max(m, i.id), 0);
    const newItem: CustomItem = {
      id: maxId + 1,
      category: 'consumable',
      name: `Vật phẩm Mới #${maxId + 1}`,
      description: 'Vật phẩm tự sáng tạo trong Studio.',
      price: 200,
      power: 50,
      iconId: '/assets/tex/blood_1.png',
      isCustom: true,
    };
    onUpdateMods({ ...mods, items: [newItem, ...mods.items] });
    setSelectedId(newItem.id);
    notify('Đã tạo vật phẩm mới!');
  };

  const handleDelete = (id: number) => {
    onUpdateMods({ ...mods, items: mods.items.filter((i) => i.id !== id) });
    notify('Đã xóa vật phẩm.');
  };

  const handleGiveToPlayer = (itemId: number) => {
    const existing = playerSave.inventory.find((s) => s.itemId === itemId);
    const nextInv = existing
      ? playerSave.inventory.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + 5 } : s))
      : [...playerSave.inventory, { itemId, qty: 5 }];
    onUpdateSave({ ...playerSave, inventory: nextInv });
    notify('Đã thêm x5 vào túi đồ người chơi!');
  };

  const customAssetKeys = Object.keys(mods.customAssets);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 20 }}>
      {/* Left List */}
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxHeight: '75vh',
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={handleAddNew}>
            <Plus size={16} /> Thêm vật phẩm mới
          </button>
        </div>

        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }}
          />
          <input
            placeholder="Tìm vật phẩm..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', paddingLeft: 32 }}
          />
        </div>

        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="all">Tất cả loại ({mods.items.length})</option>
          <option value="consumable">Thuốc / Tiêu hao</option>
          <option value="capture">Cầu thu phục</option>
          <option value="equipment">Trang bị</option>
          <option value="key">Đạo cụ nhiệm vụ</option>
        </select>

        <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          {filtered.map((item) => (
            <button
              key={item.id}
              onClick={() => setSelectedId(item.id)}
              style={{
                textAlign: 'left',
                padding: '8px 10px',
                borderRadius: 8,
                background: selected?.id === item.id ? 'rgba(249,115,22,0.18)' : 'var(--bg-card)',
                border:
                  selected?.id === item.id ? '1px solid var(--accent)' : '1px solid transparent',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img
                  src={getItemIconUrl(item, mods)}
                  alt=""
                  className="pixel-canvas"
                  style={{
                    width: 34,
                    height: 34,
                    objectFit: 'contain',
                    background: '#0b1220',
                    borderRadius: 6,
                    padding: 3,
                    border: '1px solid var(--border)',
                  }}
                />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    #{item.id} · {item.category} · {item.price}G
                  </div>
                </div>
              </div>
              {item.isCustom && <span className="badge">Mới</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Right Editor */}
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 24,
        }}
      >
        {toast && (
          <div
            style={{
              marginBottom: 14,
              padding: '8px 12px',
              background: 'rgba(34,197,94,0.15)',
              border: '1px solid var(--success)',
              borderRadius: 8,
              fontSize: 13,
            }}
          >
            {toast}
          </div>
        )}

        {selected ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 580 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <img
                  src={getItemIconUrl(selected, mods)}
                  alt=""
                  className="pixel-canvas"
                  style={{
                    width: 56,
                    height: 56,
                    objectFit: 'contain',
                    background: '#0b1220',
                    borderRadius: 8,
                    padding: 6,
                    border: '1px solid var(--border)',
                  }}
                />
                <div>
                  <h2 style={{ fontSize: 18, fontWeight: 700 }}>{selected.name}</h2>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>ID #{selected.id}</p>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn-primary"
                  onClick={() => handleGiveToPlayer(selected.id)}
                >
                  <Gift size={15} /> Tặng x5 vào túi
                </button>
                <button
                  className="btn btn-danger"
                  onClick={() => handleDelete(selected.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Tên vật phẩm
                <input
                  value={selected.name}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Phân loại
                <select
                  value={selected.category}
                  onChange={(e) => handleFieldChange('category', e.target.value)}
                >
                  <option value="consumable">Thuốc / Tiêu hao</option>
                  <option value="capture">Cầu thu phục</option>
                  <option value="equipment">Trang bị</option>
                  <option value="key">Đạo cụ nhiệm vụ</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Giá (Vàng)
                <input
                  type="number"
                  value={selected.price}
                  onChange={(e) => handleFieldChange('price', Number(e.target.value))}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Chỉ số / Hiệu lực (Power)
                <input
                  type="number"
                  value={selected.power}
                  onChange={(e) => handleFieldChange('power', Number(e.target.value))}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, gridColumn: '1 / -1' }}>
                Hình ảnh vật phẩm (Icon)
                <select
                  value={selected.iconId || ''}
                  onChange={(e) => handleFieldChange('iconId', e.target.value)}
                >
                  <option value="">Mặc định theo loại</option>
                  {DEFAULT_ICON_OPTIONS.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.label}
                    </option>
                  ))}
                  {customAssetKeys.map((k) => (
                    <option key={k} value={k}>
                      [Ảnh tự tải lên] {k}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              Mô tả vật phẩm
              <textarea
                rows={3}
                value={selected.description}
                onChange={(e) => handleFieldChange('description', e.target.value)}
              />
            </label>
          </div>
        ) : (
          <p style={{ color: 'var(--text-muted)' }}>Chọn một vật phẩm bên trái để chỉnh sửa.</p>
        )}
      </div>
    </div>
  );
};
