import { ArrowLeft, ArrowRight, Upload, X } from 'lucide-react';
import { MOUNT_MAX_FRAMES, MOUNT_MAX_TICKS, MOUNT_TICK_MS, type MountSequence } from '../services/mountProfiles';
import { imageSource, type StudioImages } from '../services/studioArtwork';
import type { VideoFrameOptions } from '../services/videoFrames';
import { BattleVideoImport } from './BattleVideoImport';

export function MountAnimalFrames({ label, sequence, images, pending, onChange, onImages, onVideo }: {
  label: string;
  sequence?: MountSequence;
  images: StudioImages;
  pending: boolean;
  onChange: (sequence?: MountSequence) => void;
  onImages: (files: File[]) => void;
  onVideo: (file: File, options: VideoFrameOptions) => Promise<boolean>;
}) {
  const frames = sequence?.frames ?? [];
  const frameMs = sequence?.frameMs ?? MOUNT_TICK_MS * 2;

  function move(index: number, offset: -1 | 1) {
    const ordered = [...frames];
    const [frame] = ordered.splice(index, 1);
    ordered.splice(index + offset, 0, frame);
    onChange({ frames: ordered, frameMs });
  }

  return <section className="pet-frame-editor" aria-label={'Chuyển động của thú · ' + label}>
    <h4>Chuyển động của thú · {label}</h4>
    <small>Tải hình chỉ có thú. Giữ cùng kích thước ảnh và vị trí chân giữa các khung.</small>
    <div className="sheet-actions">
      <label className="btn btn-primary file-button"><Upload size={16} /> Tải khung thú
        <input type="file" multiple accept="image/png,image/webp" aria-label="Tải khung thú"
          disabled={pending || frames.length >= MOUNT_MAX_FRAMES} onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) onImages(files);
          }} />
      </label>
      <BattleVideoImport label={label} uploadLabel="Tải video thú" loop maxFrames={MOUNT_MAX_FRAMES}
        pending={pending} hasFrames={frames.length > 0} onExtract={onVideo} />
      <small>{frames.length}/{MOUNT_MAX_FRAMES} khung</small>
    </div>
    {frames.length > 0 && <>
      <label className="pet-frame-speed">Thời gian mỗi khung thú · {frameMs} ms
        <input type="range" min={MOUNT_TICK_MS} max={MOUNT_TICK_MS * MOUNT_MAX_TICKS}
          step={MOUNT_TICK_MS} value={frameMs} disabled={pending}
          onChange={(event) => onChange({ frames, frameMs: Number(event.target.value) })} />
      </label>
      <ol className="pet-frame-list">
        {frames.map((id, index) => <li key={id + ':' + index}>
          <img className="pixel-canvas" src={imageSource(images, id)} alt={'Khung thú ' + (index + 1)} />
          <span title={id}>{index + 1}. {id}</span>
          <div className="pet-frame-controls">
            <button type="button" className="btn btn-icon" aria-label={'Lùi khung thú ' + (index + 1)}
              disabled={pending || index === 0} onClick={() => move(index, -1)}><ArrowLeft size={14} /></button>
            <button type="button" className="btn btn-icon" aria-label={'Tiến khung thú ' + (index + 1)}
              disabled={pending || index === frames.length - 1} onClick={() => move(index, 1)}><ArrowRight size={14} /></button>
            <button type="button" className="btn btn-icon" aria-label={'Bỏ khung thú ' + (index + 1)} disabled={pending}
              onClick={() => {
                const remaining = frames.filter((_, row) => row !== index);
                onChange(remaining.length ? { frames: remaining, frameMs } : undefined);
              }}><X size={14} /></button>
          </div>
        </li>)}
      </ol>
    </>}
  </section>;
}
