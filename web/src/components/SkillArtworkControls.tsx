import { useState, type ReactNode } from 'react';
import { Image, Play, Save } from 'lucide-react';
import type { SkillEffectPlacement } from '../types/game';
import { MAX_FRAME_MS, MIN_FRAME_MS } from '../services/battleAnimation';
import { SKILL_EFFECT_PLACEMENTS } from '../services/skillArtwork';
import { imageSource } from '../services/studioArtwork';
import { BattleVideoImport } from './BattleVideoImport';
import type { useSkillArtworkDraft } from './useSkillArtworkDraft';

export function SkillArtworkControls({ editor, initialVideo, focusIcon, onSave, onCancel, onReplay, onTest, renderPractice }: {
  editor: ReturnType<typeof useSkillArtworkDraft>;
  initialVideo?: File;
  focusIcon?: boolean;
  onSave: () => void;
  onCancel: () => void;
  onReplay: () => void;
  onTest?: () => void;
  renderPractice?: (disabled: boolean) => ReactNode;
}) {
  const [videoPending, setVideoPending] = useState(Boolean(initialVideo));
  const { draft, images, busy, changeArt, uploadIcon, cleanIconBackground, uploadVideo } = editor;
  if (!draft) return null;
  const { effect, iconAssetId } = draft.art;

  return <div className="pet-frame-editor skill-artwork-controls">
    <h3>Biểu tượng</h3>
    <div className="sheet-actions">
      <label className="btn btn-secondary file-button"><Image size={16} /> Tải biểu tượng
        <input type="file" accept="image/png,image/webp" aria-label="Tải biểu tượng kỹ năng" disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void uploadIcon(file);
          }} />
      </label>
      {imageSource(images, iconAssetId) && <button type="button" className="btn btn-secondary" disabled={busy}
        onClick={() => void cleanIconBackground()}>Tách nền trắng</button>}
      <select aria-label="Chọn biểu tượng trong kho" autoFocus={focusIcon} value={iconAssetId ?? ''} disabled={busy}
        onChange={(event) => changeArt({ iconAssetId: event.target.value || undefined })}>
        <option value="">Biểu tượng gốc</option>
        {Object.keys(images).filter((id) => imageSource(images, id)).map((id) => <option key={id} value={id}>{id}</option>)}
      </select>
    </div>
    <h3>Hiệu ứng kỹ năng</h3>
    <div className="sheet-actions">
      <BattleVideoImport label="Hiệu ứng" pending={busy} hasFrames={Boolean(effect)} initialFile={initialVideo}
        onFileChange={(file) => setVideoPending(Boolean(file))} onExtract={uploadVideo} />
      {effect && <button type="button" className="btn btn-secondary" disabled={busy}
        onClick={() => { changeArt({ effect: undefined }); onReplay(); }}>Dùng hiệu ứng gốc</button>}
    </div>
    {effect && <div className="editor-fields skill-library-fields">
      <label>Vị trí hiệu ứng<select value={effect.placement} disabled={busy} onChange={(event) => {
        changeArt({ effect: { ...effect, placement: event.target.value as SkillEffectPlacement } });
      }}>{SKILL_EFFECT_PLACEMENTS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      <label>Thời gian mỗi khung · {effect.frameMs} ms ({effect.frames.length} khung)
        <input type="range" min={MIN_FRAME_MS} max={MAX_FRAME_MS} step={10} disabled={busy}
          value={effect.frameMs} onChange={(event) => changeArt({ effect: { ...effect, frameMs: Number(event.target.value) } })} />
      </label>
    </div>}
    <div className="sheet-actions">
      {onTest && <button type="button" className="btn btn-secondary" disabled={busy} onClick={onTest}>
        <Play size={16} /> Xem thử
      </button>}
      <button type="button" className="btn btn-primary" disabled={busy || videoPending} onClick={onSave}>
        <Save size={16} /> Lưu hình ảnh
      </button>
      <button type="button" className="btn btn-secondary" onClick={onCancel}>Hủy bản nháp</button>
    </div>
    {renderPractice?.(busy || videoPending)}
    {busy && <p role="status">Đang xử lý hình ảnh…</p>}
  </div>;
}
