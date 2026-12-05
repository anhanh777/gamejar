import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image as ImageIcon, Trash2, Upload, X } from 'lucide-react';
import { hasSpriteArtwork, loadSpriteTable } from '../services/spriteRenderer';
import { cleanArtworkBackground, imageSource, readArtwork } from '../services/studioArtwork';
import type { ArtworkBackground, StudioImages } from '../services/studioArtwork';
import { SpritePreview } from './SpritePreview';

export type ArtworkChoice =
  | { spriteId: number }
  | { assetId: string }
  | { fileName: string; data: string }
  | undefined;

interface Props {
  label: string;
  spriteId: number;
  assetId?: string;
  images: StudioImages;
  names?: ReadonlyMap<number, string>;
  onChange: (choice: ArtworkChoice) => void;
  onDelete?: (assetId: string) => void;
  onPendingChange?: (pending: boolean) => void;
  resetLabel?: string;
  cleanBackground?: boolean;
  preview?: ReactNode;
  previewLabel?: string;
}

const PAGE_SIZE = 16;
const backgroundErrors = {
  checkerboard: 'Không nhận diện được nền caro đều để tách an toàn.',
  magenta: 'Không tìm thấy nền hồng đủ rõ ở mép ảnh. Nền hồng nên khác màu trên sủng vật.',
  white: 'Không tìm thấy nền trắng nối với mép ảnh. Nền trắng và sủng vật cần có đường viền phân biệt.',
};

export function ArtworkPicker({ label, spriteId, assetId, images, names, onChange, onDelete, onPendingChange, resetLabel, cleanBackground, preview, previewLabel }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'sprite' | 'upload'>(assetId ? 'upload' : 'sprite');
  const [table, setTable] = useState<number[]>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const notifyPending = useRef(onPendingChange);
  notifyPending.current = onPendingChange;
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    if (!busy) return;
    notifyPending.current?.(true);
    return () => notifyPending.current?.(false);
  }, [busy]);

  useEffect(() => {
    if (!open || mode !== 'sprite' || table) return;
    let current = true;
    void loadSpriteTable().then((entries) => {
      if (current) setTable(entries.flatMap((entry, id) => entry?.length >= 2 ? [id] : []));
    }).catch(() => {
      if (current) setError('Không tải được danh sách sprite JAR.');
    });
    return () => { current = false; };
  }, [open, mode, table]);

  function pick(choice: ArtworkChoice) {
    onChange(choice);
    setOpen(false);
    setError('');
  }

  async function selectSprite(id: number) {
    setBusy(true);
    try {
      const available = await hasSpriteArtwork(id);
      if (!active.current) return;
      if (available) pick({ spriteId: id });
      else setError('Sprite này không có khung hình dùng được.');
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function upload(file: File) {
    setBusy(true);
    setError('');
    try {
      const data = await readArtwork(file);
      if (active.current) pick({ fileName: file.name, data });
    } catch (error) {
      if (active.current) setError(error instanceof Error ? error.message : 'Không mở được ảnh.');
    } finally {
      if (active.current) setBusy(false);
    }
  }

  async function cleanCurrentBackground(background: ArtworkBackground) {
    const source = imageSource(images, assetId);
    if (!source) return;
    setBusy(true);
    setError('');
    try {
      const data = await cleanArtworkBackground(source, background);
      if (!active.current) return;
      if (data) pick({ fileName: assetId + '-nen-trong.' + (data.startsWith('data:image/webp;') ? 'webp' : 'png'), data });
      else setError(backgroundErrors[background]);
    } catch (error) {
      if (active.current) setError(error instanceof Error ? error.message : 'Không tách được nền.');
    } finally {
      if (active.current) setBusy(false);
    }
  }

  const phrase = search.trim().toLocaleLowerCase('vi');
  const sprites = (table ?? []).filter((id) => ('#' + id + ' ' + (names?.get(id) ?? '')).toLocaleLowerCase('vi').includes(phrase))
    .sort((left, right) => Number(names?.has(right) ?? false) - Number(names?.has(left) ?? false) || left - right);
  const uploaded = Object.keys(images).filter((id) => imageSource(images, id) && id.toLocaleLowerCase('vi').includes(phrase));
  const entries = mode === 'sprite' ? sprites : uploaded;
  const pageCount = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const shownPage = Math.min(page, pageCount - 1);

  return <section className="artwork-picker" aria-label={label}>
    <div className="artwork-picker-current">
      {preview ?? <SpritePreview spriteId={spriteId} imageUrl={imageSource(images, assetId)} size={52} fitArtwork={cleanBackground} />}
      <div><strong>{label}</strong><small className="muted">{assetId ?? previewLabel ?? 'Sprite #' + spriteId}</small></div>
      <button type="button" className="btn btn-secondary" aria-expanded={open} aria-label={(open ? 'Đóng · ' : 'Chọn ảnh · ') + label}
        disabled={busy} onClick={() => { setOpen(!open); setMode(assetId ? 'upload' : 'sprite'); setError(''); }}>
        {open ? <X size={16} /> : <ImageIcon size={16} />} {open ? 'Đóng' : 'Chọn ảnh'}
      </button>
      {resetLabel && (assetId !== undefined || open) && <button type="button" className="btn btn-quiet"
        disabled={busy} onClick={() => pick(undefined)}>{resetLabel}</button>}
      {cleanBackground && imageSource(images, assetId) && <>
        <button type="button" className="btn btn-secondary"
          disabled={busy} onClick={() => void cleanCurrentBackground('checkerboard')}>Tách nền caro</button>
        <button type="button" className="btn btn-secondary" title="Nền hồng, ưu tiên #FF00FF"
          disabled={busy} onClick={() => void cleanCurrentBackground('magenta')}>Tách nền hồng</button>
        <button type="button" className="btn btn-secondary" title="Nền trắng nối với mép ảnh"
          disabled={busy} onClick={() => void cleanCurrentBackground('white')}>Tách nền trắng</button>
      </>}
      {assetId && onDelete && <button type="button" className="btn btn-danger" aria-label={'Xóa ảnh · ' + label}
        disabled={busy} onClick={() => onDelete(assetId)}><Trash2 size={16} /> Xóa ảnh</button>}
    </div>
    {!open && error && <p role="alert">{error}</p>}
    {open && <div className="artwork-picker-panel">
      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" aria-pressed={mode === 'sprite'} disabled={busy}
          onClick={() => { setMode('sprite'); setPage(0); setError(''); }}>Sprite JAR</button>
        <button type="button" className="btn btn-secondary" aria-pressed={mode === 'upload'} disabled={busy}
          onClick={() => { setMode('upload'); setPage(0); setError(''); }}>Ảnh trong kho</button>
        <label className="btn btn-primary file-button"><Upload size={16} /> Tải ảnh mới
          <input type="file" accept="image/png,image/webp" disabled={busy} aria-label={'Tải ảnh mới · ' + label}
            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void upload(file); }} />
        </label>
      </div>
      <input type="search" aria-label={'Tìm ảnh · ' + label} placeholder={mode === 'sprite' ? 'Tìm mã sprite hoặc tên' : 'Tìm ảnh trong kho'}
        value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
      {busy && <p className="muted" role="status">Đang kiểm tra ảnh…</p>}
      {error && <p role="alert">{error}</p>}
      {!entries.length && !error && <p className="muted">{mode === 'sprite' && !table ? 'Đang tải sprite JAR…' : 'Không có ảnh phù hợp.'}</p>}
      <div className="artwork-picker-grid">
        {entries.slice(shownPage * PAGE_SIZE, (shownPage + 1) * PAGE_SIZE).map((id) => {
          const isSprite = typeof id === 'number';
          const title = isSprite ? 'Sprite #' + id : id;
          const choice = <button type="button" key={id} className="btn btn-secondary" aria-label={title}
            aria-pressed={isSprite ? assetId === undefined && spriteId === id : assetId === id} disabled={busy}
            onClick={() => isSprite ? void selectSprite(id) : pick({ assetId: id })}>
            {isSprite ? <SpritePreview spriteId={id} size={45} /> :
              <img src={imageSource(images, id)} className="pixel-canvas" alt="" />}
            <span>{isSprite ? names?.get(id) ?? '#' + id : id}</span>
          </button>;
          return !isSprite && onDelete ? <div className="artwork-picker-option" key={id}>
            {choice}
            <button className="btn btn-danger" type="button" aria-label={'Xóa ảnh ' + id + ' khỏi kho'}
              disabled={busy} onClick={() => onDelete(id)}>Xóa ảnh</button>
          </div> : choice;
        })}
      </div>
      {pageCount > 1 && <div className="sheet-actions artwork-pages">
        <button type="button" className="btn btn-secondary" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>Trước</button>
        <span>{shownPage + 1}/{pageCount}</span>
        <button type="button" className="btn btn-secondary" disabled={shownPage + 1 === pageCount} onClick={() => setPage(shownPage + 1)}>Sau</button>
      </div>}
    </div>}
  </section>;
}
