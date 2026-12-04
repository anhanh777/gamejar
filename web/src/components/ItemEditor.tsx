import React, { useState } from 'react';
import { Plus, Search, Trash2, Gift } from 'lucide-react';
import { CustomItem, PlayerSaveState, StudioModState } from '../types/game';
import { ItemIcon } from './ItemIcon';

interface ItemEditorProps {
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState, autosave?: boolean) => Promise<boolean>;
  onUpdateSave: (next: PlayerSaveState) => void;
}

export function resolveItemIconProps(
  item: CustomItem,
  mods: StudioModState
): { iconIdx: number; customUrl?: string } {
  if (item.iconId && mods.customAssets[item.iconId]) {
    return { iconIdx: 0, customUrl: mods.customAssets[item.iconId] };
  }
  if (item.iconIdx !== undefined) {
    return { iconIdx: item.iconIdx };
  }
  if (item.category === 'capture') return { iconIdx: 25 };
  if (item.category === 'equipment') return { iconIdx: 12 };
  if (item.category === 'key') return { iconIdx: 52 };
  return { iconIdx: 32 };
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

  const handleFieldChange = (field: keyof CustomItem, value: string | number | undefined) => {
    if (!selected) return;
    const nextItems = mods.items.map((item) =>
      item.id === selected.id ? { ...item, [field]: value } : item
    );
    onUpdateMods({ ...mods, items: nextItems }, true);
  };

  const handleAddNew = async () => {
    const maxId = mods.items.reduce((m, i) => Math.max(m, i.id), 0);
    const newItem: CustomItem = {
      id: maxId + 1,
      category: 'consumable',
      name: `Vật phẩm Mới #${maxId + 1}`,
      description: 'Vật phẩm tự sáng tạo trong Studio.',
      price: 200,
      power: 50,
      iconIdx: 32,
      isCustom: true,
    };
    if (!await onUpdateMods({ ...mods, items: [newItem, ...mods.items] })) return;
    setSelectedId(newItem.id);
    notify('Đã tạo vật phẩm mới!');
  };

  const handleDelete = async (id: number) => {
    if (mods.pets.some((pet) => pet.evolutions?.some((branch) => branch.itemId === id))) {
      notify('Vật phẩm đang là nguyên liệu tiến hóa trong hồ sơ sủng vật.');
      return;
    }
    if (!await onUpdateMods({ ...mods, items: mods.items.filter((i) => i.id !== id) })) return;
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
    <div className="editor-layout">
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
            minHeight: 0,
        }}
      >
        <button className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={handleAddNew}>
          <Plus size={16} /> Thêm vật phẩm mới
        </button>

        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }}
          />
          <input type="search" aria-label="Tìm vật phẩm..." placeholder="Tìm vật phẩm..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', paddingLeft: 32 }}
          />
        </div>

        <select aria-label="Lọc vật phẩm theo loại" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="all">Tất cả loại ({mods.items.length})</option>
          <option value="consumable">Thuốc / Tiêu hao</option>
          <option value="capture">Cầu thu phục</option>
          <option value="equipment">Trang bị</option>
          <option value="key">Đạo cụ nhiệm vụ</option>
        </select>

        <div className="editor-results" style={{ flex: 1 }}>
          {!filtered.length && <p className="muted">Không tìm thấy vật phẩm.</p>}
          {filtered.map((item) => {
            const iconProps = resolveItemIconProps(item, mods);
            return (
              <button
                key={item.id}
                onClick={() => setSelectedId(item.id)} aria-pressed={selected?.id === item.id}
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
                  <ItemIcon {...iconProps} size={34} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                #{item.id} · {item.category} · {item.currency === 'unavailable' ? 'Không bán'
                  : `${item.price} ${item.currency === 'medal' ? 'huy chương' : 'vàng'}`}
                    </div>
                  </div>
                </div>
                {item.isCustom && <span className="badge">Mới</span>}
              </button>
            );
          })}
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 620 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <ItemIcon {...resolveItemIconProps(selected, mods)} size={52} />
                <div>
                  <h2 style={{ fontSize: 18, fontWeight: 700 }}>{selected.name}</h2>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    ID #{selected.id} · Icon #{selected.iconIdx ?? 32}
                  </p>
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

            <div className="editor-fields">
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
            </div>

            {/* Visual Icon Picker from img_810.png */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 13 }}>Ảnh đại diện vật phẩm</span>
              <div className="icon-palette">
                {Array.from({ length: 56 }, (_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      const nextItems = mods.items.map((item) =>
                        item.id === selected.id
                          ? { ...item, iconIdx: idx, iconId: undefined }
                          : item
                      );
                      onUpdateMods({ ...mods, items: nextItems }, true);
                    }}
                    style={{
                      padding: 0,
                      borderRadius: 6,
                      outline:
                        !selected.iconId && selected.iconIdx === idx
                          ? '2px solid var(--accent)'
                          : 'none',
                    }}
                  >
                    <ItemIcon iconIdx={idx} size={32} />
                  </button>
                ))}
              </div>
              {customAssetKeys.length > 0 && (
                <select
                  value={selected.iconId || ''}
                  onChange={(e) => handleFieldChange('iconId', e.target.value || undefined)}
                  style={{ maxWidth: 300 }}
                >
                  <option value="">-- Hoặc chọn ảnh tự tải lên --</option>
                  {customAssetKeys.map((k) => (
                    <option key={k} value={k}>
                      [Ảnh tự tải lên] {k}
                    </option>
                  ))}
                </select>
              )}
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
