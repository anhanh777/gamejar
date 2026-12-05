import { useState } from 'react';
import { Gift, PawPrint, RotateCcw, Save, Swords } from 'lucide-react';
import type { StudioModState } from '../types/game';
import { editableStoryPet, storyPetKey, storyPetLevelLimit } from '../services/nativeStoryPets';
import { storyEventPets, type StoryEvent } from '../services/storyPath';
import { imageSource } from '../services/studioArtwork';
import { SpritePreview } from './SpritePreview';

export function OriginalStoryPetEditor({ reference, mods, onSave }: {
  reference: StoryEvent; mods: StudioModState; onSave: (edits: Record<string, string | number>) => Promise<boolean>;
}) {
  const { location: { path, room }, event } = reference;
  const slots = storyEventPets(reference);
  const edits = mods.nativeEdits?.[path] ?? {};
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const key = (command: number, slot: number, field: 'id' | 'level') => storyPetKey(room.id, event.id, command, slot, field);
  const writable = slots.filter(({ command, slot }) => editableStoryPet(path, room, event, command, slot));
  const hasEdits = writable.some(({ command, slot }) => ['id', 'level'].some((field) =>
    edits[key(command, slot, field as 'id' | 'level')] !== undefined));

  const change = (name: string, value: number) => {
    setDraft((previous) => ({ ...previous, [name]: value }));
    setStatus('');
  };

  async function save(restore = false) {
    const next = { ...edits };
    for (const pet of writable) {
      const idKey = key(pet.command, pet.slot, 'id');
      const levelKey = key(pet.command, pet.slot, 'level');
      if (restore) { delete next[idKey]; delete next[levelKey]; continue; }
      const id = draft[idKey];
      const level = draft[levelKey];
      if (id !== undefined && !mods.pets.some((option) => option.id === id)) {
        setStatus('Chọn một sủng vật trong danh mục.');
        return;
      }
      const maxLevel = storyPetLevelLimit(pet.level);
      if (level !== undefined && (!Number.isInteger(level) || level < 1 || level > maxLevel)) {
        setStatus('Cấp sủng vật ở ô này phải từ 1 đến ' + maxLevel + '.');
        return;
      }
      if (id !== undefined) { if (id === pet.petId) delete next[idKey]; else next[idKey] = id; }
      if (level !== undefined) { if (level === pet.level) delete next[levelKey]; else next[levelKey] = level; }
    }
    setBusy(true);
    try {
      if (await onSave(next)) {
        setDraft({});
        setStatus(restore ? 'Đã khôi phục đội pet gốc.' : 'Đã lưu thay đổi để xuất sang JAR.');
      }
    } finally { setBusy(false); }
  }

  return <section className="story-pet-editor" aria-label="Sủng vật của sự kiện">
    <h3>Sủng vật của sự kiện</h3>
    <div className="quest-pet-grid">
      {slots.map(({ role, petId, level, command, slot }) => {
        const idKey = key(command, slot, 'id'), levelKey = key(command, slot, 'level');
        const id = Number(draft[idKey] ?? edits[idKey] ?? petId);
        const picked = mods.pets.find((pet) => pet.id === id);
        const label = role === 'battle' ? 'Pet đối thủ' : role === 'reward' ? 'Pet thưởng' : 'Pet cần giao';
        const Icon = role === 'battle' ? Swords : role === 'reward' ? Gift : PawPrint;
        const canEdit = Boolean(editableStoryPet(path, room, event, command, slot));
        return <div className="quest-pet-card" key={idKey}>
          <h3><Icon size={16} aria-hidden="true" /> {label}{role === 'battle' && slot > 0 ? ' ' + (slot + 1) : ''}</h3>
          <div className="quest-pet-select">
            {picked && <SpritePreview size={32} spriteId={picked.portraitSpriteId ?? picked.spriteId}
              imageUrl={imageSource(mods.customAssets, picked.portraitAssetId ?? picked.battleAssetId)} fitArtwork />}
            {canEdit ? <select aria-label={'Thay ' + label + ' ' + (slot + 1)} value={id} disabled={busy}
              onChange={(e) => change(idKey, Number(e.target.value))}>
              {!picked && <option value={id}>Pet #{id}</option>}
              {mods.pets.filter((pet) => !pet.archived || pet.id === id).map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
            </select> : <span>{picked?.name ?? 'Pet #' + id}</span>}
          </div>
          {canEdit ? <label className="quest-pet-level">Cấp
            <input aria-label={'Cấp ' + label + ' ' + (slot + 1)} type="number" min={1} max={storyPetLevelLimit(level)} step={1}
              value={draft[levelKey] ?? edits[levelKey] ?? level} disabled={busy} onChange={(e) => change(levelKey, Number(e.target.value))} />
          </label> : <small>{role === 'delivery' ? 'Gắn với điều kiện giao pet gốc.' : 'Gắn với lựa chọn hoặc giới hạn của sự kiện gốc.'}</small>}
        </div>;
      })}
    </div>
    {writable.length > 0 && <div className="sheet-actions">
      <button type="button" className="btn btn-primary" disabled={busy || !Object.keys(draft).length}
        onClick={() => void save()}><Save size={16} aria-hidden="true" /> Lưu sủng vật</button>
      <button type="button" className="btn btn-secondary" disabled={busy || !hasEdits}
        onClick={() => void save(true)}><RotateCcw size={16} aria-hidden="true" /> Khôi phục gốc</button>
    </div>}
    {status && <small role="status">{status}</small>}
  </section>;
}
