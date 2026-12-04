import { useState } from 'react';
import { Archive, Plus, RotateCcw, Save } from 'lucide-react';
import type { GameDatabase, StudioElement, StudioModState, StudioSkill } from '../types/game';
import { speciesStarterSkills } from '../services/petSkillbook';
import { CATALOG_ID_LIMIT, catalogError, elementName, listElements, PET_ELEMENTS } from '../services/studioSkills';
import { SkillEffectPreview } from './SkillEffectPreview';
import { SkillThumbnail } from './BattleMoveBar';
import { imageSource } from '../services/studioArtwork';

type Draft = { kind: 'element'; id?: number; entry: StudioElement } | { kind: 'skill'; id?: number; entry: StudioSkill };

export function SkillCatalogEditor({ original, db, mods, onSave, onOpen }: {
  original: GameDatabase; db: GameDatabase; mods: StudioModState;
  onSave: (next: StudioModState) => void; onOpen: (id: number) => void;
}) {
  const [filter, setFilter] = useState(0);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [message, setMessage] = useState('');
  const [playback, setPlayback] = useState<{ id: number }>();
  const elements = listElements(mods, true);
  const archived = mods.elements?.[filter]?.archived;
  const species = mods.pets.filter((pet) => !pet.archived && pet.element === filter);
  const skills = db.db[1].flatMap((row, id) => row[0] === filter ? [{ row, id, name: db.chs[row[1]] }] : []);
  const matching = skills.filter(({ id, name }) => (name + ' #' + id).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));

  function save(next: StudioModState, success: string) {
    try {
      const issue = catalogError(original, next);
      if (issue) throw new Error(issue);
      onSave(next);
      setMessage(success);
      setDraft(undefined);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được danh mục.');
      return false;
    }
  }

  function newSkill() {
    const templateId = original.db[1].findIndex((row) => row[0] === filter);
    const id = Math.max(0, templateId);
    const row = original.db[1][id];
    setDraft({ kind: 'skill', entry: { name: '', element: filter, templateId: id, power: row[3], uses: row[5], tier: row[4] } });
    setMessage('');
  }

  function editSkill(id: number, row: number[]) {
    setDraft({ kind: 'skill', id, entry: mods.skills?.[id] ?? {
      name: db.chs[row[1]], element: row[0], templateId: id, power: row[3], uses: row[5], tier: row[4],
    } });
    setMessage('');
  }

  function archiveSkill(id: number, row: number[]) {
    const isHidden = db.hiddenSkills?.has(id) ?? false;
    if (!isHidden && species.some((pet) => speciesStarterSkills(pet).includes(id))) {
      setMessage('Chiêu đang được dùng làm chiêu khởi đầu. Hãy đổi chiêu khởi đầu của các loài liên quan trước.');
      return;
    }
    const entry = mods.skills?.[id] ?? { name: db.chs[row[1]], element: row[0], templateId: id,
      power: row[3], uses: row[5], tier: row[4] };
    save({ ...mods, skills: { ...mods.skills, [id]: { ...entry, archived: !isHidden } } },
      isHidden ? 'Đã khôi phục chiêu.' : 'Đã ẩn chiêu khỏi danh sách học mới.');
  }

  function submit() {
    if (!draft) return;
    const name = draft.entry.name.trim();
    if (!name || name.length > 100) {
      setMessage('Nhập tên từ 1 đến 100 ký tự.');
      return;
    }
    if (draft.kind === 'element') {
      const id = draft.id ?? 1 + Math.max(PET_ELEMENTS.length - 1, ...elements.map((entry) => entry.id));
      if (id > CATALOG_ID_LIMIT) return setMessage('Đã hết mã hệ.');
      if (save({ ...mods, elements: { ...mods.elements, [id]: { ...draft.entry, name } } }, 'Đã lưu hệ.')) setFilter(id);
      return;
    }
    const entry = draft.entry;
    const id = draft.id ?? Math.max(original.db[1].length, 1 + Math.max(-1, ...Object.keys(mods.skills ?? {}).map(Number)));
    if (id > CATALOG_ID_LIMIT) return setMessage('Đã hết mã chiêu.');
    if (!Number.isInteger(entry.power) || entry.power < 0 || entry.power > 1000 ||
        !Number.isInteger(entry.uses) || entry.uses < 1 || entry.uses > 999) {
      setMessage('Sức mạnh phải từ 0 đến 1000%. Số lượt dùng phải từ 1 đến 999.');
      return;
    }
    if (save({ ...mods, skills: { ...mods.skills, [id]: { ...entry, name } } }, 'Đã lưu chiêu.')) setFilter(entry.element);
  }

  return <div className="editor-layout">
    <aside className="panel pet-catalog-list">
      <button className="btn btn-primary" type="button" disabled={Boolean(draft)}
        onClick={() => { setDraft({ kind: 'element', entry: { name: '' } }); setMessage(''); }}><Plus size={16} /> Thêm hệ</button>
      <div className="editor-results">
        {elements.map(({ id, name }) => <button className="pet-catalog-row" type="button" key={id} aria-pressed={id === filter}
          disabled={Boolean(draft)} onClick={() => { setFilter(id); setSearch(''); setMessage(''); }}>
          <span><strong>{name}</strong><small>#{id}{mods.elements?.[id]?.archived ? ' · Đã ẩn' : ''}</small></span>
        </button>)}
      </div>
    </aside>
    <section className="panel pet-catalog-details skill-library-details">
      <header className="studio-toolbar"><div><h2>{elementName(mods, filter)}</h2>
        <p className="muted">{species.length} loài đang dùng · {skills.filter(({ id }) => !db.hiddenSkills?.has(id)).length} chiêu</p></div>
        {!draft && <div className="sheet-actions">
          <button className="btn btn-primary" type="button" disabled={archived} onClick={newSkill}><Plus size={16} /> Thêm chiêu</button>
          <button className="btn btn-secondary" type="button" onClick={() => setDraft({ kind: 'element', id: filter,
            entry: { name: elementName(mods, filter), archived } })}>Sửa hệ</button>
          <button className="btn btn-secondary" type="button" onClick={() => {
            const active = db.db[1].some((row, id) => row[0] === filter && !db.hiddenSkills?.has(id));
            if (!archived && (species.length || active)) return setMessage('Hãy chuyển các loài sang hệ khác và ẩn các chiêu của hệ trước.');
            save({ ...mods, elements: { ...mods.elements, [filter]: { name: elementName(mods, filter), archived: !archived } } },
              archived ? 'Đã khôi phục hệ.' : 'Đã ẩn hệ.');
          }}>{archived ? <RotateCcw size={16} /> : <Archive size={16} />}{archived ? 'Khôi phục hệ' : 'Xóa khỏi danh mục'}</button>
        </div>}
      </header>
      {draft ? <form className="pet-frame-editor" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <h3>{draft.id === undefined ? 'Thêm ' : 'Sửa '}{draft.kind === 'element' ? 'hệ' : 'chiêu'}</h3>
        <div className="editor-fields skill-library-fields">
          <label>Tên<input required maxLength={100} value={draft.entry.name} onChange={(event) =>
            setDraft({ ...draft, entry: { ...draft.entry, name: event.target.value } } as Draft)} /></label>
          {draft.kind === 'skill' && <>
            <label>Hệ<input readOnly value={elementName(mods, draft.entry.element)} /></label>
            <label>Mẫu tác dụng và hiệu ứng<select disabled={draft.id !== undefined && draft.id < original.db[1].length}
              value={draft.entry.templateId} onChange={(event) => {
                const templateId = Number(event.target.value);
                const row = original.db[1][templateId];
                setDraft({ ...draft, entry: { ...draft.entry, templateId, power: row[3], uses: row[5], tier: row[4] } });
              }}>
              {original.db[1].map((row, id) => <option value={id} key={id}>{original.chs[row[1]]} · #{id}</option>)}
            </select></label>
            <label>Sức mạnh (% lực đánh)<input type="number" min={0} max={1000} required
              value={Number.isNaN(draft.entry.power) ? '' : draft.entry.power}
              onChange={(event) => setDraft({ ...draft, entry: { ...draft.entry, power: event.target.valueAsNumber } })} /></label>
            <label>Lượt dùng tối đa<input type="number" min={1} max={999} required
              value={Number.isNaN(draft.entry.uses) ? '' : draft.entry.uses}
              onChange={(event) => setDraft({ ...draft, entry: { ...draft.entry, uses: event.target.valueAsNumber } })} /></label>
            <label>Bậc mở chiêu<select value={draft.entry.tier}
              onChange={(event) => setDraft({ ...draft, entry: { ...draft.entry, tier: Number(event.target.value) } })}>
              {[0, 1, 2, 3].map((tier) => <option key={tier} value={tier}>Bậc {tier}</option>)}
            </select></label>
          </>}
        </div>
        <div className="sheet-actions"><button className="btn btn-primary" type="submit"><Save size={16} /> Lưu</button>
          <button className="btn btn-secondary" type="button" onClick={() => { setDraft(undefined); setMessage(''); }}>Hủy</button></div>
      </form> : <>
        <label className="search-field"><input type="search" placeholder="Tìm chiêu trong hệ" aria-label="Tìm chiêu trong hệ" value={search}
          onChange={(event) => setSearch(event.target.value)} /></label>
        {!matching.length && <p className="muted">Chưa có chiêu phù hợp.</p>}
        <div className="skill-catalog-grid">{matching.map(({ row, id, name }) => <article className="pet-frame-editor" key={id}>
          <SkillEffectPreview name={name} templateId={row[10] ?? id} support={row[3] === 0 && row[9] === 1}
            effect={mods.skillArtwork?.[id]?.effect ?? mods.skillArtwork?.[row[10]]?.effect} images={mods.customAssets}
            playback={playback?.id === id ? playback : undefined} onPlay={() => setPlayback({ id })} />
          <div className="skill-catalog-card-title">
            <SkillThumbnail id={row[10] ?? id} imageUrl={imageSource(mods.customAssets, mods.skillArtwork?.[id]?.iconAssetId)} />
            <div>
              <strong>{name}</strong>
              <small className="muted">#{id} · Bậc {row[4]} · {row[5]} lượt{db.hiddenSkills?.has(id) ? ' · Đã ẩn' : ''}</small>
            </div>
          </div>
          <div className="sheet-actions">
            <button className="btn btn-secondary" type="button" onClick={() => onOpen(id)}>Hồ sơ chiêu</button>
            <button className="btn btn-secondary" type="button" onClick={() => editSkill(id, row)}>Sửa</button>
            <button className="btn btn-secondary" type="button" disabled={archived} onClick={() => archiveSkill(id, row)}>
              {db.hiddenSkills?.has(id) ? 'Khôi phục' : 'Xóa khỏi danh mục'}
            </button>
          </div>
        </article>)}</div>
      </>}
      {message && <p role="status">{message}</p>}
    </section>
  </div>;
}
