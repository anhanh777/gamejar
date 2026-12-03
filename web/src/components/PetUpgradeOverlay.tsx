import React, { useState } from 'react';
import { Sparkles, ArrowUpCircle, Shield, Egg, Zap } from 'lucide-react';
import { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { SpritePreview } from './SpritePreview';
import { eggWinsNeeded, PARTY_LIMIT, petStats, receivePet, STORAGE_LIMIT } from '../services/gameplay';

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

  const equipment = mods.items.find((item) => item.id === slot.equippedItemId);
  const { atk: totalAtk, def: totalDef } = petStats(petInfo.atk, petInfo.def, slot, equipment);
  const expNeed = slot.level * 50;

  const evolution = petInfo.isCustom ? undefined : gameDb.db[0][petInfo.id];
  const target = mods.pets.find((p) => p.id === evolution?.[19] && !p.isCustom);
  const targetForm = target ? gameDb.db[0][target.id]?.[2] : undefined;
  const requiredLevel = targetForm === undefined ? undefined : ({ 1: 12, 2: 30, 3: 5 } as Record<number, number>)[targetForm];
  const materialId = (evolution?.[20] ?? -1) + 13;
  const materialQty = evolution?.[21] ?? 0;
  const material = mods.items.find((item) => item.id === materialId);
  const formName = targetForm === 3 ? 'Dị hóa' : 'Tiến hóa';
  const storedPets = playerSave.storedPets ?? [];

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
          hp: p.hp > 0 ? p.hp + 15 : 0,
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

  const handleEvolve = () => {
    if (!target || !requiredLevel || slot.hp <= 0 || slot.level < requiredLevel) return;
    const available = playerSave.inventory.find((entry) => entry.itemId === materialId)?.qty ?? 0;
    if (available < materialQty) return;
    const maxHp = Math.max(1, slot.maxHp + target.hp - petInfo.hp);
    const party = playerSave.party.map((p, idx) => idx === selectedIdx
      ? { ...p, petId: target.id, maxHp, hp: Math.max(1, Math.round(p.hp * maxHp / p.maxHp)),
          skillUses: target.element === petInfo.element ? p.skillUses : undefined }
      : p);
    const inventory = playerSave.inventory.map((entry) => entry.itemId === materialId
      ? { ...entry, qty: entry.qty - materialQty } : entry).filter((entry) => entry.qty > 0);
    onUpdateSave({ ...playerSave, party, inventory });
    onToast(formName + ' thành ' + target.name + '.');
  };

  const handleBuyEgg = () => {
    if ((playerSave.eggs ?? 0) > 0 || playerSave.gold < 300) return;
    onUpdateSave({ ...playerSave, gold: playerSave.gold - 300, eggs: 1, eggWins: 0 });
    onToast('Đã mua một trứng.');
  };

  const handleHatchEgg = () => {
    const eggs = playerSave.eggs ?? 0;
    if (!eggs || (playerSave.eggWins ?? 0) < eggWinsNeeded(playerSave)) return;
    const pool = [0, 56, 58, 95, 72].flatMap((id) => mods.pets.filter((pet) => pet.id === id));
    const hatched = pool[Math.floor(Math.random() * pool.length)];
    if (!hatched) return;
    const next = receivePet(playerSave, { petId: hatched.id, level: 3,
      hp: hatched.hp, maxHp: hatched.hp, exp: 0 });
    if (!next) return onToast('Đội hình và ngân hàng đều đầy.');
    onUpdateSave({ ...next, eggs: eggs - 1, eggWins: 0, hatchedEggs: (playerSave.hatchedEggs ?? 0) + 1 });
    onToast('Ấp trứng thành công. Nở ra ' + hatched.name + '!');
  };

  const deposit = () => {
    if (playerSave.party.length <= 1 || storedPets.length >= STORAGE_LIMIT) return;
    const party = playerSave.party.filter((_, index) => index !== selectedIdx);
    if (!party.some((pet) => pet.hp > 0)) return onToast('Cần giữ một sủng vật còn HP trong đội.');
    onUpdateSave({ ...playerSave, party, storedPets: [...storedPets, slot] });
    setSelectedIdx(0);
  };

  const withdraw = (index: number) => {
    if (playerSave.party.length >= PARTY_LIMIT || !storedPets[index]) return;
    onUpdateSave({ ...playerSave, party: [...playerSave.party, storedPets[index]],
      storedPets: storedPets.filter((_, i) => i !== index) });
  };

  const equip = (itemId: number) => {
    const qty = playerSave.inventory.find((entry) => entry.itemId === itemId)?.qty ?? 0;
    const used = [...playerSave.party, ...storedPets].filter((p) => p.equippedItemId === itemId).length;
    if (slot.equippedItemId !== itemId && used >= qty) return onToast('Tất cả món này đã được gắn.');
    const equippedItemId = slot.equippedItemId === itemId ? undefined : itemId;
    const party = playerSave.party.map((p, index) => index === selectedIdx ? { ...p, equippedItemId } : p);
    onUpdateSave({ ...playerSave, party });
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

      <strong>Tiến hóa và dị hóa</strong>
      {target && requiredLevel ? (
        <div style={{ display: 'grid', gap: 6 }}>
          <span>{petInfo.name} → {target.name}</span>
          <span>Cấp {requiredLevel}{materialQty > 0 ? ' · ' + (material?.name ?? 'Nguyên liệu') + ' ×' + materialQty : ''}</span>
          <button className="btn btn-primary" onClick={handleEvolve}
            disabled={slot.hp <= 0 || slot.level < requiredLevel ||
              (playerSave.inventory.find((entry) => entry.itemId === materialId)?.qty ?? 0) < materialQty}>
            <ArrowUpCircle size={12} /> {formName}
          </button>
        </div>
      ) : <span>Sủng vật này không có dạng chuyển tiếp.</span>}

      {/* Egg Hatching */}
      <div style={{ fontSize: 11, fontWeight: 700, color: '#fde047' }}>
        3. Ấp Trứng Sủng Vật (Đang có: {playerSave.eggs ?? 0}):
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <button className="btn btn-secondary" style={{ fontSize: 11, padding: '5px', justifyContent: 'center' }} onClick={handleBuyEgg} disabled={(playerSave.eggs ?? 0) > 0 || playerSave.gold < 300}>
          <Egg size={12} /> Mua Trứng (300G)
        </button>
        <button className="btn btn-primary" style={{ fontSize: 11, padding: '5px', justifyContent: 'center' }} onClick={handleHatchEgg} disabled={!playerSave.eggs || (playerSave.eggWins ?? 0) < eggWinsNeeded(playerSave)}>
          <Sparkles size={12} /> Ấp trứng
        </button>
      </div>

      {(playerSave.eggs ?? 0) > 0 && <p>Trận thắng đủ điều kiện {playerSave.eggWins ?? 0}/{eggWinsNeeded(playerSave)}</p>}
      <strong>Trang bị</strong>
      {equipItems.map((entry) => {
        const item = mods.items.find((candidate) => candidate.id === entry.itemId);
        const equipped = slot.equippedItemId === entry.itemId;
        return <button key={entry.itemId} className="btn btn-secondary" onClick={() => equip(entry.itemId)}>
          {equipped ? 'Tháo' : 'Gắn'} {item?.name}
        </button>;
      })}
      <strong>Ngân hàng sủng vật ({storedPets.length}/{STORAGE_LIMIT})</strong>
      <button className="btn btn-secondary" onClick={deposit}
        disabled={playerSave.party.length <= 1 || storedPets.length >= STORAGE_LIMIT}>Gửi {petInfo.name}</button>
      {storedPets.map((pet, index) => <button key={index} className="btn btn-secondary"
        disabled={playerSave.party.length >= PARTY_LIMIT} onClick={() => withdraw(index)}>
        Lấy {mods.pets.find((entry) => entry.id === pet.petId)?.name ?? 'Sủng vật'} (Lv.{pet.level})
      </button>)}
    </div>
  );
};
