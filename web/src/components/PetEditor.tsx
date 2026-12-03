import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Copy, Eye, EyeOff, Gamepad2, Pencil, Plus, RotateCcw, Save, Search, Trash2, UserPlus, X } from 'lucide-react';
import type { CustomPet, PlayerSaveState, StudioModState } from '../types/game';
import { PARTY_LIMIT, receivePet, STORAGE_LIMIT } from '../services/gameplay';
import { nextSpeciesId, PET_ELEMENTS, petFieldError, petReferences } from '../services/petCatalog';
import { starterSkills } from '../services/petSkillbook';
import { hasSpriteArtwork } from '../services/spriteRenderer';
import { SpritePreview } from './SpritePreview';

interface PetEditorProps {
  mods: StudioModState;
  originals: CustomPet[];
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState) => void;
  onUpdateSave: (next: PlayerSaveState) => void;
  onPlayTest: (save: PlayerSaveState) => void;
}

const numericFields = [
  ['hp', 'HP cơ bản'], ['atk', 'Tấn công (ATK)'], ['def', 'Phòng thủ (DEF)'],
  ['spd', 'Tốc độ (SPD)'], ['spriteId', 'Mã sprite'],
] as const;

type NumericField = typeof numericFields[number][0];
type PetDraft = {
  base: CustomPet;
  name: string;
  element: number;
  wild: boolean;
  numbers: Record<NumericField, string>;
  creating: boolean;
};

function makeDraft(base: CustomPet, creating = false): PetDraft {
  return { base, creating, name: base.name, element: base.element, wild: base.wild !== false,
    numbers: { hp: String(base.hp), atk: String(base.atk), def: String(base.def),
      spd: String(base.spd), spriteId: String(base.spriteId) } };
}

export function PetEditor({ mods, originals, playerSave, onUpdateMods, onUpdateSave, onPlayTest }: PetEditorProps) {
  const [search, setSearch] = useState('');
  const [elementFilter, setElementFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | undefined>(mods.pets[0]?.id);
  const [draft, setDraft] = useState<PetDraft>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingSave = useRef<AbortController>();
  useEffect(() => () => pendingSave.current?.abort(), []);

  const filtered = mods.pets.filter((pet) =>
    pet.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')) &&
    (elementFilter === 'all' || pet.element === Number(elementFilter)));
  const selected = draft?.base ?? filtered.find((pet) => pet.id === selectedId) ?? filtered[0];
  const original = selected && originals[selected.id];
  const usage = selected && !draft?.creating ? petReferences(selected.id, playerSave, mods) : undefined;
  const owned = Boolean(usage && (usage.party || usage.bank));
  const canDelete = Boolean(usage && !original && !owned && !usage.trainers.length);
  const destination = playerSave.party.length < PARTY_LIMIT ? 'đội hình'
    : (playerSave.storedPets?.length ?? 0) < STORAGE_LIMIT ? 'ngân hàng' : undefined;

  function createDraft(source?: CustomPet) {
    const id = nextSpeciesId(mods, playerSave, originals.length);
    if (!Number.isSafeInteger(id + 1)) return setMessage('Đã hết mã loài có thể cấp.');
    const defaults = { name: 'Sủng vật mới', element: 0, hp: 180, atk: 35, def: 25, spd: 28, spriteId: 86 };
    const fields = source ?? defaults;
    setSearch('');
    setElementFilter('all');
    setDraft(makeDraft({ ...fields, id, name: source ? fields.name + ' (bản sao)' : fields.name,
      isCustom: true, wild: false, archived: false, speciesKey: crypto.randomUUID() }, true));
    setMessage('');
  }

  function commitMods(next: StudioModState, success: string) {
    try {
      onUpdateMods(next);
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu thay đổi.');
      return false;
    }
  }

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    const number = (key: NumericField) => draft.numbers[key].trim() ? Number(draft.numbers[key]) : NaN;
    const pet = { ...draft.base, name: draft.name.trim(), element: draft.element, wild: draft.wild,
      hp: number('hp'), atk: number('atk'), def: number('def'), spd: number('spd'), spriteId: number('spriteId') };
    const error = petFieldError(pet);
    if (error) return setMessage(error);
    if (owned && pet.element !== draft.base.element) return setMessage('Loài đang được nuôi nên hệ được khóa.');
    const request = new AbortController();
    pendingSave.current = request;
    setBusy(true);
    try {
      const hasArtwork = await hasSpriteArtwork(pet.spriteId);
      if (request.signal.aborted) return;
      if (!hasArtwork) return setMessage('Mã sprite này chưa có ảnh dùng được.');
      const next = draft.creating
        ? { ...mods, nextPetId: pet.id + 1, pets: [pet, ...mods.pets] }
        : { ...mods, pets: mods.pets.map((entry) => entry.id === pet.id ? pet : entry) };
      if (commitMods(next, 'Đã lưu sủng vật.')) {
        setSelectedId(pet.id);
        setSearch('');
        setElementFilter('all');
        setDraft(undefined);
      }
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  function grant(pet: CustomPet, practice: boolean) {
    const error = petFieldError(pet);
    if (error) return setMessage(error);
    if (pet.archived) return;
    if (!practice && (!destination || !window.confirm('Thêm ' + pet.name + ' cấp 5 vào ' + destination + ' của save đang chơi?'))) return;
    const source = practice ? { ...playerSave, party: playerSave.party.slice(0, PARTY_LIMIT - 1) } : playerSave;
    const next = receivePet(source, { petId: pet.id, level: 5, hp: pet.hp, maxHp: pet.hp, exp: 0,
      learnedSkillIds: starterSkills(pet.element) });
    if (!next) return setMessage('Không thể nhận sủng vật.');
    if (practice) {
      onPlayTest({ ...next, party: [next.party[next.party.length - 1], ...source.party] });
      return;
    }
    try {
      onUpdateSave(next);
      setMessage('Đã thêm ' + pet.name + ' vào ' + destination + '.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu tiến trình.');
    }
  }

  function setArchived(pet: CustomPet) {
    const pets = mods.pets.map((entry) => entry.id === pet.id ? { ...entry, archived: !pet.archived } : entry);
    commitMods({ ...mods, pets }, pet.archived ? 'Đã hiện lại loài.' : 'Đã ẩn loài. Cá thể và NPC đang dùng vẫn giữ liên kết.');
  }

  function deleteSpecies(pet: CustomPet) {
    if (!canDelete || !window.confirm('Xóa vĩnh viễn loài ' + pet.name + ' #' + pet.id + '?')) return;
    const next = { ...mods, pets: mods.pets.filter((entry) => entry.id !== pet.id),
      deletedPetIds: [...(mods.deletedPetIds ?? []), pet.id], nextPetId: nextSpeciesId(mods, playerSave, originals.length) };
    if (commitMods(next, 'Đã xóa loài.')) setSelectedId(undefined);
  }

  function restoreSpecies(pet: CustomPet) {
    if (!original) return;
    if (owned && pet.element !== original.element) return setMessage('Khôi phục sẽ đổi hệ của cá thể đang nuôi.');
    if (!window.confirm('Khôi phục ' + original.name + ' theo dữ liệu JAR?')) return;
    commitMods({ ...mods, pets: mods.pets.map((entry) => entry.id === pet.id ? original : entry) }, 'Đã khôi phục loài gốc.');
  }

  const previewId = draft ? Number(draft.numbers.spriteId || NaN) : selected?.spriteId;
  return <div className="editor-layout">
    <aside className="panel pet-catalog-list">
      <button className="btn btn-primary" disabled={Boolean(draft)} onClick={() => createDraft()}><Plus size={16} /> Tạo loài mới</button>
      <div className="pet-catalog-search">
        <Search size={15} aria-hidden="true" />
        <input type="search" aria-label="Tìm sủng vật" placeholder="Tìm sủng vật…" value={search}
          onChange={(event) => setSearch(event.target.value)} />
      </div>
      <select aria-label="Lọc sủng vật theo hệ" value={elementFilter} onChange={(event) => setElementFilter(event.target.value)}>
        <option value="all">Tất cả hệ</option>
        {PET_ELEMENTS.map((element, index) => <option key={element} value={index}>{element}</option>)}
      </select>
      <div className="editor-results">
        {!filtered.length && <p className="muted">Không tìm thấy sủng vật.</p>}
        {filtered.map((pet) => <button key={pet.id} className="pet-catalog-row" type="button"
          aria-pressed={selected?.id === pet.id} disabled={Boolean(draft)}
          onClick={() => { setSelectedId(pet.id); setMessage(''); }}>
          <SpritePreview spriteId={pet.spriteId} size={40} />
          <span><strong>{pet.name}</strong><small>#{pet.id} · {PET_ELEMENTS[pet.element]} · HP {pet.hp}</small></span>
          {pet.archived && <span className="badge">Đã ẩn</span>}
        </button>)}
      </div>
    </aside>

    <section className="panel pet-catalog-details">
      {selected && <>
        <header className="studio-toolbar">
          <div className="pet-catalog-title">
            {previewId !== undefined && Number.isSafeInteger(previewId) && previewId >= 0 &&
              <SpritePreview spriteId={previewId} size={76} />}
            <div>
              <h2>{draft ? (draft.creating ? 'Loài mới' : 'Sửa loài') : selected.name}</h2>
              <p className="muted">#{selected.id} · {draft ? 'Bản nháp' : selected.archived ? 'Đã ẩn' : original ? 'Loài gốc' : 'Loài tùy chỉnh'}</p>
            </div>
          </div>
          {!draft && <button className="btn btn-primary" onClick={() => { setDraft(makeDraft(selected)); setMessage(''); }}>
            <Pencil size={16} /> Sửa
          </button>}
        </header>
        {usage && <p className="muted">
          Đội hình {usage.party} · Ngân hàng {usage.bank} · NPC {usage.trainers.length}
          {usage.trainers.length > 0 && ' (' + usage.trainers.map((npc) => npc.name).join(', ') + ')'}
        </p>}
        {draft ? <form className="pet-catalog-form" onSubmit={saveDraft} noValidate>
          <fieldset disabled={busy} className="editor-fields">
            <label>Tên sủng vật<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
            <label>Hệ<select value={draft.element} disabled={owned}
              onChange={(event) => setDraft({ ...draft, element: Number(event.target.value) })}>
              {PET_ELEMENTS.map((element, index) => <option key={element} value={index}>{element}</option>)}
            </select></label>
            {numericFields.map(([field, label]) => <label key={field}>{label}
              <input type="number" min={field === 'hp' ? 1 : 0} step={1} value={draft.numbers[field]}
                onChange={(event) => setDraft({ ...draft, numbers: { ...draft.numbers, [field]: event.target.value } })} />
            </label>)}
          </fieldset>
          <label className="pet-catalog-check"><input type="checkbox" checked={draft.wild} disabled={busy}
            onChange={(event) => setDraft({ ...draft, wild: event.target.checked })} /> Xuất hiện hoang dã trên map</label>
          {owned && <p className="muted">Hệ được khóa vì đang có cá thể trong save. HP cơ bản mới áp dụng khi nhận cá thể mới.</p>}
          <div className="sheet-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}><Save size={16} /> {busy ? 'Đang kiểm tra…' : 'Lưu'}</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setDraft(undefined); setMessage(''); }}><X size={16} /> Hủy</button>
          </div>
        </form> : <>
          <dl className="editor-fields pet-catalog-stats">
            <div><dt>Hệ</dt><dd>{PET_ELEMENTS[selected.element]}</dd></div>
            {numericFields.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{selected[field]}</dd></div>)}
            <div><dt>Gặp ngoài map</dt><dd>{!selected.archived && selected.wild !== false ? 'Có' : 'Tắt'}</dd></div>
          </dl>
          <div className="sheet-actions">
            <button className="btn btn-secondary" disabled={selected.archived} onClick={() => grant(selected, true)}><Gamepad2 size={16} /> Chơi thử</button>
            <button className="btn btn-secondary" disabled={selected.archived || !destination} onClick={() => grant(selected, false)}><UserPlus size={16} />
              {destination ? 'Thêm vào ' + destination : 'Đội hình và ngân hàng đầy'}
            </button>
            <button className="btn btn-secondary" onClick={() => createDraft(selected)}><Copy size={16} /> Tạo bản sao</button>
            <button className="btn btn-secondary" onClick={() => setArchived(selected)}>
              {selected.archived ? <Eye size={16} /> : <EyeOff size={16} />} {selected.archived ? 'Hiện lại' : 'Ẩn loài'}
            </button>
            {original
              ? <button className="btn btn-secondary" onClick={() => restoreSpecies(selected)}><RotateCcw size={16} /> Khôi phục theo JAR</button>
              : <button className="btn btn-danger" disabled={!canDelete} onClick={() => deleteSpecies(selected)}><Trash2 size={16} /> Xóa loài</button>}
          </div>
          {!original && !canDelete && <p className="muted">Có cá thể hoặc NPC đang dùng loài này. Có thể ẩn loài.</p>}
        </>}
      </>}
      {message && <p role="status">{message}</p>}
    </section>
  </div>;
}
