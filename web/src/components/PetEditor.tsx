import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Copy, Eye, EyeOff, Gamepad2, Pencil, Plus, RotateCcw, Save, Search, Trash2, UserPlus, X } from 'lucide-react';
import type { BattlePose, CustomPet, GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { PARTY_LIMIT, receivePet, STORAGE_LIMIT } from '../services/gameplay';
import { nextSpeciesId, petFieldError, petReferences } from '../services/petCatalog';
import { elementName, listElements } from '../services/studioSkills';
import { encounterSkills, speciesStarterSkills } from '../services/petSkillbook';
import { hasSpriteArtwork } from '../services/spriteRenderer';
import { SpritePreview } from './SpritePreview';
import { GamePlayer } from './GamePlayer';
import { PetProfileMedia } from './PetProfileMedia';
import { PetSkillProfile } from './PetSkillProfile';
import { PetEvolutionProfile } from './PetEvolutionProfile';
import { getPetCombatant } from '../services/battleRules';
import { evolvePet, speciesEvolutions, speciesProfileError } from '../services/petProfile';
import { ArtworkPicker } from './ArtworkPicker';
import type { ArtworkChoice } from './ArtworkPicker';
import { artworkKey, decodeArtwork, draftArtwork, imageReferences, imageSource, omitArtwork, petPortraitSource, readArtwork, unlinkPetArtwork } from '../services/studioArtwork';
import type { PetArtworkSlot, StudioImages } from '../services/studioArtwork';
import { BattleAnimationEditor } from './BattleAnimationEditor';
import { BATTLE_POSES, battleFrameIds, DEFAULT_FRAME_MS, isBattleFacing } from '../services/battleAnimation';
import { extractVideoFrames } from '../services/videoFrames';
import type { VideoFrameOptions } from '../services/videoFrames';
import { BATTLE_HEIGHT } from '../services/battleSpriteSheet';
import { readPetDraft, writePetDraft } from '../services/studioStorage';
import type { NumericPetField, PetDraft } from '../services/studioPetDraft';

const profileTabs = [
  ['stats', 'Chỉ số'], ['art', 'Hình ảnh'], ['skills', 'Kỹ năng & hiệu ứng'],
  ['evolution', 'Tiến hóa'], ['links', 'Xuất hiện & liên kết'],
] as const;


interface PetEditorProps {
  mods: StudioModState;
  originals: CustomPet[];
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState) => Promise<boolean>;
  onSaveProfile: (next: StudioModState) => Promise<boolean>;
  onUpdateSave: (next: PlayerSaveState) => void;
  gameDb: GameDatabase;
  onOpenSkill: (id: number) => void;
}

const numericFields = [
  ['hp', 'HP cơ bản'], ['atk', 'Tấn công (ATK)'], ['def', 'Phòng thủ (DEF)'],
  ['spd', 'Tốc độ (SPD)'], ['spriteId', 'Mã sprite'],
] as const;

function makeDraft(base: CustomPet, creating = false): PetDraft {
  return { base, creating, images: {}, deletedImages: [], name: base.name, element: base.element, wild: base.wild !== false,
    numbers: { hp: String(base.hp), atk: String(base.atk), def: String(base.def),
      spd: String(base.spd), spriteId: String(base.spriteId) } };
}

export function PetEditor({ mods, originals, playerSave, onUpdateMods, onSaveProfile, onUpdateSave, gameDb, onOpenSkill }: PetEditorProps) {
  const [search, setSearch] = useState('');
  const [elementFilter, setElementFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | undefined>(mods.pets[0]?.id);
  const [draft, setDraftState] = useState<PetDraft>();
  const draftRef = useRef<PetDraft>();
  const draftWrite = useRef(0);
  const [draftReady, setDraftReady] = useState(false);
  const [draftSync, setDraftSync] = useState<'pending' | 'saved' | 'failed'>();
  const [draftReadFailed, setDraftReadFailed] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingArtwork, setPendingArtwork] = useState(0);
  const [tab, setTab] = useState<typeof profileTabs[number][0]>('stats');
  const [level, setLevel] = useState(5);
  const [opponentId, setOpponentId] = useState<number>();
  const [motion, setMotion] = useState<BattlePose>('idle');
  const [staticPreviewId, setStaticPreviewId] = useState<number>();
  const [jarPreview, setJarPreview] = useState(false);
  const [replay, setReplay] = useState(0);
  const [loadingFrames, setLoadingFrames] = useState<BattlePose>();
  const pendingFrames = useRef<AbortController>();
  const [practice, setPractice] = useState<{ id: number; mods: StudioModState; encounter: { petId: number; level: number }; save: PlayerSaveState }>();
  const runCount = useRef(0);
  const arenaRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (practice?.id) arenaRef.current?.scrollIntoView({ block: 'nearest' });
  }, [practice?.id]);
  const pendingSave = useRef<AbortController>();
  useEffect(() => () => { pendingSave.current?.abort(); pendingFrames.current?.abort(); }, []);

  useEffect(() => {
    let active = true;
    readPetDraft().then((stored) => {
      if (!active) return;
      if (stored) {
        const id = stored.creating ? nextSpeciesId(mods, playerSave, originals.length) : stored.base.id;
        const restored = id === stored.base.id ? stored : { ...stored, base: { ...stored.base, id } };
        draftRef.current = restored;
        setDraftState(restored);
        if (stored.lastPose) {
          setTab('art');
          setMotion(stored.lastPose);
        }
        setDraftSync('saved');
        setMessage('Đã khôi phục bản nháp sủng vật.');
      }
      setDraftReady(true);
    }).catch(() => {
      if (active) setDraftReadFailed(true);
    });
    return () => { active = false; };
  }, []);

  async function persistDraft(next: PetDraft) {
    const version = ++draftWrite.current;
    setDraftSync('pending');
    try {
      await writePetDraft(next);
      if (version === draftWrite.current) setDraftSync('saved');
    } catch {
      if (version === draftWrite.current) setDraftSync('failed');
    }
  }

  function setDraft(value: PetDraft | ((current?: PetDraft) => PetDraft | undefined)) {
    if (!draftReady) return;
    const next = typeof value === 'function' ? value(draftRef.current) : value;
    if (!next || next === draftRef.current) return;
    draftRef.current = next;
    setDraftState(next);
    return persistDraft(next);
  }

  function closeDraft() {
    draftRef.current = undefined;
    setDraftState(undefined);
    setDraftSync(undefined);
  }

  async function discardDraft() {
    pendingFrames.current?.abort();
    setLoadingFrames(undefined);
    setBusy(true);
    try {
      await writePetDraft();
      closeDraft();
      setMessage('');
      setPractice(undefined);
    } catch {
      setMessage('Chưa xóa được bản nháp trong trình duyệt. Hãy thử lại.');
    } finally {
      setBusy(false);
    }
  }

  const filtered = mods.pets.filter((pet) =>
    pet.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')) &&
    (elementFilter === 'all' || pet.element === Number(elementFilter)));
  const selected = draft?.base ?? filtered.find((pet) => pet.id === selectedId) ?? filtered[0];
  const original = selected && originals[selected.id];
  const usage = selected && !draft?.creating ? petReferences(selected.id, playerSave, mods) : undefined;
  const owned = Boolean(usage && (usage.party || usage.bank));
  const evolutionSources = mods.pets.filter((entry) => entry.id !== selected?.id &&
    speciesEvolutions(gameDb, entry).some((branch) => branch.targetId === selected?.id));
  const deletionLinks = [
    usage?.party && 'đội hình',
    usage?.bank && 'ngân hàng',
    usage?.trainers.length && 'NPC',
    usage?.storyEvents && 'sự kiện cốt truyện',
    usage?.encounterRooms.length && 'phòng hoang dã',
    evolutionSources.length && 'tiến hóa',
    mods.newGameChanges?.some((entry) => entry.category === 'pet' && entry.petId === selected?.id) && 'thiết lập game mới',
  ].filter(Boolean);
  const canDelete = Boolean(usage && !original && !deletionLinks.length);
  const opponent = mods.pets.find((entry) => entry.id === opponentId && entry.id !== selected?.id)
    ?? mods.pets.find((entry) => entry.id !== selected?.id && !entry.archived) ?? selected;
  const number = (key: NumericPetField) => draft?.numbers[key].trim() ? Number(draft.numbers[key]) : NaN;
  const profile = draft ? { ...draft.base, name: draft.name.trim(), element: draft.element, wild: draft.wild,
    hp: number('hp'), atk: number('atk'), def: number('def'), spd: number('spd'), spriteId: number('spriteId') } : selected;
  const staticPreview = profile !== undefined && staticPreviewId === profile.id;
  const availableImages = omitArtwork({ ...mods.customAssets, ...draft?.images }, draft?.deletedImages);
  const petSpriteNames = new Map(originals.map((entry) => [entry.spriteId, entry.name]));
  const profileMods = profile ? { ...mods, customAssets: omitArtwork({ ...mods.customAssets,
    ...draftArtwork(draft?.images ?? {}, [profile.portraitAssetId, profile.battleAssetId, ...battleFrameIds(profile.battleAnimations)]) }, draft?.deletedImages), pets: mods.pets.some((pet) => pet.id === profile.id)
    ? mods.pets.map((pet) => pet.id === profile.id ? profile : pet) : [profile, ...mods.pets] } : mods;
  const changeProfile = (change: Partial<CustomPet>) => setDraft((current) => current
    ? { ...current, base: { ...current.base, ...change } } : undefined);
  function chooseArtwork(role: 'portrait' | 'battle', choice: ArtworkChoice) {
    if (role === 'battle' && profile) setStaticPreviewId(profile.id);
    setDraft((current) => {
      if (!current) return current;
      const upload = choice && 'fileName' in choice ? choice : undefined;
      const assetId = upload ? artworkKey(upload.fileName, { ...mods.customAssets, ...current.images })
        : choice && 'assetId' in choice ? choice.assetId : undefined;
      const spriteId = choice && 'spriteId' in choice ? choice.spriteId : undefined;
      const images = upload && assetId ? { ...current.images, [assetId]: upload.data } : current.images;
      return role === 'portrait'
        ? { ...current, images, base: { ...current.base, portraitAssetId: assetId,
          portraitSpriteId: assetId ? current.base.portraitSpriteId : spriteId } }
        : { ...current, images, base: { ...current.base, battleAssetId: assetId },
          numbers: spriteId === undefined ? current.numbers : { ...current.numbers, spriteId: String(spriteId) } };
    });
  }
  const artworkPending = (pending: boolean) => setPendingArtwork((count) => count + (pending ? 1 : -1));

  function deleteArtwork(id: string, slot: PetArtworkSlot) {
    if (!draft || busy || loadingFrames || pendingArtwork || !Object.prototype.hasOwnProperty.call(availableImages, id)) return;
    const base = unlinkPetArtwork(draft.base, id, slot);
    const pets = profileMods.pets.map((pet) => pet.id === base.id ? base : pet);
    const references = imageReferences({ ...profileMods, pets }, id);
    if (references.length) {
      setMessage('Ảnh ' + id + ' còn được dùng ở ' + [...new Set(references)].join(', ') + '. Bỏ các liên kết còn lại trước khi xóa ảnh.');
      return;
    }
    setDraft({ ...draft, base, deletedImages: [...draft.deletedImages, id] });
    setMessage('Ảnh ' + id + ' sẽ bị xóa khỏi kho khi lưu hồ sơ.');
  }

  function changeSequence(pose: BattlePose, frames: string[], frameMs: number) {
    setDraft((current) => {
      if (!current) return current;
      const battleAnimations = { ...current.base.battleAnimations };
      if (frames.length) battleAnimations[pose] = { ...battleAnimations[pose], frames, frameMs };
      else delete battleAnimations[pose];
      return { ...current, lastPose: pose, base: { ...current.base, battleAnimations } };
    });
  }

  async function loadFrames(pose: BattlePose, prepare: (signal: AbortSignal) =>
    Promise<{ uploads: { name: string; data: string }[]; frameMs?: number }>) {
    if (!draft || loadingFrames || busy) return false;
    const request = new AbortController();
    pendingFrames.current = request;
    setLoadingFrames(pose);
    setMessage('');
    try {
      const { uploads, frameMs } = await prepare(request.signal);
      if (request.signal.aborted) return false;
      await setDraft((current) => {
        if (!current) return current;
        const images: StudioImages = Object.assign(Object.create(null), current.images);
        const names: StudioImages = Object.assign(Object.create(null), mods.customAssets, images);
        const battleAnimations = { ...current.base.battleAnimations };
        const previous = battleAnimations[pose];
        const frames = frameMs === undefined ? [...(previous?.frames ?? [])] : [];
        for (const upload of uploads) {
          const id = artworkKey(upload.name, names);
          images[id] = upload.data;
          names[id] = upload.data;
          frames.push(id);
        }
        battleAnimations[pose] = { ...previous, frames, frameMs: frameMs ?? previous?.frameMs ?? DEFAULT_FRAME_MS };
        return { ...current, images, lastPose: pose, base: { ...current.base, battleAnimations } };
      });
      if (request.signal.aborted) return false;
      setStaticPreviewId(undefined);
      setReplay((previous) => previous + 1);
      if (frameMs !== undefined) {
        const label = BATTLE_POSES.find(([key]) => key === pose)?.[1];
        setMessage('Đã tách ' + uploads.length + ' khung cho bộ ' + label + '.');
      }
      return true;
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : 'Không tải được bộ khung hình.');
      return false;
    } finally {
      if (!request.signal.aborted) setLoadingFrames(undefined);
    }
  }
  const selectProfile = (id: number, keepTab = true) => {
    setSelectedId(id);
    setSearch('');
    setElementFilter('all');
    setMessage('');
    setPractice(undefined);
    if (!keepTab) setTab('stats');
  };
  const destination = playerSave.party.length < PARTY_LIMIT ? 'đội hình'
    : (playerSave.storedPets?.length ?? 0) < STORAGE_LIMIT ? 'ngân hàng' : undefined;

  function createDraft(source?: CustomPet) {
    const id = nextSpeciesId(mods, playerSave, originals.length);
    if (!Number.isSafeInteger(id + 1)) return setMessage('Đã hết mã loài có thể cấp.');
    const defaults = { name: 'Sủng vật mới', element: 0, hp: 180, atk: 35, def: 25, spd: 28, spriteId: 86 };
    const fields = source ?? defaults;
    setSearch('');
    setElementFilter('all');
    setTab('stats');
    setPractice(undefined);
    setDraft(makeDraft({ ...fields, id, name: source ? fields.name + ' (bản sao)' : fields.name,
      isCustom: true, wild: false, archived: false, speciesKey: crypto.randomUUID() }, true));
    setMessage('');
  }

  async function commitMods(next: StudioModState, success: string) {
    const saved = await onUpdateMods(next);
    setMessage(saved ? success : 'Chưa lưu được thay đổi. Hãy thử lại.');
    return saved;
  }

  async function applyProfile(practiceMode: boolean, skillId?: number, targetId?: number) {
    if (!profile || busy || loadingFrames || pendingArtwork || (practiceMode && !opponent)) return;
    const currentSpecies = mods.pets.find((entry) => entry.id === profile.id);
    if (!practiceMode && draft && (draft.creating
      ? currentSpecies || mods.deletedPetIds?.includes(profile.id)
      : !currentSpecies || currentSpecies.speciesKey !== draft.base.speciesKey)) {
      return setMessage('Mã loài đã thay đổi. Hãy kiểm tra danh mục trước khi lưu bản nháp.');
    }
    const error = petFieldError(profile) ?? speciesProfileError(gameDb, profileMods, profile);
    if (error) return setMessage(error);
    if (draft?.deletedImages.some((id) => imageReferences(profileMods, id).length > 0)) {
      return setMessage('Có ảnh chờ xóa vẫn còn được sử dụng. Hãy bỏ liên kết ảnh trước khi lưu.');
    }
    if (owned && draft && profile.element !== draft.base.element) return setMessage('Loài đang được nuôi nên hệ được khóa.');
    const request = new AbortController();
    pendingSave.current = request;
    setBusy(true);
    try {
      const spriteIds = [...new Set([profile.spriteId, profile.portraitSpriteId ?? profile.spriteId])];
      const uploaded = [...new Set([profile.portraitAssetId, profile.battleAssetId, ...battleFrameIds(profile.battleAnimations)])]
        .filter((id): id is string => id !== undefined);
      const artwork = await Promise.all([...spriteIds.map(hasSpriteArtwork), ...uploaded.map(async (id) => {
        const url = imageSource(profileMods.customAssets, id);
        return Boolean(url && await decodeArtwork(url));
      })]);
      if (request.signal.aborted) return;
      if (artwork.includes(false)) return setMessage('Có ảnh hoặc sprite chưa dùng được. Hãy chọn lại trong mục Hình ảnh.');
      if (practiceMode && opponent) {
        const source = structuredClone({ ...playerSave, party: playerSave.party.slice(0, PARTY_LIMIT - 1) });
        const branch = targetId === undefined ? undefined : speciesEvolutions(gameDb, profile).find((entry) => entry.targetId === targetId);
        const testLevel = Math.max(level, branch?.level ?? 1);
        const learned = encounterSkills(gameDb, profile, testLevel);
        const learnedSkillIds = skillId === undefined ? learned
          : [skillId, ...learned.filter((id) => id !== skillId)].slice(0, Math.max(1, learned.length));
        const next = receivePet(source, { petId: profile.id, level: testLevel, hp: profile.hp, maxHp: profile.hp, exp: 0, learnedSkillIds });
        if (!next) return setMessage('Không thể tạo đội hình chơi thử.');
        const active = next.party[next.party.length - 1];
        const practiceSave = { ...next, party: [active, ...source.party] };
        if (branch?.itemId !== undefined) {
          practiceSave.inventory = [...practiceSave.inventory.filter((item) => item.itemId !== branch.itemId),
            { itemId: branch.itemId, qty: branch.quantity }];
        }
        const save = branch ? evolvePet(practiceSave, gameDb, profileMods, active.instanceId, branch.targetId) : practiceSave;
        if (!save) return setMessage('Không thể chạy thử điều kiện tiến hóa.');
        setPractice({ id: ++runCount.current, mods: profileMods, encounter: { petId: opponent.id, level: testLevel }, save });
        setMessage(branch ? 'Đã cấp điều kiện thử và mở trận với dạng đích.' : 'Đang chơi thử ảnh chụp của hồ sơ hiện tại.');
      } else if (draft) {
        const saved = await onSaveProfile({ ...profileMods, ...(draft.creating ? { nextPetId: profile.id + 1 } : {}) });
        if (!saved) return setMessage('Chưa lưu được thay đổi. Hãy thử lại.');
        setSelectedId(profile.id);
        setSearch('');
        setElementFilter('all');
        closeDraft();
        setMessage('Đã lưu hồ sơ sủng vật.');
      }
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void applyProfile(false);
  }

  function grant(pet: CustomPet) {
    const error = petFieldError(pet) ?? speciesProfileError(gameDb, mods, pet);
    if (error) return setMessage(error);
    if (pet.archived || !destination || !window.confirm('Thêm ' + pet.name + ' cấp 5 vào ' + destination + ' của save đang chơi?')) return;
    const next = receivePet(playerSave, { petId: pet.id, level: 5, hp: pet.hp, maxHp: pet.hp, exp: 0,
      learnedSkillIds: speciesStarterSkills(pet) });
    if (!next) return setMessage('Không thể nhận sủng vật.');
    try {
      onUpdateSave(next);
      setMessage('Đã thêm ' + pet.name + ' vào ' + destination + '.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu tiến trình.');
    }
  }

  function setArchived(pet: CustomPet) {
    if (pet.archived) {
      const error = speciesProfileError(gameDb, mods, { ...pet, archived: false });
      if (error) return setMessage(error);
    }
    const pets = mods.pets.map((entry) => entry.id === pet.id ? { ...entry, archived: !pet.archived } : entry);
    commitMods({ ...mods, pets }, pet.archived ? 'Đã hiện lại loài.' : 'Đã ẩn loài. Cá thể và NPC đang dùng vẫn giữ liên kết.');
  }

  async function deleteSpecies(pet: CustomPet) {
    if (!canDelete || !window.confirm('Xóa vĩnh viễn loài ' + pet.name + ' #' + pet.id + '?')) return;
    const next = { ...mods, pets: mods.pets.filter((entry) => entry.id !== pet.id),
      deletedPetIds: [...(mods.deletedPetIds ?? []), pet.id], nextPetId: nextSpeciesId(mods, playerSave, originals.length) };
    if (await commitMods(next, 'Đã xóa loài.')) setSelectedId(undefined);
  }

  function restoreSpecies(pet: CustomPet) {
    if (!original) return;
    if (owned && pet.element !== original.element) return setMessage('Khôi phục sẽ đổi hệ của cá thể đang nuôi.');
    const error = speciesProfileError(gameDb, mods, original);
    if (error) return setMessage(error);
    if (!window.confirm('Khôi phục ' + original.name + ' theo dữ liệu JAR?')) return;
    commitMods({ ...mods, pets: mods.pets.map((entry) => entry.id === pet.id ? original : entry) }, 'Đã khôi phục loài gốc.');
  }

  const previewId = profile?.portraitSpriteId ?? profile?.spriteId;
  const portraitUrl = profile && petPortraitSource(profileMods.customAssets, profile);
  const previewStats = profile && !petFieldError(profile) ? getPetCombatant(gameDb, profileMods,
    { petId: profile.id, level, hp: profile.hp, maxHp: profile.hp, exp: 0 }) : undefined;
  const savedStats = draft && !draft.creating ? getPetCombatant(gameDb, mods,
    { petId: draft.base.id, level, hp: draft.base.hp, maxHp: draft.base.hp, exp: 0 }) : undefined;
  const displayStat = (before: number | undefined, after: number) =>
    before === undefined || before === after ? String(after) : before + ' → ' + after;
  const testingControls = <div className="pet-profile-testing editor-fields">
    <label>Cấp xem trước<select value={level} onChange={(event) => setLevel(Number(event.target.value))}>
      {Array.from({ length: 50 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>Cấp {value}</option>)}
    </select></label>
    <label>Đối thủ thử nghiệm<select value={opponent?.id ?? ''} onChange={(event) => setOpponentId(Number(event.target.value))}>
      {mods.pets.filter((entry) => entry.id !== profile?.id && (!entry.archived || entry.id === opponent?.id))
        .map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
    </select></label>
  </div>;
  return <div className="editor-layout">
    <aside className="panel pet-catalog-list">
      <button className="btn btn-primary" disabled={!draftReady || Boolean(draft)} onClick={() => createDraft()}><Plus size={16} /> Tạo loài mới</button>
      <div className="pet-catalog-search">
        <Search size={15} aria-hidden="true" />
        <input type="search" aria-label="Tìm sủng vật" placeholder="Tìm sủng vật…" value={search}
          onChange={(event) => setSearch(event.target.value)} />
      </div>
      <select aria-label="Lọc sủng vật theo hệ" value={elementFilter} onChange={(event) => setElementFilter(event.target.value)}>
        <option value="all">Tất cả hệ</option>
        {listElements(mods, true).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
      <div className="editor-results">
        {!filtered.length && <p className="muted">Không tìm thấy sủng vật.</p>}
        {filtered.map((pet) => <button key={pet.id} className="pet-catalog-row" type="button"
          aria-pressed={selected?.id === pet.id} disabled={Boolean(draft)}
          onClick={() => { setSelectedId(pet.id); setMessage(''); setPractice(undefined); setTab('stats'); }}>
          <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId} imageUrl={petPortraitSource(mods.customAssets, pet)} size={40} fitArtwork />
          <span><strong>{pet.name}</strong><small>#{pet.id} · {elementName(mods, pet.element)} · HP {pet.hp}</small></span>
          {pet.archived && <span className="badge">Đã ẩn</span>}
        </button>)}
      </div>
    </aside>

    <section className="panel pet-catalog-details">
      {selected && profile && <>
        <header className="studio-toolbar">
          <div className="pet-catalog-title">
            {previewId !== undefined && Number.isSafeInteger(previewId) && previewId >= 0 &&
              <SpritePreview spriteId={previewId} imageUrl={portraitUrl} size={70} fitArtwork />}
            <div>
              <h2>{profile.name || 'Loài mới'}</h2>
              <p className="muted">#{selected.id} · {draft ? 'Bản nháp' : selected.archived ? 'Đã ẩn' : original ? 'Loài gốc' : 'Loài tùy chỉnh'}</p>
            </div>
          </div>
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" disabled={busy || !!loadingFrames || pendingArtwork > 0} onClick={() => void applyProfile(true)}>
              <Gamepad2 size={16} /> {draft ? 'Chơi thử bản nháp' : 'Chơi thử'}
            </button>
            {!draft && <button className="btn btn-primary" disabled={busy || !draftReady}
              onClick={() => { setDraft(makeDraft(selected)); setMessage(''); }}><Pencil size={16} /> Sửa hồ sơ</button>}
            {!draft && !original && <button type="button" className="btn btn-danger" disabled={!draftReady || !canDelete}
              aria-describedby={!canDelete ? 'pet-deletion-links' : undefined}
              onClick={() => deleteSpecies(selected)}><Trash2 size={16} /> Xóa loài</button>}
          </div>
        </header>
        {!draft && !original && !canDelete && <p id="pet-deletion-links" className="muted">
          Loài đang được dùng ở {deletionLinks.join(', ')}. Có thể ẩn loài trong mục Xuất hiện &amp; liên kết.
        </p>}
        <nav className="pet-profile-tabs" aria-label="Hồ sơ sủng vật">
          {profileTabs.map(([key, label]) => <button type="button" key={key} className="btn btn-secondary"
            aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </nav>
        {(tab !== 'skills' || !opponent) && testingControls}
        <form className="pet-catalog-form" onSubmit={saveDraft} noValidate>
          <fieldset disabled={busy} className="pet-profile-fields">
            {tab === 'stats' && <>
              {draft ? <div className="editor-fields">
                <label>Tên sủng vật<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
                <label>Hệ<select value={draft.element} disabled={owned} onChange={(event) => setDraft({ ...draft,
                  base: { ...draft.base, starterSkillId: undefined, skillLevels: undefined, skillEffects: undefined, skillGroup: undefined },
                  element: Number(event.target.value) })}>
                  {listElements(mods).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select></label>
                {numericFields.filter(([key]) => key !== 'spriteId').map(([field, label]) => <label key={field}>{label}
                  <input type="number" min={field === 'hp' ? 1 : 0} step={1} value={draft.numbers[field]}
                    onChange={(event) => setDraft({ ...draft, numbers: { ...draft.numbers, [field]: event.target.value } })} />
                </label>)}
              </div> : <dl className="editor-fields pet-catalog-stats">
                <div><dt>Hệ</dt><dd>{elementName(mods, profile.element)}</dd></div>
                {numericFields.filter(([key]) => key !== 'spriteId').map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{profile[field]}</dd></div>)}
              </dl>}
              {owned && draft && <p className="muted">Hệ được khóa. HP cơ bản mới áp dụng cho các cá thể nhận sau.</p>}
              {previewStats && <div className="pet-profile-statline" aria-label="Chỉ số vào trận">
                <strong>Vào trận ở cấp {level}</strong>
                <span>HP {displayStat(savedStats?.maxHp, previewStats.maxHp)}</span>
                <span>ATK {displayStat(savedStats?.attack, previewStats.attack)}</span>
                <span>DEF {displayStat(savedStats?.defense, previewStats.defense)}</span>
                <span>SPD {displayStat(savedStats?.agility, previewStats.agility)}</span>
              </div>}
            </>}
            {tab === 'art' && <div className="pet-profile-stack">
              <div className="pet-profile-media-grid">
                <div><h3>Chân dung đội hình</h3>{previewId !== undefined && Number.isSafeInteger(previewId) &&
                  <SpritePreview spriteId={previewId} imageUrl={portraitUrl} size={104} fitArtwork />}</div>
                <PetProfileMedia spriteId={profile.spriteId} imageUrl={imageSource(profileMods.customAssets, profile.battleAssetId)}
                  animations={profile.battleAnimations} images={profileMods.customAssets}
                  battleHeight={profile.battleHeight} battleFacing={profile.battleFacing} battleDetail={profile.battleDetail}
                  staticOnly={staticPreview} jarPreview={jarPreview}
                  targetSpriteId={jarPreview ? opponent?.spriteId : undefined}
                  targetImageUrl={jarPreview ? imageSource(profileMods.customAssets, opponent?.battleAssetId) : undefined}
                  targetAnimations={jarPreview ? opponent?.battleAnimations : undefined}
                  targetBattleHeight={opponent?.battleHeight} targetBattleFacing={opponent?.battleFacing}
                  targetBattleDetail={opponent?.battleDetail}
                  motion={staticPreview ? 'idle' : motion} replay={replay} />
              </div>
              <div className="sheet-actions" role="group" aria-label="Trạng thái chuyển động">
                {BATTLE_POSES.map(([key, label]) =>
                  <button type="button" key={key} className="btn btn-secondary" aria-pressed={!staticPreview && motion === key}
                    disabled={Boolean(loadingFrames)}
                    onClick={() => { setStaticPreviewId(undefined); setMotion(key); setReplay(replay + 1); }}>{label}</button>)}
                {battleFrameIds(profile.battleAnimations).length > 0 && <button type="button" className="btn btn-secondary"
                  aria-pressed={staticPreview} disabled={Boolean(loadingFrames)}
                  onClick={() => setStaticPreviewId(staticPreview ? undefined : profile.id)}>Xem ảnh tĩnh</button>}
                <button type="button" className="btn btn-secondary" aria-pressed={jarPreview}
                  onClick={() => setJarPreview(!jarPreview)}>Xem trước JAR</button>
              </div>
              {(profile.battleAssetId || battleFrameIds(profile.battleAnimations).length > 0) && <div className="pet-frame-editor">
                <h3>Kích cỡ và hướng chiến đấu</h3>
                <div className="editor-fields">
                  <label>Kích cỡ trong trận · {profile.battleHeight ?? BATTLE_HEIGHT.default} px
                    <input type="range" min={BATTLE_HEIGHT.min} max={BATTLE_HEIGHT.max} step={1}
                      aria-label="Kích cỡ trong trận" value={profile.battleHeight ?? BATTLE_HEIGHT.default} disabled={!draft}
                      onChange={(event) => changeProfile({ battleHeight: Number(event.target.value) })} />
                  </label>
                  <label>Hướng ảnh gốc
                    <select value={profile.battleFacing ?? 'left'} disabled={!draft || Boolean(loadingFrames)}
                      onChange={(event) => {
                        const facing = event.target.value;
                        if (isBattleFacing(facing)) changeProfile({ battleFacing: facing });
                      }}>
                      <option value="left">Nhìn sang trái ←</option>
                      <option value="right">Nhìn sang phải →</option>
                    </select>
                  </label>
                  <label>Cách thu nhỏ ảnh
                    <select value={profile.battleDetail ?? 'pixel'} disabled={!draft || Boolean(loadingFrames)}
                      onChange={(event) => changeProfile({ battleDetail: event.target.value === 'high' ? 'high' : undefined })}>
                      <option value="pixel">Pixel · Cạnh ô vuông</option>
                      <option value="high">Giữ chi tiết · Giảm răng cưa</option>
                    </select>
                  </label>
                </div>
                <small className="muted">Chọn theo hướng đầu sủng vật trong ảnh hoặc video gốc. Khi vào trận, hai bên sẽ quay mặt vào nhau.</small>
                {jarPreview && <small className="muted">Khung JAR 240 × 320 · Theo chiều cao tư thế Đứng</small>}
              </div>}
              {draft ? <>
                <ArtworkPicker label="Chân dung" spriteId={previewId ?? profile.spriteId} assetId={profile.portraitAssetId}
                  images={availableImages} names={petSpriteNames} resetLabel="Theo ảnh chiến đấu" onPendingChange={artworkPending} cleanBackground
                  onChange={(choice) => chooseArtwork('portrait', choice)} onDelete={(id) => deleteArtwork(id, 'portrait')} />
                <ArtworkPicker label="Hình chiến đấu" spriteId={profile.spriteId} assetId={profile.battleAssetId}
                  images={availableImages} names={petSpriteNames} resetLabel="Dùng sprite JAR" onPendingChange={artworkPending} cleanBackground
                  onChange={(choice) => chooseArtwork('battle', choice)} onDelete={(id) => deleteArtwork(id, 'battle')} />
                <BattleAnimationEditor key={motion} pose={motion} sequence={profile.battleAnimations?.[motion]}
                  images={availableImages} pending={Boolean(loadingFrames)} onChange={(frames, frameMs) => changeSequence(motion, frames, frameMs)}
                  onFramingChange={(framing) => {
                    const sequence = profile.battleAnimations?.[motion];
                    if (sequence) {
                      changeProfile({ battleAnimations: { ...profile.battleAnimations, [motion]: { ...sequence, framing } } });
                      setStaticPreviewId(undefined);
                    }
                  }}
                  onDeleteFrameImage={(id, index) => deleteArtwork(id, { pose: motion, index })}
                  onUpload={(files) => void loadFrames(motion, async () => ({
                    uploads: await Promise.all(files.map(async (file) => ({ name: file.name, data: await readArtwork(file) }))),
                  }))}
                  onVideoUpload={(file, options) => loadFrames(motion, (signal) =>
                    extractVideoFrames(file, { ...options, cropToSubject: true }, signal))} />
              </> : <p className="muted">Chân dung {profile.portraitAssetId ?? (profile.portraitSpriteId === undefined ? 'theo ảnh chiến đấu' : '#' + profile.portraitSpriteId)}
                {' · '} Hình chiến đấu {profile.battleAssetId ?? '#' + profile.spriteId}
                {' · '}{BATTLE_POSES.map(([key, label]) => label + ' ' + (profile.battleAnimations?.[key]?.frames.length ?? 0)).join(' · ')}</p>}
            </div>}
            {tab === 'skills' && opponent && <PetSkillProfile key={profile.id + ':' + profile.element}
              gameDb={gameDb} mods={profileMods} pet={profile} opponent={opponent} level={level} testingControls={testingControls}
              onChange={draft ? changeProfile : undefined} onOpenSkill={draft ? undefined : onOpenSkill}
              onEdit={draftReady ? () => { setDraft(makeDraft(selected)); setMessage(''); } : undefined}
              onTest={(skill) => void applyProfile(true, skill)} />}
            {tab === 'evolution' && <PetEvolutionProfile gameDb={gameDb} mods={profileMods} pet={profile}
              editing={Boolean(draft)} onChange={(evolutions) => changeProfile({ evolutions })} onSelect={selectProfile}
              onTest={(target) => void applyProfile(true, undefined, target)} />}
            {tab === 'links' && <div className="pet-profile-stack">
              {usage && <p>Đội hình {usage.party} · Ngân hàng {usage.bank} · NPC {usage.trainers.length} · Phòng hoang dã {usage.encounterRooms.length} · Nguồn tiến hóa {evolutionSources.length}
                {usage.trainers.length > 0 && ' · ' + usage.trainers.map((npc) => npc.name).join(', ')}</p>}
              {draft ? <label className="pet-catalog-check"><input type="checkbox" checked={draft.wild}
                onChange={(event) => setDraft({ ...draft, wild: event.target.checked })} /> Xuất hiện hoang dã trên map</label>
                : <>
                  <p className="muted">{!selected.archived && selected.wild !== false ? 'Có thể gặp hoang dã.' : 'Đã tắt gặp hoang dã.'}</p>
                  <div className="sheet-actions">
                    <button type="button" className="btn btn-secondary" disabled={selected.archived || !destination} onClick={() => grant(selected)}>
                      <UserPlus size={16} /> {destination ? 'Thêm vào ' + destination : 'Đội hình và ngân hàng đầy'}
                    </button>
                    <button type="button" className="btn btn-secondary" disabled={!draftReady} onClick={() => createDraft(selected)}><Copy size={16} /> Tạo bản sao</button>
                    <button type="button" className="btn btn-secondary" onClick={() => setArchived(selected)}>
                      {selected.archived ? <Eye size={16} /> : <EyeOff size={16} />} {selected.archived ? 'Hiện lại' : 'Ẩn loài'}
                    </button>
                    {original && <button type="button" className="btn btn-secondary"
                      onClick={() => restoreSpecies(selected)}><RotateCcw size={16} /> Khôi phục theo JAR</button>}
                  </div>
                </>}
            </div>}
          </fieldset>
          {draft && <div className="sheet-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || !!loadingFrames || pendingArtwork > 0}><Save size={16} /> {busy ? 'Đang kiểm tra…' : 'Lưu hồ sơ'}</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={discardDraft}>
              <X size={16} /> Hủy bản nháp
            </button>
            <span role="status" className="muted">{draftSync === 'pending' ? 'Đang tự lưu bản nháp…'
              : draftSync === 'saved' ? 'Đã tự lưu bản nháp' : 'Chưa tự lưu được bản nháp.'}</span>
            {draftSync === 'failed' && <button type="button" className="btn btn-secondary" disabled={busy}
              onClick={() => persistDraft(draft)}>Thử tự lưu lại</button>}
          </div>}
        </form>
      </>}
      {draftReadFailed && <p role="alert">Chưa mở được bản nháp trong trình duyệt. Hãy tải lại trang để thử lại.</p>}
      {message && <p role="status">{message}</p>}
    </section>
    {practice && <section ref={arenaRef} className="panel studio-pet-playtest">
      <header className="studio-toolbar"><div><h2>Trận đấu thử</h2><p className="muted">Dữ liệu riêng của phiên thử</p></div>
        <button type="button" className="btn btn-secondary" onClick={() => setPractice(undefined)}><X size={16} /> Đóng trận thử</button></header>
      <GamePlayer key={practice.id} gameDb={gameDb} mods={practice.mods} testing embeddedTest studioEncounter={practice.encounter}
        playerSave={practice.save} onUpdateSave={(save) => setPractice((current) => current ? { ...current, save } : undefined)} />
    </section>}
  </div>;
}
