import { useState, type ReactNode } from 'react';
import { LockKeyhole, Play, Sparkles, Star } from 'lucide-react';
import type { CustomPet, GameDatabase, StudioModState } from '../types/game';
import { getPetCombatant, previewSkillDamage } from '../services/battleRules';
import { elementName } from '../services/studioSkills';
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
  testingControls: ReactNode;
  onChange?: (change: Partial<CustomPet>) => void;
  onEdit?: () => void;
  onTest: (skillId: number) => void;
  onOpenSkill?: (skillId: number) => void;
}

export function PetSkillProfile({ gameDb, mods, pet, opponent, level, testingControls, onChange, onEdit, onTest, onOpenSkill }: PetSkillProfileProps) {
  const [selectedId, setSelectedId] = useState<number>();
  const [replay, setReplay] = useState(0);
  const skills = speciesSkills(gameDb, pet);
  const [starter] = speciesStarterSkills(pet);
  const group = pet.skillGroup ?? (pet.isCustom ? 1 : gameDb.db[0][pet.id]?.[18] ?? 1);
  const tiers = gameDb.db[8][group] ?? gameDb.db[8][1];
  const skill = skills.find(({ id }) => id === selectedId) ?? skills.find(({ id }) => id === starter) ?? skills[0];
  if (!skill) return <div className="pet-profile-stack">
    {testingControls}
    <p className="muted">Hệ này chưa có chiêu khả dụng. Thêm chiêu trong Kho Kỹ năng.</p>
  </div>;
  const { id, row, name } = skill;
  const starterName = skills.find((entry) => entry.id === starter)?.name ?? 'Chưa chọn';
  const actor = getPetCombatant(gameDb, mods, { petId: pet.id, level, hp: pet.hp, maxHp: pet.hp, exp: 0 });
  const enemyHp = Math.max(40, Math.round(opponent.hp * level / 10));
  const target = getPetCombatant(gameDb, mods, { petId: opponent.id, level, hp: enemyHp, maxHp: enemyHp, exp: 0 });
  const damage = previewSkillDamage(actor, target, skill);
  const effectId = skillEffectVisualId(id, pet, mods);

  return <div className="pet-profile-stack">
    <div className="pet-skill-heading">
      <h3>Chọn chiêu hệ {elementName(mods, pet.element)}</h3>
      <div className="pet-skill-starter"><Star size={16} aria-hidden="true" />
        <span><small>Chiêu khởi đầu</small><strong>{starterName}</strong></span>
      </div>
    </div>
    <div className="pet-skill-options" role="group" aria-label="Kỹ năng theo hệ">
      {skills.map((entry) => {
        const startsWithSkill = entry.id === starter;
        return <button type="button" key={entry.id} className="btn btn-secondary"
          aria-pressed={id === entry.id} onClick={() => setSelectedId(entry.id)}>
          <SkillThumbnail id={entry.row[10] ?? entry.id} imageUrl={imageSource(mods.customAssets, mods.skillArtwork?.[entry.id]?.iconAssetId)} />
          <span className="pet-skill-card-info">
            <strong>{entry.name}</strong>
            <small className={startsWithSkill ? 'pet-skill-card-starter' : undefined}>
              {startsWithSkill ? <><Star size={12} aria-hidden="true" /> Khởi đầu</> : entry.requiredLevel
                ? 'Học từ cấp ' + entry.requiredLevel : <><LockKeyhole size={12} aria-hidden="true" /> Chưa mở học</>}
            </small>
          </span>
        </button>;
      })}
    </div>
    <div className="pet-skill-workbench">
      <section className="pet-frame-editor" aria-label={'Gán chiêu ' + name}>
        <h3>Gán chiêu {name}</h3>
        {onChange ? <>
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" disabled={id === starter}
              onClick={() => onChange({ starterSkillId: id })}>{id === starter ? 'Đang là chiêu khởi đầu' : 'Đặt làm chiêu khởi đầu'}</button>
            {pet.starterSkillId !== undefined && <button type="button" className="btn btn-quiet"
              onClick={() => onChange({ starterSkillId: undefined })}>Dùng khởi đầu mặc định</button>}
          </div>
          <label className="pet-skill-learning-level">Cấp học {name}<select value={pet.skillLevels?.[id] ?? ''} onChange={(event) => {
            const next = { ...pet.skillLevels };
            if (event.target.value === '') delete next[id];
            else next[id] = Number(event.target.value);
            onChange({ skillLevels: next });
          }}>
            <option value="">Theo nhóm học mặc định</option>
            <option value={0}>Tắt học mới</option>
            {Array.from({ length: 50 }, (_, index) => index + 1).map((entry) => <option value={entry} key={entry}>Cấp {entry}</option>)}
          </select></label>
          <small>Pet trong đội học chiêu ở Chơi Game → Sủng vật → Kỹ năng.</small>
        </> : <div className="sheet-actions">
          <button type="button" className="btn btn-secondary" disabled={!onEdit} onClick={onEdit}>Sửa cách gán chiêu</button>
        </div>}
      </section>
      <section className="pet-frame-editor pet-skill-preview">
        <h3>Thử chiêu</h3>
        {testingControls}
        <PetProfileMedia spriteId={pet.spriteId} imageUrl={imageSource(mods.customAssets, pet.battleAssetId)}
          battleHeight={pet.battleHeight} targetBattleHeight={opponent.battleHeight}
          battleFacing={pet.battleFacing} targetBattleFacing={opponent.battleFacing}
          battleDetail={pet.battleDetail} targetBattleDetail={opponent.battleDetail}
          targetSpriteId={opponent.spriteId} targetImageUrl={imageSource(mods.customAssets, opponent.battleAssetId)}
          animations={pet.battleAnimations} targetAnimations={opponent.battleAnimations} images={mods.customAssets} effectId={effectId}
          videoEffect={mods.skillArtwork?.[effectId]?.effect}
          support={row[3] === 0 && row[9] === 1} motion="attack" replay={replay} />
        <div className="pet-profile-stack">
          <div className="pet-skill-metrics">
            <span>{row[3] === 0 ? 'Hiệu ứng trạng thái' : <><b>−{damage} HP</b> dự kiến</>}</span>
            <span><b>{row[5]}</b> lượt dùng khi đầy</span>
          </div>
          <p className="muted">{describeSkill(gameDb, skill, actor, target)}</p>
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setReplay(replay + 1)}><Sparkles size={16} /> Xem lại hiệu ứng</button>
            <button type="button" className="btn btn-primary" onClick={() => onTest(id)}><Play size={16} /> Thử chiêu trong trận</button>
            {onOpenSkill && <button type="button" className="btn btn-secondary" onClick={() => onOpenSkill(id)}>Mở trong Kho Kỹ năng</button>}
          </div>
        </div>
      </section>
    </div>
    {onChange && <details className="pet-frame-editor pet-skill-advanced">
      <summary>Nhóm học và hình ảnh hiệu ứng</summary>
      <div className="editor-fields skill-library-fields">
        <label>Nhóm học chiêu<select value={pet.skillGroup ?? ''} onChange={(event) =>
          onChange({ skillGroup: event.target.value === '' ? undefined : Number(event.target.value) })}>
          <option value="">Nhóm mặc định theo JAR</option>
          {gameDb.db[8].map((_, index) => <option value={index} key={index}>Nhóm {index}</option>)}
        </select></label>
        <div><strong>Cấp mở mặc định theo bậc</strong><div className="sheet-actions">{[0, 1, 2, 3].map((tier) => {
          const index = tiers.findIndex((threshold) => threshold >= tier);
          return <small key={tier}>Bậc {tier} · {index === -1 ? 'Khóa' : 'Cấp ' + [1, 10, 20, 30, 40][index]}</small>;
        })}</div></div>
      </div>
      <small>Mẫu hiệu ứng chỉ đổi hình ảnh khi loài này ra đòn.</small>
      <label>Mẫu hiệu ứng {name}<select value={pet.skillEffects?.[id] ?? ''} onChange={(event) => {
        const next = { ...pet.skillEffects };
        if (event.target.value === '') delete next[id];
        else next[id] = Number(event.target.value);
        onChange({ skillEffects: next });
      }}>
        <option value="">Theo Kho Kỹ năng</option>
        {gameDb.db[1].map((entry, index) => <option value={index} key={index}>{gameDb.chs[entry[1]]}</option>)}
      </select></label>
    </details>}
  </div>;
}
