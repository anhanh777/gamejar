import { useEffect, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import type { MountProfile } from '../types/game';
import { defaultMountComposition, MOUNT_FRAME_SIZE, MOUNT_SEAT, originalMounts,
  type MountAction, type MountArtSource, type MountComposition, type MountDirection } from '../services/mountProfiles';
import { composeMountFrames, compositionFrameCount, drawMountComposition, loadMountComposition,
  type MountCompositionLayers } from '../services/mountComposition';
import { imageSource, type StudioImages } from '../services/studioArtwork';
import { ArtworkPicker, type ArtworkChoice } from './ArtworkPicker';

export function MountFrameComposer({ profile, direction, action, flip, frameMs, images, pending, onChange, onPick,
  onPending, onUse }: {
  profile: MountProfile;
  direction: MountDirection;
  action: MountAction;
  flip: boolean;
  frameMs: number;
  images: StudioImages;
  pending: boolean;
  onChange: (settings: MountComposition) => void;
  onPick: (settings: MountComposition, choice: ArtworkChoice) => void;
  onPending: (pending: boolean) => void;
  onUse: (frames: Record<MountAction, string[]>) => void;
}) {
  const settings = profile.compositions?.[direction] ?? defaultMountComposition;
  const native = originalMounts.find(({ id }) => id === profile.id);
  const source: MountArtSource | undefined = settings.source ?? (profile.assetId ? { assetId: profile.assetId }
    : profile.spriteId !== undefined ? { spriteId: profile.spriteId } : native ? { spriteId: native.rideSprite } : undefined);
  const spriteId = source && 'spriteId' in source ? source.spriteId : undefined;
  const assetId = source && 'assetId' in source ? source.assetId : undefined;
  const url = imageSource(images, assetId);
  const [loaded, setLoaded] = useState<{ key: string; url?: string; layers?: MountCompositionLayers; error?: string }>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const layerKey = JSON.stringify([settings.rider, spriteId, assetId, direction]);
  const matching = loaded?.key === layerKey && loaded.url === url ? loaded : undefined;
  const layers = matching?.layers;
  const [exportError, setExportError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    let active = true;
    const art = assetId === undefined ? spriteId === undefined ? undefined : { spriteId } : { assetId };
    if (art) void loadMountComposition(settings.rider, art, direction, url).then(
      (result) => { if (active) setLoaded({ key: layerKey, url, layers: result }); },
      (error) => { if (active) setLoaded({ key: layerKey, url, error: error instanceof Error ? error.message : 'Không tải được bộ ghép.' }); },
    );
    return () => { active = false; };
  }, [settings.rider, spriteId, assetId, direction, url, layerKey]);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, MOUNT_FRAME_SIZE, MOUNT_FRAME_SIZE);
    if (!layers) return;
    const count = compositionFrameCount(layers, action);
    let frame = 0;
    const draw = () => {
      drawMountComposition(ctx, layers, settings, action, frame, flip);
      frame = (frame + 1) % count;
    };
    draw();
    if (count < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(draw, frameMs);
    return () => window.clearInterval(timer);
  }, [layers, settings, action, flip, frameMs]);

  function change(fields: Partial<MountComposition>) {
    setStatus('');
    setExportError('');
    onChange({ ...settings, ...fields });
  }

  function useFrames() {
    if (!layers) return;
    const hasFrames = profile.animations?.idle?.[direction]?.frames.length || profile.animations?.move?.[direction]?.frames.length;
    if (hasFrames && !window.confirm('Thay bộ khung Đứng và Di chuyển của hướng này bằng bản ghép?')) return;
    try {
      onUse(composeMountFrames(layers, settings));
      setStatus('Đã đưa bộ khung Đứng và Di chuyển vào bản nháp. Bấm Lưu thú cưỡi để giữ thay đổi.');
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Không tạo được bộ khung.');
    }
  }

  const fields = [
    ['seatX', 'Vị trí ngang', MOUNT_SEAT.minX, MOUNT_SEAT.maxX],
    ['seatY', 'Vị trí dọc', MOUNT_SEAT.minY, MOUNT_SEAT.maxY],
    ['mountSize', 'Kích cỡ thú', MOUNT_SEAT.minSize, MOUNT_SEAT.maxSize],
  ] as const;
  return <section className="pet-frame-editor mount-composer" aria-label="Ghép nhân vật lên thú">
    <label className="settings-field">Dáng ngồi nhân vật gốc<select value={settings.rider} disabled={pending}
      onChange={(event) => change({ rider: Number(event.target.value) })}>
      {originalMounts.map(({ name, rideSprite }) => <option key={rideSprite} value={rideSprite}>Dáng ngồi trên {name}</option>)}
    </select></label>
    <fieldset disabled={pending}>
      <ArtworkPicker label="Ảnh thú để ghép" spriteId={spriteId ?? -1} assetId={assetId} images={images}
        onChange={(choice) => { setStatus(''); setExportError(''); onPick(settings, choice); }} onPendingChange={onPending}
        resetLabel={settings.source ? 'Dùng hình trong hồ sơ' : undefined} previewLabel={source ? undefined : 'Chưa chọn ảnh'}
        cleanBackground />
    </fieldset>
    <div className="mount-compose-preview">
      <canvas ref={canvas} width={MOUNT_FRAME_SIZE} height={MOUNT_FRAME_SIZE} className="mount-animation pixel-canvas"
        aria-label="Xem trước khung ghép" role="img" />
      <div className="mount-compose-controls">
        {fields.map(([key, label, min, max]) => <label key={key} className="settings-field">{label} · {settings[key]} px
          <input type="range" aria-label={label} min={min} max={max} value={settings[key]} disabled={pending}
            onChange={(event) => change({ [key]: Number(event.target.value) })} />
        </label>)}
        <small>Vị trí ngồi áp dụng riêng cho hướng đang chọn.</small>
      </div>
    </div>
    {!source && <small>Chọn ảnh thú ở trên. Dùng PNG/WebP nền trong suốt nếu tải ảnh mới.</small>}
    {source && !matching && <p role="status">Đang dựng khung xem trước…</p>}
    {(matching?.error || exportError) && <p role="alert">{matching?.error || exportError}</p>}
    <div className="sheet-actions">
      <button type="button" className="btn btn-primary" disabled={pending || !layers} onClick={useFrames}>
        <Layers size={16} /> Dùng bộ khung ghép cho hướng này
      </button>
    </div>
    {status && <p role="status">{status}</p>}
  </section>;
}
