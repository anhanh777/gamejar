import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pencil, Play, Save, Search } from 'lucide-react';
import type { GameDatabase, PlayerSaveState, SkillArtwork, SkillEffectPlacement, StudioModState } from '../types/game';
import { MAX_FRAME_MS, MIN_FRAME_MS } from '../services/battleAnimation';
import { getPetCombatant } from '../services/battleRules';
import { elementName, listElements } from '../services/studioSkills';
import { speciesSkills } from '../services/petSkillbook';
import { SKILL_EFFECT_PLACEMENTS, skillArtworkIds } from '../services/skillArtwork';
import { describeSkill } from '../services/skillDescription';
import { artworkKey, draftArtwork, imageSource, readArtwork } from '../services/studioArtwork';
import type { StudioImages } from '../services/studioArtwork';
import { extractVideoFrames } from '../services/videoFrames';
import type { VideoFrameOptions } from '../services/videoFrames';
import { BattleVideoImport } from './BattleVideoImport';
import { SkillThumbnail } from './BattleMoveBar';
import { GamePlayer } from './GamePlayer';
import { PetProfileMedia } from './PetProfileMedia';
import { SkillCatalogEditor } from './SkillCatalogEditor';

interface Props {
  gameDb: GameDatabase;
  originalDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  selectedId: number;
  onSelect: (id: number) => void;
  onSave: (mods: StudioModState) => void;
}

type Draft = { art: SkillArtwork; images: StudioImages };
type Practice = { id: number; save: PlayerSaveState; mods: StudioModState; encounter: { petId: number; level: number } };

export function SkillLibrary(props: Props) {
  const [catalog, setCatalog] = useState(false);
  return <div className="pet-profile-stack">
    <div className="sheet-actions" role="group" aria-label="Chế độ quản lý kỹ năng">
      <button className="btn btn-secondary" type="button" aria-pressed={!catalog} onClick={() => setCatalog(false)}>Hồ sơ chiêu</button>
      <button className="btn btn-secondary" type="button" aria-pressed={catalog} onClick={() => setCatalog(true)}>Quản lý hệ và chiêu</button>
    </div>
    {catalog ? <SkillCatalogEditor original={props.originalDb} db={props.gameDb} mods={props.mods} onSave={props.onSave}
      onOpen={(id) => { props.onSelect(id); setCatalog(false); }} />
      : <SkillDetails {...props} selectedId={props.gameDb.db[1][props.selectedId] ? props.selectedId : 0} />}
  </div>;
}

function SkillDetails({ gameDb, mods, playerSave, selectedId, onSelect, onSave }: Props) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [casterId, setCasterId] = useState<number>();
  const [learnLevel, setLearnLevel] = useState<string>();
  const [replay, setReplay] = useState(0);
  const [practice, setPractice] = useState<Practice>();
  const runNumber = useRef(0);
  const request = useRef<AbortController>();
  const arena = useRef<HTMLElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (practice) arena.current?.scrollIntoView({ block: 'nearest' }); }, [practice?.id]);

  const row = gameDb.db[1][selectedId] ?? gameDb.db[1][0];
  const name = gameDb.chs[row[1]] ?? 'Kỹ năng';
  const element = row[0];
  const support = row[3] === 0 && row[9] === 1;
  const saved = mods.skillArtwork?.[selectedId];
  const art = draft?.art ?? saved;
  const images = useMemo(() => draft ? { ...mods.customAssets, ...draft.images } : mods.customAssets, [mods.customAssets, draft?.images]);
  const candidates = mods.pets.filter((pet) => pet.element === element && !pet.archived);
  const caster = candidates.find((pet) => pet.id === casterId) ?? candidates[0];
  const target = mods.pets.find((pet) => pet.id !== caster?.id && !pet.archived);
  const required = caster && speciesSkills(gameDb, caster).find((skill) => skill.id === selectedId)?.requiredLevel;
  const level = 25;

  function changeArt(change: Partial<SkillArtwork>) {
    setDraft((current) => current && { ...current, art: { ...current.art, ...change } });
  }

  async function prepare(make: (signal: AbortSignal) => Promise<(draft: Draft) => Draft>) {
    if (busy || !draft) return false;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const update = await make(controller.signal);
      if (controller.signal.aborted) return false;
      setDraft((current) => current && update(current));
      setReplay((value) => value + 1);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Không đọc được tài nguyên.');
      return false;
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function uploadIcon(file: File) {
    return prepare(async () => {
      const data = await readArtwork(file);
      return (current) => {
        const id = artworkKey(file.name, { ...mods.customAssets, ...current.images });
        return { art: { ...current.art, iconAssetId: id }, images: { ...current.images, [id]: data } };
      };
    });
  }

  function uploadVideo(file: File, options: VideoFrameOptions) {
    return prepare(async (signal) => {
      const { uploads, frameMs } = await extractVideoFrames(file, options, signal);
      return (current) => {
        const pool: StudioImages = Object.assign(Object.create(null), mods.customAssets, current.images);
        const images: StudioImages = Object.assign(Object.create(null), current.images);
        const frames = uploads.map(({ name, data }) => {
          const id = artworkKey(name, pool);
          pool[id] = data;
          images[id] = data;
          return id;
        });
        return { images, art: { ...current.art, effect: { frames, frameMs,
          placement: current.art.effect?.placement ?? (support ? 'caster' : 'target') } } };
      };
    });
  }

  function previewMods() {
    if (!draft) return mods;
    const skillArtwork = { ...mods.skillArtwork };
    if (draft.art.iconAssetId || draft.art.effect) skillArtwork[selectedId] = draft.art;
    else delete skillArtwork[selectedId];
    return { ...mods, skillArtwork,
      customAssets: { ...mods.customAssets, ...draftArtwork(draft.images, skillArtworkIds(draft.art)) } };
  }

  function save(next: StudioModState, success: string) {
    try {
      onSave(next);
      setMessage(success);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được thay đổi.');
      return false;
    }
  }

  function testSkill() {
    if (!caster || !target || busy) return;
    const next = previewMods();
    const skillEffects = { ...caster.skillEffects };
    delete skillEffects[selectedId];
    const trialMods = { ...next, pets: next.pets.map((pet) => pet.id === caster.id ? { ...pet, skillEffects } : pet) };
    const clone = structuredClone(playerSave);
    const id = ++runNumber.current;
    setPractice({ id, mods: trialMods, encounter: { petId: target.id, level },
      save: { ...clone, party: [{ instanceId: 'skill-test-' + id, petId: caster.id, level,
        hp: Math.max(100, caster.hp), maxHp: Math.max(100, caster.hp), exp: 0, learnedSkillIds: [selectedId] }] } });
  }

  function assign(mode: 'level' | 'starter' | 'disabled' | 'default') {
    const cap = Number(learnLevel ?? required ?? 1);
    if (!caster || gameDb.hiddenSkills?.has(selectedId)) return;
    if (mode === 'level' && (!Number.isInteger(cap) || cap < 1 || cap > 50)) {
      setMessage('Cấp học cần là số nguyên từ 1 đến 50.');
      return;
    }
    const skillLevels = { ...caster.skillLevels };
    if (mode === 'default') delete skillLevels[selectedId];
    if (mode === 'level' || mode === 'disabled') skillLevels[selectedId] = mode === 'disabled' ? 0 : cap;
    const updated = { ...caster, skillLevels, starterSkillId: mode === 'starter' ? selectedId : caster.starterSkillId };
    save({ ...mods, pets: mods.pets.map((pet) => pet.id === caster.id ? updated : pet) },
      'Đã cập nhật chiêu cho ' + caster.name + '.');
  }

  const query = search.trim().toLocaleLowerCase('vi');
  const filtered = gameDb.db[1].flatMap((entry, id) => {
    const label = gameDb.chs[entry[1]] ?? 'Kỹ năng';
    return (id === selectedId || !gameDb.hiddenSkills?.has(id)) &&
      (filter === '' || String(entry[0]) === filter) && (label + ' #' + id).toLocaleLowerCase('vi').includes(query)
      ? [{ id, label, entry }] : [];
  });
  const description = caster && target && describeSkill(gameDb, { id: selectedId, row },
    getPetCombatant(gameDb, mods, { petId: caster.id, level, hp: caster.hp, maxHp: caster.hp, exp: 0 }),
    getPetCombatant(gameDb, mods, { petId: target.id, level, hp: target.hp, maxHp: target.hp, exp: 0 }));

  return <div className="editor-layout">
    <aside className="panel pet-catalog-list">
      <label className="search-field"><Search size={16} /><input type="search" placeholder="Tìm tên hoặc mã chiêu" aria-label="Tìm kỹ năng"
        value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <select aria-label="Lọc kỹ năng theo hệ" value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="">Tất cả hệ</option>{listElements(mods, true).map(({ name, id }) => <option key={id} value={id}>{name}</option>)}
      </select>
      <div className="editor-results">
        {!filtered.length && <p className="muted">Không tìm thấy kỹ năng.</p>}
        {filtered.map(({ id, label, entry }) => <button type="button" key={id} className="pet-catalog-row" disabled={Boolean(draft)}
          aria-pressed={selectedId === id} onClick={() => { onSelect(id); setLearnLevel(undefined); setMessage(''); setPractice(undefined); }}>
          <SkillThumbnail id={entry[10] ?? id} imageUrl={imageSource(mods.customAssets, mods.skillArtwork?.[id]?.iconAssetId)} />
          <span><strong>{label}</strong><small>#{id} · {elementName(mods, entry[0])}{gameDb.hiddenSkills?.has(id) ? ' · Đã ẩn' : ''}</small></span>
        </button>)}
      </div>
    </aside>
    <section className="panel pet-catalog-details skill-library-details">
      <header className="studio-toolbar">
        <div className="pet-catalog-title">
          <SkillThumbnail id={row[10] ?? selectedId} imageUrl={imageSource(images, art?.iconAssetId)} />
          <div><h2>{name}</h2><p className="muted">#{selectedId} · {elementName(mods, element)} · {row[5]} lượt dùng khi đầy</p></div>
        </div>
        {!draft && <button type="button" className="btn btn-primary" onClick={() => {
          setDraft({ art: saved ?? {}, images: {} }); setMessage('');
        }}><Pencil size={16} /> Sửa hình ảnh</button>}
      </header>
      {caster && target && <div className="pet-profile-media-grid">
        <PetProfileMedia spriteId={caster.spriteId} targetSpriteId={target.spriteId}
          battleHeight={caster.battleHeight} targetBattleHeight={target.battleHeight}
          imageUrl={imageSource(images, caster.battleAssetId)} targetImageUrl={imageSource(images, target.battleAssetId)}
          animations={caster.battleAnimations} targetAnimations={target.battleAnimations}
          images={images} effectId={row[10] ?? selectedId} videoEffect={art?.effect ??
            mods.skillArtwork?.[row[10]]?.effect} support={support} motion="attack" replay={replay} />
        <div className="pet-profile-stack">
          {description && <p className="muted">{description}</p>}
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setReplay(replay + 1)}>Xem lại hiệu ứng</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={testSkill}><Play size={16} /> Chơi thử chiêu</button>
          </div>
        </div>
      </div>}
      <div className="editor-fields skill-library-fields">
        <label>Loài dùng chiêu<select value={caster?.id ?? ''} disabled={!candidates.length}
          onChange={(event) => { setCasterId(Number(event.target.value)); setLearnLevel(undefined); }}>
          {!candidates.length && <option value="">Chưa có loài cùng hệ</option>}
          {candidates.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
        </select></label>
        {!draft && caster && <label>Cấp học<input type="number" min={1} max={50} step={1} value={learnLevel ?? required ?? ''}
          onChange={(event) => setLearnLevel(event.target.value)} /></label>}
      </div>
      {!draft && caster && !gameDb.hiddenSkills?.has(selectedId) && <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" onClick={() => assign('level')}>Lưu cấp học</button>
        <button type="button" className="btn btn-secondary" onClick={() => assign('starter')}>Đặt làm chiêu khởi đầu</button>
        <button type="button" className="btn btn-secondary" onClick={() => assign('disabled')}>Tắt học mới</button>
        <button type="button" className="btn btn-secondary" onClick={() => assign('default')}>Theo nhóm học</button>
      </div>}
      {draft && <div className="pet-frame-editor">
        <h3>Biểu tượng</h3>
        <div className="sheet-actions">
          <label className="btn btn-secondary file-button"><Image size={16} /> Tải biểu tượng
            <input type="file" accept="image/png,image/webp" aria-label="Tải biểu tượng kỹ năng" disabled={busy}
              onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadIcon(file); }} />
          </label>
          <select aria-label="Chọn biểu tượng trong kho" value={draft.art.iconAssetId ?? ''} disabled={busy}
            onChange={(event) => changeArt({ iconAssetId: event.target.value || undefined })}>
            <option value="">Biểu tượng gốc</option>
            {Object.keys(images).filter((id) => imageSource(images, id)).map((id) => <option key={id} value={id}>{id}</option>)}
          </select>
        </div>
        <h3>Hiệu ứng kỹ năng</h3>
        <div className="sheet-actions">
          <BattleVideoImport label="Hiệu ứng" pending={busy} hasFrames={Boolean(art?.effect)} onExtract={uploadVideo} />
          {art?.effect && <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => { changeArt({ effect: undefined }); setReplay(replay + 1); }}>Dùng hiệu ứng gốc</button>}
        </div>
        {draft.art.effect && <div className="editor-fields skill-library-fields">
          <label>Vị trí hiệu ứng<select value={draft.art.effect.placement} disabled={busy} onChange={(event) => {
            const effect = draft.art.effect;
            if (effect) changeArt({ effect: { ...effect, placement: event.target.value as SkillEffectPlacement } });
          }}>{SKILL_EFFECT_PLACEMENTS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
          <label>Thời gian mỗi khung · {draft.art.effect.frameMs} ms ({draft.art.effect.frames.length} khung)
            <input type="range" min={MIN_FRAME_MS} max={MAX_FRAME_MS} step={10} disabled={busy}
              value={draft.art.effect.frameMs} onChange={(event) => {
                if (draft.art.effect) changeArt({ effect: { ...draft.art.effect, frameMs: Number(event.target.value) } });
              }} /></label>
        </div>}
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary" disabled={busy}
            onClick={() => { if (save(previewMods(), 'Đã lưu hình ảnh kỹ năng.')) setDraft(undefined); }}><Save size={16} /> Lưu hình ảnh</button>
          <button type="button" className="btn btn-secondary" onClick={() => {
            request.current?.abort(); setBusy(false); setDraft(undefined); setPractice(undefined); setMessage('');
          }}>Hủy bản nháp</button>
        </div>
        {busy && <p role="status">Đang xử lý hình ảnh…</p>}
      </div>}
      {message && <p role="status">{message}</p>}
    </section>
    {practice && <section className="panel studio-pet-playtest" ref={arena} aria-label="Trận thử kỹ năng">
      <header className="studio-toolbar"><div><h2>Trận thử kỹ năng</h2><p className="muted">Thử chiêu bằng hình ảnh của Kho Kỹ năng.</p></div>
        <button type="button" className="btn btn-secondary" onClick={() => setPractice(undefined)}>Đóng trận thử</button></header>
      <GamePlayer key={practice.id} gameDb={gameDb} mods={practice.mods} testing embeddedTest
        studioEncounter={practice.encounter} playerSave={practice.save}
        onUpdateSave={(save) => setPractice((current) => current?.id === practice.id ? { ...current, save } : current)} />
    </section>}
  </div>;
}
