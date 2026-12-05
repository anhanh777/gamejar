import { useState } from 'react';
import { ArrowLeft, ArrowRight, Upload, X } from 'lucide-react';
import type { MountProfile } from '../types/game';
import { MOUNT_DIRECTIONS, MOUNT_MAX_FRAMES, MOUNT_MAX_TICKS, MOUNT_POSES, MOUNT_TICK_MS,
  type MountAction, type MountDirection, type MountSequence } from '../services/mountProfiles';
import { imageSource, type StudioImages } from '../services/studioArtwork';
import { MountRideFrame } from './MountAnimationPreview';

const actionLabels = { idle: 'Đứng', move: 'Di chuyển' };
const directionLabels = { down: 'Xuống', right: 'Phải', up: 'Lên' };
const emptyFrames: string[] = [];

export function MountFrameEditor({ profile, images, pending, onUpload, onChange }: {
  profile: MountProfile;
  images: StudioImages;
  pending: boolean;
  onUpload: (action: MountAction, direction: MountDirection, files: File[]) => void;
  onChange: (action: MountAction, direction: MountDirection, sequence?: MountSequence) => void;
}) {
  const [action, setAction] = useState<MountAction>('idle');
  const [direction, setDirection] = useState<MountDirection>('down');
  const [flip, setFlip] = useState(false);
  const sequence = profile.animations?.[action]?.[direction];
  const frames = sequence?.frames ?? emptyFrames;
  const frameMs = sequence?.frameMs ?? MOUNT_TICK_MS * 2;

  function replace(next: string[], speed = frameMs) {
    onChange(action, direction, next.length ? { frames: next, frameMs: speed } : undefined);
  }

  function move(index: number, offset: -1 | 1) {
    const ordered = [...frames];
    const [frame] = ordered.splice(index, 1);
    ordered.splice(index + offset, 0, frame);
    replace(ordered);
  }

  return <section className="pet-frame-editor" aria-label="Chuyển động khi cưỡi">
    <h3>Chuyển động khi cưỡi</h3>
    <p className="muted">Tải PNG/WebP có cả nhân vật và thú cưỡi trên nền trong suốt. Dùng cùng kích thước khung và giữ điểm chạm đất cố định. Hướng Trái tự lật từ hướng Phải.</p>
    <div className="manager-filters">
      <label className="settings-field">Hành động<select value={action} disabled={pending}
        onChange={(event) => setAction(event.target.value as MountAction)}>
        {MOUNT_POSES.map((pose) => <option key={pose} value={pose}>{actionLabels[pose]}</option>)}
      </select></label>
      <label className="settings-field">Hướng bộ khung<select value={direction} disabled={pending}
        onChange={(event) => { setDirection(event.target.value as MountDirection); setFlip(false); }}>
        {MOUNT_DIRECTIONS.map((key) => <option key={key} value={key}>{directionLabels[key]}</option>)}
      </select></label>
    </div>
    <div className="sheet-actions">
      <MountRideFrame profile={profile} images={images} action={action} direction={direction} flip={direction === 'right' && flip} />
      {direction === 'right' && <button type="button" className="btn btn-secondary" aria-pressed={flip}
        onClick={() => setFlip(!flip)}>{flip ? 'Xem hướng Phải' : 'Xem hướng Trái'}</button>}
    </div>
    <div className="sheet-actions">
      <label className="btn btn-primary file-button"><Upload size={16} /> Tải khung hình
        <input type="file" multiple accept="image/png,image/webp" aria-label="Tải khung hình thú cưỡi"
          disabled={pending || frames.length >= MOUNT_MAX_FRAMES} onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) onUpload(action, direction, files);
          }} />
      </label>
      <small>{frames.length}/{MOUNT_MAX_FRAMES} khung</small>
    </div>
    {!!frames.length && <>
      <label className="pet-frame-speed">Thời gian mỗi khung · {frameMs} ms
        <input type="range" min={MOUNT_TICK_MS} max={MOUNT_TICK_MS * MOUNT_MAX_TICKS}
          step={MOUNT_TICK_MS} value={frameMs} disabled={pending} onChange={(event) => replace(frames, Number(event.target.value))} />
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
            <button type="button" className="btn btn-icon" aria-label={'Bỏ khung ' + (index + 1)}
              disabled={pending} onClick={() => replace(frames.filter((_, row) => row !== index))}><X size={14} /></button>
          </div>
        </li>)}
      </ol>
    </>}
  </section>;
}
