import React, { useState } from 'react';
import { Sparkles, ArrowUpCircle, Shield, Egg, Zap } from 'lucide-react';
import { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { SpritePreview } from './SpritePreview';

interface PetUpgradeOverlayProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onUpdateSave: (next: PlayerSaveState) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const PetUpgradeOverlay: React.FC<PetUpgradeOverlayProps> = ({
  gameDb,
  mods,
  playerSave,
  onUpdateSave,
  onClose,
  onToast,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const slot = playerSave.party[selectedIdx] ?? playerSave.party[0];
  const petInfo = mods.pets.find((p) => p.id === slot?.petId) ?? mods.pets[0];

  if (!slot || !petInfo) return null;

  const totalAtk = petInfo.atk + slot.level * 3 + (slot.bonusAtk ?? 0);
  const totalDef = petInfo.def + slot.level * 2 + (slot.bonusDef ?? 0);
  const expNeed = slot.level * 50;

  // Find real evolution targets from db[0] (row[13] === petInfo.id) or next same-element pet
  const directEvos = gameDb.db[0]
    .map((row, idx) => ({ row, idx }))
    .filter(({ row, idx }) => idx !== petInfo.id && row[13] === petInfo.id)
    .map(({ idx }) => mods.pets.find((p) => p.id === idx))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const fallbackEvo = mods.pets.find(
    (p) => p.id > petInfo.id && p.element === petInfo.element
  );
  const evoTargets = directEvos.length > 0 ? directEvos : fallbackEvo ? [fallbackEvo] : [];

  const handleEnhance = (stat: 'hp' | 'atk' | 'def', cost: number) => {
    if (playerSave.gold < cost) {
      onToast('Không đủ Vàng!');
      return;
    }
    const nextParty = playerSave.party.map((p, idx) => {
      if (idx !== selectedIdx) return p;
      if (stat === 'hp') {
        return {
          ...p,
          maxHp: p.maxHp + 15,
          hp: p.hp + 15,
          bonusHp: (p.bonusHp ?? 0) + 15,
        };
      }
      if (stat === 'atk') {
        return { ...p, bonusAtk: (p.bonusAtk ?? 0) + 5 };
      }
      return { ...p, bonusDef: (p.bonusDef ?? 0) + 4 };
    });
    onUpdateSave({
      ...playerSave,
      gold: playerSave.gold - cost,
      party: nextParty,
    });
    onToast(`Cường hóa ${stat.toUpperCase()} thành công!`);
  };

  const handleEvolve = (targetPetId: number, cost: number) => {
    if (playerSave.gold < cost) {
      onToast(`Cần ${cost} Vàng để Tiến hóa!`);
      return;
    }
    const target = mods.pets.find((p) => p.id === targetPetId);
    if (!target) return;
    const nextParty = playerSave.party.map((p, idx) =>
      idx === selectedIdx
        ? {
            ...p,
            petId: target.id,
            maxHp: p.maxHp + 45,
            hp: p.maxHp + 45,
            bonusAtk: (p.bonusAtk ?? 0) + 8,
            bonusDef: (p.bonusDef ?? 0) + 6,
          }
        : p
    );
    onUpdateSave({
      ...playerSave,
      gold: playerSave.gold - cost,
      party: nextParty,
    });
    onToast(`Tiến hóa thành công thành ${target.name}!`);
  };

  const handleMutate = () => {
    const cost = 800;
    if (playerSave.gold < cost) {
      onToast('Cần 800 Vàng để Dị hóa!');
      return;
    }
    const nextParty = playerSave.party.map((p, idx) =>
      idx === selectedIdx
        ? {
            ...p,
            level: p.level + 1,
            maxHp: p.maxHp + 40,
            hp: p.maxHp + 40,
            bonusAtk: (p.bonusAtk ?? 0) + 12,
          }
        : p
    );
    onUpdateSave({
      ...playerSave,
      gold: playerSave.gold - cost,
      party: nextParty,
    });
    onToast(`Dị hóa thành công! ${petInfo.name} tăng mạnh chỉ số!`);
  };

  const handleBuyEgg = () => {
    const cost = 300;
    if (playerSave.gold < cost) {
      onToast('Cần 300 Vàng để mua Trứng!');
      return;
    }
    onUpdateSave({
      ...playerSave,
      gold: playerSave.gold - cost,
      eggs: (playerSave.eggs ?? 1) + 1,
    });
    onToast('Đã mua 1 Trứng Sủng Vật!');
  };

  const handleHatchEgg = () => {
    const eggs = playerSave.eggs ?? 1;
    if (eggs <= 0) {
      onToast('Bạn chưa có Trứng nào!');
      return;
    }
    const pool = mods.pets.slice(0, Math.min(mods.pets.length, 40));
    const hatched = pool[Math.floor(Math.random() * pool.length)];
    if (!hatched) return;
    onUpdateSave({
      ...playerSave,
      eggs: eggs - 1,
      party: [
        ...playerSave.party,
        {
          petId: hatched.id,
          level: 3,
          hp: hatched.hp,
          maxHp: hatched.hp,
          exp: 0,
        },
      ],
    });
    onToast(`Ấp trứng thành công! Nở ra ${hatched.name}!`);
  };

  const equipItems = playerSave.inventory.filter(
    (s) => mods.items.find((i) => i.id === s.itemId)?.category === 'equipment'
  );

  return (
    <div
      style={{
        position: 'absolute',
        inset: 8,
        background: 'rgba(15, 23, 42, 0.98)',
        border: '2px solid #f59e0b',
        borderRadius: 10,
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        overflowY: 'auto',
        zIndex: 20,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 13, color: '#fde047' }}>
          Nâng Cấp &amp; Tiến Hóa ({playerSave.gold}G)
        </strong>
        <button className="btn btn-secondary" style={{ padding: '4px 8px', fontSize: 11 }} onClick={onClose}>
          Đóng
        </button>
      </div>

      {/* Pet Selector Tabs */}
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', paddingBottom: 2 }}>
        {playerSave.party.map((p, idx) => {
          const info = mods.pets.find((x) => x.id === p.petId);
          return (
            <button
              key={idx}
              onClick={() => setSelectedIdx(idx)}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                fontSize: 11,
                whiteSpace: 'nowrap',
                background: selectedIdx === idx ? 'var(--accent)' : 'var(--bg-card)',
                color: '#fff',
              }}
            >
              {info?.name || `Pet #${p.petId}`}
            </button>
          );
        })}
      </div>

      {/* Selected Pet Stats */}
      <div
        style={{
          display: 'flex',
          gap: 10,
          alignItems: 'center',
          background: 'var(--bg-card)',
          padding: 8,
          borderRadius: 8,
        }}
      >
        <SpritePreview spriteId={petInfo.spriteId} size={52} />
        <div style={{ flex: 1, fontSize: 11 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            {petInfo.name} <span style={{ color: '#fde047' }}>Lv.{slot.level}</span>
          </div>
          <div style={{ color: 'var(--success)' }}>
            HP {slot.hp}/{slot.maxHp} · EXP {slot.exp}/{expNeed}
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            ATK {totalAtk} · DEF {totalDef} · SPD {petInfo.spd}
          </div>
        </div>
      </div>

      {/* Enhance */}
      <div style={{ fontSize: 11, fontWeight: 700, color: '#fde047' }}>1. Cường hóa chỉ số:</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
        <button
          className="btn btn-secondary"
          style={{ padding: '5px', fontSize: 10, justifyContent: 'center' }}
          onClick={() => handleEnhance('hp', 150)}
        >
          <Shield size={11} /> +15 HP (150G)
        </button>
        <button
          className="btn btn-secondary"
          style={{ padding: '5px', fontSize: 10, justifyContent: 'center' }}
          onClick={() => handleEnhance('atk', 200)}
        >
          <Zap size={11} /> +5 ATK (200G)
        </button>
        <button
          className="btn btn-secondary"
          style={{ padding: '5px', fontSize: 10, justifyContent: 'center' }}
          onClick={() => handleEnhance('def', 180)}
        >
          +4 DEF (180G)
        </button>
      </div>

      {/* Evolution & Mutation */}
      <div style={{ fontSize: 11, fontWeight: 700, color: '#fde047' }}>2. Tiến hóa &amp; Dị hóa:</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {evoTargets.map((target) => (
          <div
            key={target.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'var(--bg-card)',
              padding: '5px 8px',
              borderRadius: 6,
              fontSize: 11,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <SpritePreview spriteId={target.spriteId} size={28} />
              <span>→ {target.name}</span>
            </div>
            <button
              className="btn btn-primary"
              style={{ padding: '4px 8px', fontSize: 10 }}
              onClick={() => handleEvolve(target.id, 500)}
            >
              <ArrowUpCircle size={12} /> Tiến hóa (500G)
            </button>
          </div>
        ))}
        <button
          className="btn btn-primary"
          style={{ padding: '6px', fontSize: 11, justifyContent: 'center', background: '#7c3aed' }}
          onClick={handleMutate}
        >
          <Sparkles size={13} /> Dị hóa Sủng Vật (+1 Lv, +12 ATK, +40 HP — 800G)
        </button>
      </div>

      {/* Egg Hatching */}
      <div style={{ fontSize: 11, fontWeight: 700, color: '#fde047' }}>
        3. Ấp Trứng Sủng Vật (Đang có: {playerSave.eggs ?? 1}):
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button className="btn btn-secondary" style={{ fontSize: 11, padding: '5px', justifyContent: 'center' }} onClick={handleBuyEgg}>
          <Egg size={12} /> Mua Trứng (300G)
        </button>
        <button className="btn btn-primary" style={{ fontSize: 11, padding: '5px', justifyContent: 'center' }} onClick={handleHatchEgg}>
          <Sparkles size={12} /> Ấp Trứng Ngay
        </button>
      </div>

      {/* Equipment */}
      {equipItems.length > 0 && (
        <div style={{ fontSize: 11 }}>
          <strong>4. Gắn Trang bị / Huy chương:</strong>
          {equipItems.map((s) => {
            const it = mods.items.find((i) => i.id === s.itemId);
            return (
              <button
                key={s.itemId}
                className="btn btn-secondary"
                style={{ marginTop: 4, width: '100%', justifyContent: 'space-between', padding: '4px 8px', fontSize: 11 }}
                onClick={() => {
                  const nextParty = playerSave.party.map((p, idx) =>
                    idx === selectedIdx
                      ? { ...p, equippedItemId: s.itemId, bonusAtk: (p.bonusAtk ?? 0) + (it?.power ?? 10) }
                      : p
                  );
                  onUpdateSave({ ...playerSave, party: nextParty });
                  onToast(`Đã gắn ${it?.name} (+${it?.power ?? 10} ATK)!`);
                }}
              >
                <span>{it?.name}</span>
                <span>Gắn</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
