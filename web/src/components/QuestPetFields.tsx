import { Gift, PawPrint, Swords } from 'lucide-react';
import type { CustomPet } from '../types/game';
import { imageSource, type StudioImages } from '../services/studioArtwork';
import { SpritePreview } from './SpritePreview';

type PickedPet = { petId: number; level: number };
type Props = {
  pets: CustomPet[];
  images: StudioImages;
  hasQuest: boolean;
  requiredPetId?: number;
  challenge?: PickedPet;
  reward?: PickedPet;
  onRequired: (petId?: number) => void;
  onChallenge: (pet?: PickedPet) => void;
  onReward: (pet?: PickedPet) => void;
};

export function QuestPetFields({ pets, images, hasQuest, requiredPetId, challenge, reward, onRequired, onChallenge, onReward }: Props) {
  const [expanded, setExpanded] = useState(true);
  const count = [hasQuest ? requiredPetId : undefined, challenge?.petId, hasQuest ? reward?.petId : undefined]
    .filter((id) => id !== undefined).length;
  const select = (label: string, id: number | undefined, onSelect: (id?: number) => void) => {
    const selected = pets.find((pet) => pet.id === id);
    return <div className="quest-pet-select">
      {selected && <SpritePreview size={32} spriteId={selected.portraitSpriteId ?? selected.spriteId}
        imageUrl={imageSource(images, selected.portraitAssetId ?? selected.battleAssetId)} fitArtwork />}
      <select aria-label={label} value={id ?? ''} onChange={(event) => onSelect(event.target.value === '' ? undefined : Number(event.target.value))}>
    <option value="">Không gán</option>
    {pets.filter((pet) => !pet.archived || pet.id === id).map((pet) =>
      <option key={pet.id} value={pet.id}>{pet.name}{pet.archived ? ' (đã ẩn)' : ''}</option>)}
      </select>
    </div>;
  };
  const level = (label: string, pet: PickedPet, onChange: (pet: PickedPet) => void) =>
    <label className="quest-pet-level">Cấp<input aria-label={label} type="number" min={1} max={50} required value={pet.level}
      onChange={(event) => onChange({ ...pet, level: Number(event.target.value) })} /></label>;

  return <details className="story-expander quest-pet-settings" open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary><PawPrint size={17} aria-hidden="true" /> Sủng vật trong nhiệm vụ
      {count > 0 && <small>{count} vai trò</small>}
    </summary>
    <div className="quest-pet-grid">
      {hasQuest && <div className="quest-pet-card">
        <h3><PawPrint size={16} aria-hidden="true" /> Pet cần giao</h3>
        {select('Pet cần giao', requiredPetId, onRequired)}
        <small>Giao 1 pet từ đội hình khi trả nhiệm vụ.</small>
      </div>}
      <div className="quest-pet-card">
        <h3><Swords size={16} aria-hidden="true" /> Pet của NPC</h3>
        {select('Pet của NPC', challenge?.petId, (petId) => onChallenge(petId === undefined ? undefined : { petId, level: challenge?.level ?? 5 }))}
        {challenge && level('Cấp pet của NPC', challenge, onChallenge)}
        <small>{hasQuest ? 'Phải thắng trận này để trả nhiệm vụ.' : 'Đấu tập khi nói chuyện với NPC.'}</small>
      </div>
      {hasQuest && <div className="quest-pet-card">
        <h3><Gift size={16} aria-hidden="true" /> Pet thưởng</h3>
        {select('Pet thưởng', reward?.petId, (petId) => onReward(petId === undefined ? undefined : { petId, level: reward?.level ?? 5 }))}
        {reward && level('Cấp pet thưởng', reward, onReward)}
        <small>Vào đội hình, hoặc ngân hàng nếu đội đã đầy.</small>
      </div>}
    </div>
  </details>;
}
import { useState } from 'react';
