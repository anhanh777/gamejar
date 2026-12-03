import React, { useState } from 'react';
import { Plus, Search, UserPlus } from 'lucide-react';
import { CustomPet, PlayerSaveState, StudioModState } from '../types/game';
import { SpritePreview } from './SpritePreview';
import { receivePet } from '../services/gameplay';
import { starterSkills } from '../services/petSkillbook';

interface PetEditorProps {
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState) => void;
  onUpdateSave: (next: PlayerSaveState) => void;
}

const ELEMENTS = ['Hỏa', 'Mộc', 'Thổ', 'Thủy', 'Điện', 'Quỷ', 'Phong'];

export const PetEditor: React.FC<PetEditorProps> = ({
  mods,
  playerSave,
  onUpdateMods,
  onUpdateSave,
}) => {
  const [search, setSearch] = useState('');
  const [elementFilter, setElementFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number>(mods.pets[0]?.id ?? 0);
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  const filtered = mods.pets.filter((pet) =>
    pet.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')) &&
    (elementFilter === 'all' || pet.element === Number(elementFilter))
  );
  const selected = filtered.find((pet) => pet.id === selectedId) ?? filtered[0];

  const handleField = (field: keyof CustomPet, value: string | number) => {
    if (!selected) return;
    onUpdateMods({
      ...mods,
      pets: mods.pets.map((p) => (p.id === selected.id ? { ...p, [field]: value } : p)),
    });
  };

  const handleAddPet = () => {
    const maxId = mods.pets.reduce((m, p) => Math.max(m, p.id), 0);
    const newPet: CustomPet = {
      id: maxId + 1,
      name: `Sủng Vật Mới #${maxId + 1}`,
      element: 0,
      hp: 180,
      atk: 35,
      def: 25,
      spd: 28,
      spriteId: 86,
      isCustom: true,
    };
    onUpdateMods({ ...mods, pets: [newPet, ...mods.pets] });
    setSelectedId(newPet.id);
    notify('Đã tạo sủng vật mới!');
  };

  const handleAddToParty = (pet: CustomPet) => {
    const next = receivePet(playerSave, { petId: pet.id, level: 5, hp: pet.hp, maxHp: pet.hp, exp: 0,
      learnedSkillIds: starterSkills(pet.element) });
    if (!next) return notify('Đội hình và ngân hàng đều đầy.');
    onUpdateSave(next);
    notify(`Đã thêm ${pet.name} vào ${next.party.length > playerSave.party.length ? 'đội hình' : 'ngân hàng'}!`);
  };

  return (
    <div className="editor-layout">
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
        <button className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={handleAddPet}>
          <Plus size={16} /> Tạo Sủng Vật Mới
        </button>

        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }}
          />
          <input type="search" aria-label="Tìm sủng vật..." placeholder="Tìm sủng vật..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', paddingLeft: 32 }}
          />
        </div>

        <select aria-label="Lọc sủng vật theo hệ" value={elementFilter} onChange={(event) => setElementFilter(event.target.value)}>
          <option value="all">Tất cả hệ</option>
          {ELEMENTS.map((element, index) => <option key={element} value={index}>{element}</option>)}
        </select>
        <div className="editor-results" style={{ flex: 1 }}>
          {!filtered.length && <p className="muted">Không tìm thấy sủng vật.</p>}
          {filtered.map((pet) => (
            <button
              key={pet.id}
              onClick={() => setSelectedId(pet.id)} aria-pressed={selected?.id === pet.id}
              style={{
                textAlign: 'left',
                padding: '8px 10px',
                borderRadius: 8,
                background: selected?.id === pet.id ? 'rgba(249,115,22,0.18)' : 'var(--bg-card)',
                border: selected?.id === pet.id ? '1px solid var(--accent)' : '1px solid transparent',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <SpritePreview spriteId={pet.spriteId} size={40} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{pet.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    #{pet.id} · Hệ {ELEMENTS[pet.element] ?? pet.element} · HP {pet.hp}
                  </div>
                </div>
              </div>
              {pet.isCustom && <span className="badge">Mới</span>}
            </button>
          ))}
        </div>
      </div>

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

        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 580 }}>
            <div className="studio-toolbar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <SpritePreview spriteId={selected.spriteId} size={76} />
                <div>
                  <h2 style={{ fontSize: 18, fontWeight: 700 }}>{selected.name}</h2>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Sprite ID: spr_{selected.spriteId}
                  </p>
                </div>
              </div>
              <button className="btn btn-primary" onClick={() => handleAddToParty(selected)}>
                <UserPlus size={15} /> Thêm vào đội hình
              </button>
            </div>

            <div className="editor-fields">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Tên Sủng Vật
                <input
                  value={selected.name}
                  onChange={(e) => handleField('name', e.target.value)}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Hệ (Element)
                <select
                  value={selected.element}
                  onChange={(e) => handleField('element', Number(e.target.value))}
                >
                  {ELEMENTS.map((el, idx) => (
                    <option key={idx} value={idx}>
                      {el}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                HP Cơ Bản
                <input
                  type="number"
                  value={selected.hp}
                  onChange={(e) => handleField('hp', Number(e.target.value))}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Tấn Công (ATK)
                <input
                  type="number"
                  value={selected.atk}
                  onChange={(e) => handleField('atk', Number(e.target.value))}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Phòng Thủ (DEF)
                <input
                  type="number"
                  value={selected.def}
                  onChange={(e) => handleField('def', Number(e.target.value))}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Tốc Độ (SPD)
                <input
                  type="number"
                  value={selected.spd}
                  onChange={(e) => handleField('spd', Number(e.target.value))}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Sprite ID (86–185)
                <input
                  type="number"
                  min={0}
                  max={344}
                  value={selected.spriteId}
                  onChange={(e) => handleField('spriteId', Number(e.target.value))}
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
