import { useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, LockKeyhole } from 'lucide-react';
import type { CustomPet, GameDatabase, PartyPetSlot, StudioModState } from '../types/game';
import { learnedPetSkills, learnPetSkill, movePetSkill, PET_SKILL_LIMIT, skillCapacityAt, speciesSkills } from '../services/petSkillbook';
import { SkillThumbnail } from './BattleMoveBar';
import { imageSource } from '../services/studioArtwork';

export function PetSkillbook({ gameDb, mods, pet, slot, editable, onChange }: {
  gameDb: GameDatabase; mods: StudioModState; pet?: CustomPet; slot: PartyPetSlot; editable: boolean; onChange: (next: PartyPetSlot) => void;
}) {
  const [replacement, setReplacement] = useState<{ incoming: number; outgoing: number }>();
  const learned = learnedPetSkills(gameDb, pet, slot);
  const catalog = speciesSkills(gameDb, pet);
  const unlearned = catalog.filter((skill) => !learned.some((move) => move.id === skill.id));
  const capacity = skillCapacityAt(slot.level);
  const replaceable = learned.filter((skill) => slot.legacySkillIds?.includes(skill.id));

  return <div className="pet-skillbook">
    <p className="muted">{learned.length}/{PET_SKILL_LIMIT} chiêu đã học
      {learned.length < PET_SKILL_LIMIT && learned.length >= capacity ? ` · Chỗ tiếp theo ở cấp ${learned.length * 10}` : ''}
    </p>
    {!editable && <p className="muted">Rút sủng vật vào đội để học và đổi thứ tự.</p>}
    {learned.length > 0 && <ol className="learned-skills" aria-label="Chiêu đã học">
      {learned.map(({ id, name, row, remaining }, index) => <li key={id} className="pet-skill-row">
        <span className="skill-slot-number" aria-label={`Ô ${index + 1}`}>{index + 1}</span>
        <SkillThumbnail id={id} imageUrl={imageSource(mods.customAssets, mods.skillArtwork?.[id]?.iconAssetId)} />
        <span className="pet-skill-name"><strong>{name}</strong><small>{remaining}/{row[5]} lượt</small></span>
        {editable && <div className="pet-skill-actions">
          {([-1, 1] as const).map((direction) => {
            const Icon = direction < 0 ? ArrowUp : ArrowDown;
            return <button key={direction} type="button" className="btn btn-icon"
              aria-label={`Đưa ${name} ${direction < 0 ? 'lên' : 'xuống'}`}
              disabled={index + direction < 0 || index + direction >= learned.length}
              onClick={() => {
                const next = movePetSkill(gameDb, pet, slot, id, direction);
                if (next) onChange(next);
              }}><Icon size={16} aria-hidden="true" /></button>;
          })}
        </div>}
      </li>)}
    </ol>}
    {editable && unlearned.length > 0 && <details className="learnable-skills">
      <summary>Học kỹ năng</summary>
      <div className="pet-skill-list">{unlearned.map(({ id, name, row, requiredLevel }) => {
        const legacy = slot.legacySkillIds?.includes(id);
        const eligible = legacy || requiredLevel !== undefined && slot.level >= requiredLevel;
        const openSlot = learned.length < capacity;
        const canSwap = Boolean(legacy && replaceable.length);
        return <div key={id} className="learnable-skill">
          <div className="pet-skill-row">
            <SkillThumbnail id={id} imageUrl={imageSource(mods.customAssets, mods.skillArtwork?.[id]?.iconAssetId)} />
            <span className="pet-skill-name"><strong>{name}</strong><small>{legacy
              ? `Chiêu từ save cũ · ${Math.max(0, row[5] - (slot.skillUses?.[id] ?? 0))}/${row[5]} lượt`
              : requiredLevel === undefined ? 'Dòng này không học được' : `Cấp ${requiredLevel} · ${row[5]} lượt`}</small></span>
            <button type="button" className="btn btn-secondary" aria-label={`${openSlot ? 'Học' : canSwap ? 'Đổi sang' : 'Học'} ${name}`}
              disabled={!eligible || !openSlot && !canSwap}
              onClick={() => {
                if (!openSlot && canSwap) {
                  setReplacement({ incoming: id, outgoing: replaceable[0].id });
                  return;
                }
                const next = learnPetSkill(gameDb, pet, slot, id);
                if (next) onChange(next);
              }}>
              {eligible ? <BookOpen size={15} aria-hidden="true" /> : <LockKeyhole size={15} aria-hidden="true" />}
              {openSlot ? 'Học' : canSwap ? 'Đổi chiêu' : 'Hết chỗ'}
            </button>
          </div>
          {replacement?.incoming === id && <div className="pet-skill-replacement">
            <select aria-label={`Chiêu được thay bằng ${name}`} value={replacement.outgoing}
              onChange={(event) => setReplacement({ incoming: id, outgoing: Number(event.target.value) })}>
              {replaceable.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
            </select>
            <button type="button" className="btn btn-primary" onClick={() => {
              const next = learnPetSkill(gameDb, pet, slot, id, replacement.outgoing);
              if (next) onChange(next);
              setReplacement(undefined);
            }}>Xác nhận đổi</button>
            <button type="button" className="btn btn-quiet" onClick={() => setReplacement(undefined)}>Hủy</button>
          </div>}
        </div>;
      })}</div>
    </details>}
  </div>;
}
