import { useEffect, useRef, useState } from 'react';
import { Pencil, Play, Search } from 'lucide-react';
import type { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { getPetCombatant } from '../services/battleRules';
import { elementName, listElements } from '../services/studioSkills';
import { speciesSkills } from '../services/petSkillbook';
import { describeSkill } from '../services/skillDescription';
import { imageSource } from '../services/studioArtwork';
import { useSkillArtworkDraft } from './useSkillArtworkDraft';
import { SkillArtworkControls } from './SkillArtworkControls';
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
  const [message, setMessage] = useState('');
  const [casterId, setCasterId] = useState<number>();
  const [learnLevel, setLearnLevel] = useState<string>();
  const [replay, setReplay] = useState(0);
  const [practice, setPractice] = useState<Practice>();
  const runNumber = useRef(0);
  const arena = useRef<HTMLElement>(null);
  useEffect(() => { if (practice) arena.current?.scrollIntoView({ block: 'nearest' }); }, [practice?.id]);

  const row = gameDb.db[1][selectedId] ?? gameDb.db[1][0];
  const name = gameDb.chs[row[1]] ?? 'Kỹ năng';
  const element = row[0];
  const support = row[3] === 0 && row[9] === 1;
  const replayEffect = () => setReplay((value) => value + 1);
  const editor = useSkillArtworkDraft(mods, selectedId, support, replayEffect);
  const { draft, art, images, busy } = editor;
  const candidates = mods.pets.filter((pet) => pet.element === element && !pet.archived);
  const caster = candidates.find((pet) => pet.id === casterId) ?? candidates[0];
  const target = mods.pets.find((pet) => pet.id !== caster?.id && !pet.archived);
  const required = caster && speciesSkills(gameDb, caster).find((skill) => skill.id === selectedId)?.requiredLevel;
  const level = 25;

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
    const next = editor.previewMods();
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
          aria-pressed={selectedId === id} onClick={() => { onSelect(id); editor.cancel(); setLearnLevel(undefined); setMessage(''); setPractice(undefined); }}>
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
          editor.start(); setMessage('');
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
      {draft && <SkillArtworkControls editor={editor} onReplay={replayEffect}
        onSave={() => editor.commit(onSave)} onCancel={() => { editor.cancel(); setPractice(undefined); }} />}
      {editor.message && <p role="status">{editor.message}</p>}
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
