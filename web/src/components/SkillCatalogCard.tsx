import { useRef, useState } from 'react';
import { Film, Gamepad2, Image } from 'lucide-react';
import type { CustomPet, StudioModState } from '../types/game';
import { imageSource } from '../services/studioArtwork';
import { SkillThumbnail } from './BattleMoveBar';
import { SkillArtworkControls } from './SkillArtworkControls';
import { SkillEffectPreview } from './SkillEffectPreview';
import { PRACTICE_LEVEL } from './SkillPractice';
import { SkillPracticePicker, type SkillPracticeSettings } from './SkillPracticePicker';
import { useSkillArtworkDraft } from './useSkillArtworkDraft';

export function SkillCatalogCard({ id, name, row, hidden, archived, artworkLocked, playback,
  mods, pets, onSave, onPlay, onOpen, onEdit, onArchive, onArtworkEdit, onPractice }: {
  id: number; name: string; row: number[]; hidden: boolean; archived: boolean;
  artworkLocked: boolean; playback?: object; mods: StudioModState; pets: CustomPet[];
  onSave: (next: StudioModState) => Promise<boolean>;
  onPlay: () => void; onOpen: () => void; onEdit: () => void; onArchive: () => void;
  onArtworkEdit: (open: boolean) => void;
  onPractice: (settings: SkillPracticeSettings, readMods: () => StudioModState) => boolean;
}) {
  const [initialVideo, setInitialVideo] = useState<File>();
  const [choosingPet, setChoosingPet] = useState(false);
  const [selection, setSelection] = useState<SkillPracticeSettings>();
  const preview = useRef<HTMLDivElement>(null);
  const support = row[3] === 0 && row[9] === 1;
  const editor = useSkillArtworkDraft(mods, id, support, onPlay);
  const { draft, art, images } = editor;

  function start(file?: File) {
    setInitialVideo(file);
    setChoosingPet(false);
    editor.start();
    onArtworkEdit(true);
  }

  function close() {
    setInitialVideo(undefined);
    setChoosingPet(false);
    onArtworkEdit(false);
  }

  function practiceControls(disabled: boolean) {
    if (!choosingPet) return <button className="btn btn-secondary" type="button" disabled={disabled || !pets.length}
      onClick={() => setChoosingPet(true)}><Gamepad2 size={16} /> Chơi thử</button>;

    const caster = pets.find((pet) => pet.id === selection?.casterId) ?? pets.find((pet) => pet.element === row[0]) ?? pets[0];
    const opponent = pets.find((pet) => pet.id === selection?.opponentId) ?? pets.find((pet) => pet.id !== caster?.id) ?? caster;
    if (!caster || !opponent) return null;
    const settings = { casterId: caster.id, opponentId: opponent.id,
      casterLevel: selection?.casterLevel ?? PRACTICE_LEVEL, opponentLevel: selection?.opponentLevel ?? PRACTICE_LEVEL };
    return <div className="pet-profile-stack">
      <SkillPracticePicker pets={pets} settings={settings} disabled={disabled} onChange={setSelection} />
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => {
          if (onPractice(settings, editor.previewMods)) setChoosingPet(false);
        }}>Vào trận</button>
        <button type="button" className="btn btn-secondary" onClick={() => setChoosingPet(false)}>Đóng</button>
      </div>
    </div>;
  }

  return <article className="pet-frame-editor">
    <div ref={preview}>
      <SkillEffectPreview name={name} templateId={row[10] ?? id} support={support}
        effect={art?.effect ?? mods.skillArtwork?.[row[10]]?.effect} images={images}
        playback={playback} onPlay={onPlay} />
    </div>
    <div className="skill-catalog-card-title">
      <SkillThumbnail id={row[10] ?? id} imageUrl={imageSource(images, art?.iconAssetId)} />
      <div>
        <strong>{name}</strong>
        <small className="muted">#{id} · Bậc {row[4]} · {row[5]} lượt{hidden ? ' · Đã ẩn' : ''}</small>
      </div>
    </div>
    {draft ? <SkillArtworkControls editor={editor} initialVideo={initialVideo} focusIcon={!initialVideo}
      onSave={async () => { if (await editor.commit(onSave)) close(); }}
      onCancel={() => { editor.cancel(); close(); }} onReplay={onPlay}
      onTest={() => { preview.current?.scrollIntoView({ block: 'nearest' }); onPlay(); }}
      renderPractice={practiceControls} /> : <>
      <div className="sheet-actions">
        <button className="btn btn-secondary" type="button" disabled={artworkLocked} onClick={() => start()}>
          <Image size={16} /> Đổi biểu tượng
        </button>
        <label className="btn btn-secondary file-button" aria-disabled={artworkLocked}><Film size={16} /> Tải video hiệu ứng
          <input type="file" accept="video/mp4,video/webm,.mp4,.webm" aria-label={'Tải video hiệu ứng · ' + name}
            disabled={artworkLocked} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) start(file);
            }} />
        </label>
      </div>
      <div className="sheet-actions">
        {!choosingPet && practiceControls(artworkLocked)}
        <button className="btn btn-secondary" type="button" disabled={artworkLocked} onClick={onOpen}>Hồ sơ chiêu</button>
        <button className="btn btn-secondary" type="button" disabled={artworkLocked} onClick={onEdit}>Sửa</button>
        <button className="btn btn-secondary" type="button" disabled={archived || artworkLocked} onClick={onArchive}>
          {hidden ? 'Khôi phục' : 'Xóa khỏi danh mục'}
        </button>
      </div>
      {choosingPet && practiceControls(artworkLocked)}
    </>}
    {editor.message && <p role="status">{editor.message}</p>}
  </article>;
}
