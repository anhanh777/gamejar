import { useRef, useState } from 'react';
import { Film, Image } from 'lucide-react';
import type { StudioModState } from '../types/game';
import { imageSource } from '../services/studioArtwork';
import { SkillThumbnail } from './BattleMoveBar';
import { SkillArtworkControls } from './SkillArtworkControls';
import { SkillEffectPreview } from './SkillEffectPreview';
import { useSkillArtworkDraft } from './useSkillArtworkDraft';

export function SkillCatalogCard({ id, name, row, hidden, archived, artworkLocked, playback,
  mods, onSave, onPlay, onOpen, onEdit, onArchive, onArtworkEdit }: {
  id: number; name: string; row: number[]; hidden: boolean; archived: boolean;
  artworkLocked: boolean; playback?: object; mods: StudioModState;
  onSave: (next: StudioModState) => void;
  onPlay: () => void; onOpen: () => void; onEdit: () => void; onArchive: () => void;
  onArtworkEdit: (open: boolean) => void;
}) {
  const [initialVideo, setInitialVideo] = useState<File>();
  const preview = useRef<HTMLDivElement>(null);
  const support = row[3] === 0 && row[9] === 1;
  const editor = useSkillArtworkDraft(mods, id, support, onPlay);
  const { draft, art, images } = editor;

  function start(file?: File) {
    setInitialVideo(file);
    editor.start();
    onArtworkEdit(true);
  }

  function close() {
    setInitialVideo(undefined);
    onArtworkEdit(false);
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
      onSave={() => { if (editor.commit(onSave)) close(); }}
      onCancel={() => { editor.cancel(); close(); }} onReplay={onPlay}
      onTest={() => { preview.current?.scrollIntoView({ block: 'nearest' }); onPlay(); }} /> : <>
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
        <button className="btn btn-secondary" type="button" disabled={artworkLocked} onClick={onOpen}>Hồ sơ chiêu</button>
        <button className="btn btn-secondary" type="button" disabled={artworkLocked} onClick={onEdit}>Sửa</button>
        <button className="btn btn-secondary" type="button" disabled={archived || artworkLocked} onClick={onArchive}>
          {hidden ? 'Khôi phục' : 'Xóa khỏi danh mục'}
        </button>
      </div>
    </>}
    {editor.message && <p role="status">{editor.message}</p>}
  </article>;
}
