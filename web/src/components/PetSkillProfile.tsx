import { useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import type { CustomPet, GameDatabase, StudioModState } from '../types/game';
import { getPetCombatant, previewSkillDamage } from '../services/battleRules';
import { describeSkill } from '../services/skillDescription';
import { speciesSkills, speciesStarterSkills } from '../services/petSkillbook';
import { SkillThumbnail } from './BattleMoveBar';
import { PetProfileMedia } from './PetProfileMedia';
import { imageSource } from '../services/studioArtwork';
import { skillEffectVisualId } from '../services/skillArtwork';

interface PetSkillProfileProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  pet: CustomPet;
  opponent: CustomPet;
  level: number;
  onChange?: (change: Partial<CustomPet>) => void;
  onTest: (skillId: number) => void;
  onOpenSkill?: (skillId: number) => void;
}

export function PetSkillProfile({ gameDb, mods, pet, opponent, level, onChange, onTest, onOpenSkill }: PetSkillProfileProps) {
  const [selectedId, setSelectedId] = useState<number>();
  const [replay, setReplay] = useState(0);
  const skills = speciesSkills(gameDb, pet);
  const [starter] = speciesStarterSkills(pet);
  const group = pet.skillGroup ?? (pet.isCustom ? 1 : gameDb.db[0][pet.id]?.[18] ?? 1);
  const tiers = gameDb.db[8][group] ?? gameDb.db[8][1];
  const skill = skills.find(({ id }) => id === selectedId) ?? skills.find(({ id }) => id === starter) ?? skills[0];
  if (!skill) return <p className="muted">Hệ này chưa có chiêu khả dụng. Thêm chiêu trong Kho Kỹ năng.</p>;
  const { id, row, name, requiredLevel } = skill;
  const actor = getPetCombatant(gameDb, mods, { petId: pet.id, level, hp: pet.hp, maxHp: pet.hp, exp: 0 });
  const enemyHp = Math.max(40, Math.round(opponent.hp * level / 10));
  const target = getPetCombatant(gameDb, mods, { petId: opponent.id, level, hp: enemyHp, maxHp: enemyHp, exp: 0 });
  const damage = previewSkillDamage(actor, target, skill);
  const effectId = skillEffectVisualId(id, pet, mods);
  const usingEffect = mods.pets.filter((entry) => entry.id !== pet.id && speciesSkills(gameDb, entry)
    .some((entrySkill) => skillEffectVisualId(entrySkill.id, entry, mods) === effectId)).length;

  return <div className="pet-profile-stack">
    <div className="editor-fields skill-library-fields">
      <label>Nhóm học chiêu<select value={pet.skillGroup ?? ''} disabled={!onChange} onChange={(event) =>
        onChange?.({ skillGroup: event.target.value === '' ? undefined : Number(event.target.value) })}>
        <option value="">Mặc định · Nhóm {pet.isCustom ? 1 : gameDb.db[0][pet.id]?.[18] ?? 1}</option>
        {gameDb.db[8].map((_, index) => <option value={index} key={index}>Nhóm {index}</option>)}
      </select></label>
      <div><strong>Cấp mở theo bậc</strong><div className="sheet-actions">{[0, 1, 2, 3].map((tier) => {
        const index = tiers.findIndex((threshold) => threshold >= tier);
        return <small key={tier}>Bậc {tier} · {index === -1 ? 'Khóa' : 'Cấp ' + [1, 10, 20, 30, 40][index]}</small>;
      })}</div></div>
    </div>
    <div className="pet-skill-options" role="group" aria-label="Kỹ năng theo hệ">
      {skills.map((entry) => <button type="button" key={entry.id} className="btn btn-secondary"
        aria-pressed={id === entry.id} onClick={() => setSelectedId(entry.id)}>
        <SkillThumbnail id={entry.row[10] ?? entry.id} imageUrl={imageSource(mods.customAssets, mods.skillArtwork?.[entry.id]?.iconAssetId)} />
        <span>{entry.name}<small>{entry.id === starter ? 'Khởi đầu' : entry.requiredLevel ? 'Cấp ' + entry.requiredLevel : 'Tắt học mới'}</small></span>
      </button>)}
    </div>
    <div className="pet-profile-media-grid">
      <PetProfileMedia spriteId={pet.spriteId} imageUrl={imageSource(mods.customAssets, pet.battleAssetId)}
        battleHeight={pet.battleHeight} targetBattleHeight={opponent.battleHeight}
        targetSpriteId={opponent.spriteId} targetImageUrl={imageSource(mods.customAssets, opponent.battleAssetId)}
        animations={pet.battleAnimations} targetAnimations={opponent.battleAnimations} images={mods.customAssets} effectId={effectId}
        videoEffect={mods.skillArtwork?.[effectId]?.effect}
        support={row[3] === 0 && row[9] === 1} motion="attack" replay={replay} />
      <div className="pet-profile-stack">
        <strong>{name}</strong>
        <span>{row[3] === 0 ? 'Hiệu ứng trạng thái' : 'Dự kiến −' + damage + ' HP'} · {row[5]} lượt dùng khi đầy</span>
        <p className="muted">{describeSkill(gameDb, skill, actor, target)}</p>
        <div className="sheet-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setReplay(replay + 1)}><Sparkles size={16} /> Xem lại hiệu ứng</button>
          <button type="button" className="btn btn-primary" onClick={() => onTest(id)}><Play size={16} /> Thử chiêu trong trận</button>
          {onOpenSkill && <button type="button" className="btn btn-secondary" onClick={() => onOpenSkill(id)}>Mở trong Kho Kỹ năng</button>}
        </div>
      </div>
    </div>
    <p className="muted">Mẫu hiệu ứng #{effectId} · {usingEffect} loài khác dùng mẫu này. Tùy chỉnh áp dụng riêng cho loài đang xem.</p>
    {onChange && <div className="editor-fields">
      <label>Chiêu khởi đầu<select value={starter ?? ''} onChange={(event) =>
        onChange({ starterSkillId: event.target.value === '' ? undefined : Number(event.target.value) })}>
        <option value="">{pet.element < 7 ? 'Theo hệ' : 'Chưa chọn'}</option>
        {skills.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}
      </select></label>
      <label>Cấp học {name}<select value={pet.skillLevels?.[id] ?? ''} onChange={(event) => {
        const next = { ...pet.skillLevels };
        if (event.target.value === '') delete next[id];
        else next[id] = Number(event.target.value);
        onChange({ skillLevels: next });
      }}>
        <option value="">Theo JAR hoặc nhóm mặc định</option>
        <option value={0}>Tắt học mới</option>
        {Array.from({ length: 50 }, (_, index) => index + 1).map((entry) => <option value={entry} key={entry}>Cấp {entry}</option>)}
      </select></label>
      <label>Mẫu hiệu ứng {name}<select value={pet.skillEffects?.[id] ?? ''} onChange={(event) => {
        const next = { ...pet.skillEffects };
        if (event.target.value === '') delete next[id];
        else next[id] = Number(event.target.value);
        onChange({ skillEffects: next });
      }}>
        <option value="">Theo Kho Kỹ năng</option>
        {gameDb.db[1].map((entry, index) => <option value={index} key={index}>{gameDb.chs[entry[1]]}</option>)}
      </select></label>
    </div>}
  </div>;
}
