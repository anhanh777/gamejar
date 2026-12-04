import type { CustomPet } from '../types/game';
import { LEVEL_LIMIT } from '../services/gameplay';

export type SkillPracticeSettings = {
  casterId: number;
  opponentId: number;
  casterLevel: number;
  opponentLevel: number;
};

const levelOptions = Array.from({ length: LEVEL_LIMIT }, (_, index) => {
  const level = index + 1;
  return <option key={level} value={level}>{level}</option>;
});

export function SkillPracticePicker({ pets, settings, disabled, onChange }: {
  pets: CustomPet[];
  settings: SkillPracticeSettings;
  disabled?: boolean;
  onChange: (settings: SkillPracticeSettings) => void;
}) {
  const petOptions = pets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name} · #{pet.id}</option>);
  return <div className="skill-practice-picker">
    <div className="skill-practice-row">
      <label>Sủng vật ra đòn<select autoFocus value={settings.casterId} disabled={disabled}
        onChange={(event) => onChange({ ...settings, casterId: Number(event.target.value) })}>{petOptions}</select></label>
      <label>Cấp ra đòn<select value={settings.casterLevel} disabled={disabled}
        onChange={(event) => onChange({ ...settings, casterLevel: Number(event.target.value) })}>{levelOptions}</select></label>
    </div>
    <div className="skill-practice-row">
      <label>Sủng vật đối thủ<select value={settings.opponentId} disabled={disabled}
        onChange={(event) => onChange({ ...settings, opponentId: Number(event.target.value) })}>{petOptions}</select></label>
      <label>Cấp đối thủ<select value={settings.opponentLevel} disabled={disabled}
        onChange={(event) => onChange({ ...settings, opponentLevel: Number(event.target.value) })}>{levelOptions}</select></label>
    </div>
  </div>;
}
