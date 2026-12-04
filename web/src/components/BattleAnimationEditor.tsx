import { useState } from 'react';
import { ArrowLeft, ArrowRight, Trash2, Upload } from 'lucide-react';
import type { BattleAnimations, BattlePose, BattlePoseFraming } from '../types/game';
import { BATTLE_POSES, DEFAULT_FRAME_MS, isBattleFacing, MAX_FRAME_MS, MIN_FRAME_MS } from '../services/battleAnimation';
import { imageSource } from '../services/studioArtwork';
import type { StudioImages } from '../services/studioArtwork';
import type { VideoFrameOptions } from '../services/videoFrames';
import { BattleVideoImport } from './BattleVideoImport';

interface Props {
  pose: BattlePose;
  sequence: NonNullable<BattleAnimations[BattlePose]> | undefined;
  images: StudioImages;
  onChange: (frames: string[], frameMs: number) => void;
  onFramingChange: (framing?: BattlePoseFraming) => void;
  onUpload: (files: File[]) => void;
  onDeleteFrameImage: (id: string, index: number) => void;
  onVideoUpload: (file: File, options: VideoFrameOptions) => Promise<boolean>;
  pending: boolean;
}

export function BattleAnimationEditor({ pose, sequence, images, onChange, onFramingChange,
  onUpload, onDeleteFrameImage, onVideoUpload, pending }: Props) {
  const [existing, setExisting] = useState('');
  const label = BATTLE_POSES.find(([key]) => key === pose)?.[1] ?? '';
  const frames = sequence?.frames ?? [];
  const frameMs = sequence?.frameMs ?? DEFAULT_FRAME_MS;
  const framing = sequence?.framing;
  const available = Object.keys(images).filter((id) => imageSource(images, id));

  function move(index: number, offset: -1 | 1) {
    const ordered = [...frames];
    const [frame] = ordered.splice(index, 1);
    ordered.splice(index + offset, 0, frame);
    onChange(ordered, frameMs);
  }

  return <section className="pet-frame-editor" aria-label={'Bộ khung hình ' + label}>
    <h3>Bộ khung hình · {label}</h3>
    <p className="muted">Tải một ảnh PNG/WebP cho mỗi khung. Dùng cùng kích thước ảnh và đặt chân sủng vật ở cùng vị trí để tránh bị giật.</p>
    <div className="sheet-actions">
      <label className="btn btn-primary file-button"><Upload size={16} /> Tải khung hình
        <input type="file" multiple accept="image/png,image/webp" aria-label={'Tải khung hình · ' + label} disabled={pending}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) onUpload(files);
          }} />
      </label>
      <BattleVideoImport label={label} loop={pose === 'idle'} pending={pending} hasFrames={frames.length > 0} onExtract={onVideoUpload} />
      {available.length > 0 && <>
        <select aria-label="Ảnh trong kho để thêm khung" value={existing} disabled={pending} onChange={(event) => setExisting(event.target.value)}>
          <option value="">Ảnh trong kho</option>
          {available.map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
        <button type="button" className="btn btn-secondary" disabled={pending || !available.includes(existing)}
          onClick={() => onChange([...frames, existing], frameMs)}>Thêm khung</button>
      </>}
    </div>
    {pending && <p role="status">Đang kiểm tra khung hình…</p>}
    {!frames.length && <p className="muted">Tư thế này sẽ dùng hình chiến đấu mặc định hoặc bộ khung Đứng nếu có.</p>}
    {frames.length > 0 && <>
      <div className="editor-fields">
        <label>Hướng bộ khung
          <select value={framing?.facing ?? ''} disabled={pending} onChange={(event) => {
            const facing = event.target.value;
            onFramingChange({ ...framing, facing: isBattleFacing(facing) ? facing : undefined });
          }}>
            <option value="">Theo hướng ảnh gốc</option>
            <option value="left">Nhìn sang trái ←</option>
            <option value="right">Nhìn sang phải →</option>
          </select>
        </label>
      </div>
      <button type="button" className="btn btn-secondary" disabled={pending}
        onClick={() => onChange([], frameMs)}>Bỏ bộ khung {label}</button>
      <p className="muted">Bỏ khung giữ ảnh trong kho. Xóa ảnh sẽ xóa ảnh khỏi kho khi lưu hồ sơ.</p>
      <label className="pet-frame-speed">Thời gian mỗi khung · {frameMs} ms
        <input type="range" min={MIN_FRAME_MS} max={MAX_FRAME_MS} step={10} value={frameMs} disabled={pending}
          onChange={(event) => onChange(frames, Number(event.target.value))} />
      </label>
      <ol className="pet-frame-list">
        {frames.map((id, index) => <li key={id + ':' + index}>
          <img className="pixel-canvas" src={imageSource(images, id)} alt={'Khung ' + (index + 1)} />
          <span title={id}>{index + 1}. {id}</span>
          <div className="pet-frame-controls">
            <button type="button" className="btn btn-icon" aria-label={'Lùi khung ' + (index + 1)}
              disabled={pending || index === 0} onClick={() => move(index, -1)}><ArrowLeft size={14} /></button>
            <button type="button" className="btn btn-icon" aria-label={'Tiến khung ' + (index + 1)}
              disabled={pending || index === frames.length - 1} onClick={() => move(index, 1)}><ArrowRight size={14} /></button>
            <button type="button" className="btn btn-quiet" aria-label={'Bỏ khung ' + (index + 1)} disabled={pending}
              onClick={() => onChange(frames.filter((_, row) => row !== index), frameMs)}>Bỏ khung</button>
          </div>
          <button type="button" className="btn btn-danger" aria-label={'Xóa ảnh của khung ' + (index + 1)} disabled={pending}
            onClick={() => onDeleteFrameImage(id, index)}><Trash2 size={14} /> Xóa ảnh</button>
        </li>)}
      </ol>
    </>}
  </section>;
}
