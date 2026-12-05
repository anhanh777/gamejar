import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Pencil, Play, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import type { MountProfile, StudioModState } from '../types/game';
import { MOUNT_MAX_FRAMES, MOUNT_POSES, MOUNT_TICK_MS, mountFrameIds, mountSourceIds, originalMounts,
  type MountAction, type MountComposition, type MountDirection,
  type MountSequence } from '../services/mountProfiles';
import { artworkKey, draftArtwork, imageSource, readArtwork, type StudioImages } from '../services/studioArtwork';
import { ArtworkPicker, type ArtworkChoice } from './ArtworkPicker';
import { MountRidePreview, NativeMountPortrait } from './MountAnimationPreview';
import { MountFrameEditor } from './MountFrameEditor';
import { SpritePreview } from './SpritePreview';

function MountPortrait({ profile, images }: { profile: MountProfile; images: StudioImages }) {
  const native = originalMounts.find(({ id }) => id === profile.id);
  const image = imageSource(images, profile.assetId);
  if (!image && profile.spriteId === undefined && native) return <NativeMountPortrait mount={native} />;
  return <SpritePreview spriteId={profile.spriteId ?? -1} imageUrl={image} size={68} fitArtwork />;
}

export function MountProfiles({ mods, onSave }: {
  mods: StudioModState;
  onSave: (next: StudioModState) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<MountProfile>();
  const [previewId, setPreviewId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const saved = mods.mountProfiles ?? [];
  const profiles: MountProfile[] = [
    ...originalMounts.map((native) => saved.find(({ id }) => id === native.id) ??
      { id: native.id, name: native.name, description: native.description }),
    ...saved.filter(({ id }) => id.startsWith('mount-')),
  ];

  async function update(profile: MountProfile, message: string, action: 'save' | 'remove' = 'save', images: StudioImages = {}) {
    if (busy) return;
    setBusy(true);
    try {
      const next = saved.filter(({ id }) => id !== profile.id);
      if (action === 'save') next.push(profile);
      if (await onSave({ ...mods, mountProfiles: next.length ? next : undefined,
        customAssets: { ...mods.customAssets, ...images } })) {
        setEditing(undefined);
        setStatus(message);
      }
    } finally {
      setBusy(false);
    }
  }

  return <section className="studio-card panel" aria-label="Danh mục thú cưỡi">
    <div className="studio-toolbar">
      <h2>Danh mục thú cưỡi</h2>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => {
        setEditing({ id: 'mount-' + crypto.randomUUID(), name: '', description: '' });
        setStatus('');
      }}><Plus size={17} /> Thêm thú cưỡi</button>
    </div>
    <small>Để đưa thú tự tạo vào JAR, lưu bộ khung ở đây rồi chọn cách nhận trong Mod → Mod thú cưỡi.</small>
    <div className="manager-card-grid mount-profile-list">
      {profiles.filter(({ hidden }) => !hidden).map((profile) => {
        const native = originalMounts.find(({ id }) => id === profile.id);
        return <article className="manager-card" key={profile.id}>
          <div className="manager-card-heading">
            <MountPortrait profile={profile} images={mods.customAssets} />
            <div><h3>{profile.name}</h3><small>{native ? 'Thú cưỡi gốc' : 'Hồ sơ Studio'}</small></div>
          </div>
          {profile.description && <p>{profile.description}</p>}
          {native && <small>Nhận dây cương ở {native.reward}</small>}
          <div className="manager-card-actions">
            {(native || mountFrameIds(profile.animations).length > 0) && <button type="button" className="btn btn-secondary"
              aria-expanded={previewId === profile.id} onClick={() => setPreviewId(previewId === profile.id ? undefined : profile.id)}>
              <Play size={15} /> {previewId === profile.id ? 'Đóng xem thử' : 'Xem lúc cưỡi'}
            </button>}
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => {
              setEditing(profile); setStatus('');
            }}><Pencil size={15} /> Sửa</button>
            {native ? <button type="button" className="btn btn-quiet" disabled={busy}
              onClick={() => void update({ ...profile, hidden: true }, 'Đã ẩn hồ sơ khỏi danh mục.')}>
              <EyeOff size={15} /> Ẩn
            </button> : <button type="button" className="btn btn-danger" disabled={busy} onClick={() => {
              if (window.confirm('Xóa hồ sơ thú cưỡi ' + profile.name + '?')) void update(profile, 'Đã xóa hồ sơ thú cưỡi.', 'remove');
            }}><Trash2 size={15} /> Xóa</button>}
          </div>
          {previewId === profile.id && <MountRidePreview profile={profile} images={mods.customAssets} />}
        </article>;
      })}
    </div>
    {profiles.some(({ hidden }) => hidden) && <details className="manager-hidden">
      <summary>Hồ sơ gốc đã ẩn</summary>
      <div className="sheet-actions">{profiles.filter(({ hidden }) => hidden).map((profile) => <button key={profile.id} type="button"
        className="btn btn-secondary" disabled={busy}
        onClick={() => void update({ ...profile, hidden: undefined }, 'Đã hiện lại hồ sơ thú cưỡi.')}>
        <Eye size={15} /> {profile.name}
      </button>)}</div>
    </details>}
    {editing && <MountProfileForm key={editing.id} initial={editing} mods={mods} busy={busy}
      onClose={() => setEditing(undefined)}
      onSave={(profile, images) => update(profile, 'Đã lưu hồ sơ thú cưỡi.', 'save', images)}
      onReset={editing.id.startsWith('jar-') && saved.some(({ id }) => id === editing.id)
        ? () => update(editing, 'Đã dùng lại hồ sơ gốc.', 'remove') : undefined} />}
    {status && <p role="status">{status}</p>}
  </section>;
}

function MountProfileForm({ initial, mods, busy, onSave, onClose, onReset }: {
  initial: MountProfile;
  mods: StudioModState;
  busy: boolean;
  onSave: (profile: MountProfile, images: StudioImages) => Promise<void>;
  onClose: () => void;
  onReset?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  const [images, setImages] = useState<StudioImages>({});
  const [artworkBusy, setArtworkBusy] = useState(false);
  const [framesBusy, setFramesBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const available = { ...mods.customAssets, ...images };
  const native = originalMounts.some(({ id }) => id === draft.id);

  function changeSequence(action: MountAction, direction: MountDirection, sequence?: MountSequence) {
    setDraft((current) => {
      const animations = { ...current.animations };
      const directions = { ...animations[action] };
      if (sequence) directions[direction] = sequence;
      else delete directions[direction];
      if (Object.keys(directions).length) animations[action] = directions;
      else delete animations[action];
      return { ...current, animations: Object.keys(animations).length ? animations : undefined };
    });
  }

  function changeComposition(direction: MountDirection, settings: MountComposition) {
    setDraft((current) => ({ ...current, compositions: { ...current.compositions, [direction]: settings } }));
  }

  function chooseCompositionArtwork(direction: MountDirection, settings: MountComposition, choice: ArtworkChoice) {
    if (choice && 'fileName' in choice) {
      const assetId = artworkKey(choice.fileName, available);
      setImages((current) => ({ ...current, [assetId]: choice.data }));
      changeComposition(direction, { ...settings, source: { assetId } });
      return;
    }
    changeComposition(direction, { ...settings, source: choice });
  }

  function useComposition(direction: MountDirection, frames: Record<MountAction, string[]>) {
    const added: StudioImages = Object.create(null);
    const taken = Object.assign(Object.create(null), available) as StudioImages;
    const sequences = MOUNT_POSES.map((action) => {
      const frameMs = draft.animations?.[action]?.[direction]?.frameMs ?? MOUNT_TICK_MS * 2;
      const ids = frames[action].map((image, index) => {
        const id = artworkKey(draft.name.trim() + '-cuoi-' + direction + '-' + action + '-' + (index + 1), taken);
        added[id] = taken[id] = image;
        return id;
      });
      return { action, sequence: { frames: ids, frameMs } };
    });
    setImages((current) => ({ ...current, ...added }));
    setDraft((current) => {
      const animations = { ...current.animations };
      for (const { action, sequence } of sequences) animations[action] = { ...animations[action], [direction]: sequence };
      return { ...current, animations };
    });
  }

  async function uploadFrames(action: MountAction, direction: MountDirection, files: File[]) {
    const sequence = draft.animations?.[action]?.[direction];
    const frames = [...sequence?.frames ?? []];
    if (framesBusy || artworkBusy || busy) return;
    if (frames.length + files.length > MOUNT_MAX_FRAMES) {
      setError('Mỗi bộ chuyển động có tối đa ' + MOUNT_MAX_FRAMES + ' khung.');
      return;
    }
    setFramesBusy(true);
    setError('');
    try {
      const added: StudioImages = Object.create(null);
      const taken = Object.assign(Object.create(null), available) as StudioImages;
      for (const file of files.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))) {
        const id = artworkKey(file.name, taken);
        const data = await readArtwork(file);
        added[id] = taken[id] = data;
        frames.push(id);
      }
      setImages((current) => ({ ...current, ...added }));
      changeSequence(action, direction, { frames, frameMs: sequence?.frameMs ?? MOUNT_TICK_MS * 2 });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không mở được khung hình.');
    } finally {
      setFramesBusy(false);
    }
  }

  function chooseArtwork(choice: ArtworkChoice) {
    if (choice && 'fileName' in choice) {
      const assetId = artworkKey(choice.fileName, available);
      setImages((current) => ({ ...current, [assetId]: choice.data }));
      setDraft((current) => ({ ...current, assetId }));
    } else if (choice && 'assetId' in choice) {
      setDraft((current) => ({ ...current, assetId: choice.assetId }));
    } else {
      setDraft((current) => ({ ...current, assetId: undefined, spriteId: choice?.spriteId }));
    }
  }

  return <form className="manager-form inspector-form" aria-label="Hồ sơ thú cưỡi" onSubmit={(event) => {
    event.preventDefault();
    if (!draft.name.trim() || busy || artworkBusy || framesBusy) return;
    void onSave({ ...draft, name: draft.name.trim(), description: draft.description.trim() },
      draftArtwork(images, [draft.assetId, ...mountFrameIds(draft.animations), ...mountSourceIds(draft.compositions)]));
  }}>
    <div className="studio-toolbar"><h3 ref={heading} tabIndex={-1}>{initial.name ? 'Sửa hồ sơ thú cưỡi' : 'Thú cưỡi mới'}</h3>
      <button type="button" className="btn btn-icon" aria-label="Đóng hồ sơ thú cưỡi" disabled={busy} onClick={onClose}><X size={16} /></button>
    </div>
    <label className="settings-field">Tên thú cưỡi<input required maxLength={80} value={draft.name}
      onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
    <label className="settings-field">Mô tả<textarea rows={2} maxLength={500} value={draft.description}
      onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
    <fieldset disabled={framesBusy || busy}>
      <ArtworkPicker label="Hình thú cưỡi" spriteId={draft.spriteId ?? -1} assetId={draft.assetId} images={available}
      preview={<MountPortrait profile={draft} images={available} />} resetLabel={native ? 'Dùng hình gốc' : 'Bỏ ảnh đã chọn'}
      previewLabel={draft.spriteId === undefined ? (native ? 'Biểu tượng động gốc JAR' : 'Chưa chọn ảnh') : undefined}
      onPendingChange={setArtworkBusy} onChange={chooseArtwork} cleanBackground />
    </fieldset>
    <MountFrameEditor profile={draft} images={available} pending={busy || artworkBusy || framesBusy}
      onUpload={(action, direction, files) => void uploadFrames(action, direction, files)} onChange={changeSequence}
      onCompositionChange={changeComposition} onCompositionPick={chooseCompositionArtwork}
      onCompositionPending={setArtworkBusy} onCompose={useComposition} />
    {framesBusy && <p role="status">Đang đọc khung hình…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="sheet-actions">
      <button type="submit" className="btn btn-primary" disabled={busy || artworkBusy || framesBusy || !draft.name.trim()}><Save size={16} /> Lưu thú cưỡi</button>
      {onReset && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void onReset()}>
        <RotateCcw size={16} /> Khôi phục hồ sơ gốc
      </button>}
    </div>
  </form>;
}
