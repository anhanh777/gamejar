import { useState } from 'react';
import { Box, Check, Save, Search } from 'lucide-react';
import type { CustomPet, GameDatabase, SaveModChange, StudioModState } from '../types/game';
import { getPetCombatant } from '../services/battleRules';
import { LEVEL_LIMIT, PARTY_LIMIT, STORAGE_LIMIT } from '../services/gameplay';
import { petFieldError } from '../services/petCatalog';
import { petPortraitSource } from '../services/studioArtwork';
import { elementName } from '../services/studioSkills';
import { PetAvatar } from './PetAvatar';
import { SpritePreview } from './SpritePreview';
import './SaveModPetForm.css';

const statFields = [
  ['hp', 'HP cơ bản'], ['atk', 'Tấn công'], ['def', 'Phòng thủ'], ['spd', 'Tốc độ'],
] as const;
type StatKey = typeof statFields[number][0];
type StatDraft = Partial<Record<StatKey, string>>;
const searchable = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');

export function SaveModPetForm({ gameDb, mods, starting, bankSize, partySize, onAdd, onSave }: {
  gameDb: GameDatabase;
  mods: StudioModState;
  starting: boolean;
  bankSize: number;
  partySize: number;
  onAdd: (change: Extract<SaveModChange, { category: 'pet' }>) => void;
  onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const [query, setQuery] = useState('');
  const [petId, setPetId] = useState<number>();
  const [level, setLevel] = useState('5');
  const [destination, setDestination] = useState<'party' | 'bank'>('bank');
  const [edits, setEdits] = useState<Record<number, StatDraft>>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const search = searchable(query.trim());
  const available = mods.pets.filter((pet) => !pet.archived);
  const pets = available.filter((pet) => searchable(pet.name + ' #' + pet.id).includes(search));
  const pet = available.find((entry) => entry.id === petId);
  const draft = pet && edits[pet.id];
  const profile: CustomPet | undefined = pet && {
    ...pet, ...Object.fromEntries(Object.entries(draft ?? {}).map(([key, value]) =>
      [key, value.trim() ? Number(value) : NaN])),
  };
  const statsDirty = Boolean(pet && profile && statFields.some(([key]) => pet[key] !== profile[key]));
  const statsError = profile && petFieldError(profile);
  const levelNumber = Number(level);
  const levelValid = Number.isInteger(levelNumber) && levelNumber >= 1 && levelNumber <= LEVEL_LIMIT;
  const party = starting && destination === 'party';
  const full = party ? partySize >= PARTY_LIMIT : bankSize >= STORAGE_LIMIT;
  const previewMods = profile && statsDirty ? { ...mods, pets: mods.pets.map((entry) => entry.id === profile.id ? profile : entry) } : mods;
  const preview = profile && levelValid && !statsError ? getPetCombatant(gameDb, previewMods,
    { petId: profile.id, level: levelNumber, hp: profile.hp, maxHp: profile.hp, exp: 0 }) : undefined;

  function clearEdits(id: number) {
    setEdits((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  async function saveStats() {
    if (!profile || statsError || !statsDirty || saving) return;
    setSaving(true);
    try {
      if (!await onSave(previewMods)) {
        setStatus('Chưa lưu được chỉ số loài.');
        return;
      }
      clearEdits(profile.id);
      setStatus('Đã lưu chỉ số của ' + profile.name + '.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Chưa lưu được chỉ số loài.');
    } finally {
      setSaving(false);
    }
  }

  return <form className="save-mod-form save-mod-pets" onSubmit={(event) => {
    event.preventDefault();
    if (pet && levelValid && !full && !statsError && !statsDirty && !saving) onAdd({
      category: 'pet', petId: pet.id, level: levelNumber, ...(starting ? { destination } : {}),
    });
  }} noValidate>
    <section className="save-mod-pet-picker" aria-labelledby="mod-pet-picker-title">
      <div className="save-mod-pet-heading">
        <h3 id="mod-pet-picker-title">Chọn sủng vật</h3>
        <small className="muted">{pets.length} loài</small>
      </div>
      <div className="save-mod-pet-search"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label="Tìm sủng vật theo tên hoặc mã" placeholder="Tìm theo tên hoặc mã"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {pets.length > 0 ? <div className="map-pet-avatar-grid save-mod-pet-grid" role="group" aria-label="Danh sách sủng vật">
        {pets.map((entry) => <PetAvatar key={entry.id} pet={entry} assets={mods.customAssets}
          selected={pet?.id === entry.id} className="map-pet-avatar save-mod-pet-avatar" size={48}
          onSelect={() => { if (!saving) { setPetId(entry.id); setStatus(''); } }} />)}
      </div> : <p className="muted" role="status">Không tìm thấy sủng vật phù hợp.</p>}
    </section>
    {pet && <>
      <section className="save-mod-pet-settings" aria-label={'Cài đặt ' + pet.name}>
        <div className="save-mod-selection">
          <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId} imageUrl={petPortraitSource(mods.customAssets, pet)}
            size={58} fitArtwork />
          <div><h3>{pet.name}</h3><small className="muted">#{pet.id} · {elementName(mods, pet.element)}</small></div>
          <Check className="save-mod-pet-check" size={18} aria-hidden="true" />
        </div>
        <div className="editor-fields">
          <label>Cấp sủng vật<input type="number" min={1} max={LEVEL_LIMIT} step={1} value={level}
            onChange={(event) => setLevel(event.target.value)} /></label>
          {starting && <label>Vị trí ban đầu<select value={destination}
            onChange={(event) => setDestination(event.target.value === 'party' ? 'party' : 'bank')}>
            <option value="bank">Ngân hàng</option><option value="party">Đội hình</option>
          </select></label>}
        </div>
        <fieldset className="save-mod-pet-stats" disabled={saving}>
          <legend>Chỉ số cơ bản của loài</legend>
          <div className="save-mod-pet-stat-grid">
            {statFields.map(([key, label]) => <label key={key}>{label}
              <input type="number" min={key === 'hp' ? 1 : 0} step={1} value={draft?.[key] ?? pet[key]}
                onChange={(event) => {
                  const value = event.target.value;
                  setEdits((current) => ({ ...current, [pet.id]: { ...current[pet.id], [key]: value } }));
                  setStatus('');
                }} />
            </label>)}
          </div>
          <small className="muted">Lưu vào hồ sơ loài. HP đã lưu của các cá thể đang nuôi được giữ lại.</small>
          {preview && <small className="save-mod-pet-preview">Trận thử cấp {levelNumber} · {preview.maxHp} HP · {preview.attack} ATK · {preview.defense} DEF · {preview.agility} SPD</small>}
          {statsError && <small role="alert">{statsError}</small>}
          {statsDirty && <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" disabled={Boolean(statsError) || saving}
              onClick={() => void saveStats()}><Save size={15} /> Lưu chỉ số loài</button>
            <button type="button" className="btn btn-quiet" onClick={() => { clearEdits(pet.id); setStatus(''); }}>Hủy chỉnh</button>
          </div>}
          {status && <small role="status">{status}</small>}
        </fieldset>
        {statsDirty && !statsError && <small className="muted">Lưu chỉ số loài trước khi thêm vào bản nháp.</small>}
        {!levelValid && <small role="alert">Cấp sủng vật phải từ 1 đến {LEVEL_LIMIT}.</small>}
        {full && <small role="status">{party ? 'Đội hình' : 'Ngân hàng'} sủng vật đã đầy.</small>}
        <button type="submit" className="btn btn-primary" disabled={!levelValid || full || Boolean(statsError) || statsDirty || saving}>
          <Box size={16} /> {party ? 'Thêm vào đội hình bản nháp' : 'Gửi vào ngân hàng bản nháp'}
        </button>
      </section>
    </>}
  </form>;
}
