import React from 'react';
import { Sparkles, ArrowUpCircle, Shield, Egg, Zap } from 'lucide-react';
import { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { eggWinsNeeded, receivePet } from '../services/gameplay';
import { learnedPetSkills, speciesStarterSkills } from '../services/petSkillbook';
import { evolvePet, speciesEvolutions } from '../services/petProfile';

interface PetUpgradeOverlayProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  petInstanceId: string;
  onUpdateSave: (next: PlayerSaveState) => void;
  onToast: (msg: string) => void;
}

export const PetUpgradeOverlay: React.FC<PetUpgradeOverlayProps> = ({
  gameDb,
  mods,
  playerSave,
  petInstanceId,
  onUpdateSave,
  onToast,
}) => {
  const selectedIdx = playerSave.party.findIndex((pet) => pet.instanceId === petInstanceId);
  const slot = playerSave.party[selectedIdx];
  const petInfo = mods.pets.find((p) => p.id === slot?.petId);

  if (!slot || !petInfo) return null;


  const evolutions = speciesEvolutions(gameDb, petInfo);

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
      hp: hatched.hp, maxHp: hatched.hp, exp: 0, learnedSkillIds: speciesStarterSkills(hatched) });
    if (!next) return onToast('Đội hình và ngân hàng đều đầy.');
    onUpdateSave({ ...next, eggs: eggs - 1, eggWins: 0, hatchedEggs: (playerSave.hatchedEggs ?? 0) + 1 });
    onToast('Ấp trứng thành công. Nở ra ' + hatched.name + '!');
  };

  return (
    <div className="pet-care">
      <p className="muted">{playerSave.gold} vàng</p>
      {/* Enhance */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>Cường hóa chỉ số:</div>
      <div className="sheet-actions">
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
      {!evolutions.length && <span>Sủng vật này không có dạng chuyển tiếp.</span>}
      {evolutions.map((branch) => {
        const target = mods.pets.find((pet) => pet.id === branch.targetId);
        if (!target) return null;
        const evolved = evolvePet(playerSave, gameDb, mods, slot.instanceId, branch.targetId);
        const nextSlot = evolved?.party[selectedIdx];
        const skillNames = nextSlot && learnedPetSkills(gameDb, target, nextSlot).map((skill) => skill.name);
        const material = mods.items.find((item) => item.id === branch.itemId);
        const formName = branch.kind === 'mutation' ? 'Dị hóa' : 'Tiến hóa';
        return <div className="pet-evolution-option" key={branch.targetId}>
          <strong>{petInfo.name} → {target.name}</strong>
          <span>Cấp {branch.level}{branch.quantity > 0 ? ' · ' + (material?.name ?? 'Nguyên liệu #' + branch.itemId) + ' ×' + branch.quantity : ''}</span>
          {nextSlot && <span>{slot.maxHp} → {nextSlot.maxHp} HP tối đa · {skillNames?.join(', ')}</span>}
          <button className="btn btn-primary" disabled={!evolved} onClick={() => {
            if (!evolved) return;
            onUpdateSave(evolved);
            onToast(formName + ' thành ' + target.name + '.');
          }}><ArrowUpCircle size={12} /> {formName}</button>
        </div>;
      })}

      {/* Egg Hatching */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>
        Ấp Trứng Sủng Vật (Đang có: {playerSave.eggs ?? 0}):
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
    </div>
  );
};
