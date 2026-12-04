import { useEffect, useRef, useState } from 'react';
import { Search, Trash2, Upload } from 'lucide-react';
import { StudioModState } from '../types/game';
import { artworkKey, imageReferences, readArtwork } from '../services/studioArtwork';

interface AssetManagerProps {
  mods: StudioModState;
  onUpdateMods: (next: StudioModState) => Promise<boolean>;
}

export function AssetManager({ mods, onUpdateMods }: AssetManagerProps) {
  const [catalog, setCatalog] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'all' | 'img' | 'tex' | 'custom'>('all');
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    let current = true;
    mounted.current = true;
    fetch('/assets/catalog.json').then((response) => {
      if (!response.ok) throw new Error('Không tải được danh mục.');
      return response.json() as Promise<string[]>;
    }).then((files) => {
      if (current) setCatalog(files);
    }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; mounted.current = false; };
  }, []);

  async function upload(file: File) {
    setUploading(true);
    try {
      const data = await readArtwork(file);
      if (!mounted.current) return;
      const key = artworkKey(file.name, mods.customAssets);
      if (!await onUpdateMods({ ...mods, customAssets: { ...mods.customAssets, [key]: data } })) return;
      setView('custom');
      setFilter('');
      setMessage('Đã lưu ' + key + '.');
    } catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : 'Không thể lưu ảnh.');
    } finally {
      if (mounted.current) setUploading(false);
    }
  }

  const files = catalog.map((file) => {
    const [kind, name] = file.split('/');
    return { name: name ?? file, src: '/assets/' + file, kind };
  });
  const all = [...Object.entries(mods.customAssets).map(([name, src]) => ({ name, src, kind: 'custom' })), ...files];
  const visible = all.filter((item) => (view === 'all' || view === item.kind) &&
    item.name.toLocaleLowerCase('vi').includes(filter.trim().toLocaleLowerCase('vi')));

  return <section className="panel studio-card">
    <div className="studio-toolbar">
      <div className="asset-actions">
        <label className="search-field"><Search size={17} aria-hidden="true" /><input type="search" aria-label="Tìm ảnh"
          placeholder="Tìm theo tên hoặc ID" value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
        <select aria-label="Nhóm ảnh" value={view} onChange={(event) => setView(event.target.value as typeof view)}>
          <option value="all">Tất cả ảnh</option><option value="img">Hình ảnh</option>
          <option value="tex">Hiệu ứng và nền</option><option value="custom">Ảnh tải lên</option>
        </select>
      </div>
      <label className="btn btn-primary file-button"><Upload size={18} /> Tải ảnh lên
        <input type="file" accept="image/png,image/webp" aria-label="Tải ảnh lên" disabled={uploading} onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
          event.target.value = '';
        }} />
      </label>
    </div>
    {message && <p role="status">{message}</p>}
    {loadError && <p role="alert">Không tải được danh mục ảnh gốc.</p>}
    {!visible.length && <p className="muted">{catalog.length || loadError || view === 'custom' ? 'Không tìm thấy ảnh.' : 'Đang tải tài nguyên…'}</p>}
    <div className="asset-grid">
      {visible.map((item) => {
        const references = item.kind === 'custom' ? imageReferences(mods, item.name) : [];
        return <figure className="asset-tile" key={item.kind + ':' + item.name}>
        <img className="pixel-canvas" src={item.src} alt="" loading="lazy" decoding="async" />
        <figcaption>{item.name}</figcaption>
        {references.length > 0 && <small className="muted">Đang dùng: {references.join(', ')}</small>}
        {item.kind === 'custom' && <button className="btn btn-quiet" aria-label={'Xóa ' + item.name}
          disabled={uploading || references.length > 0} onClick={async () => {
          const next = { ...mods.customAssets };
          delete next[item.name];
          if (!await onUpdateMods({ ...mods, customAssets: next })) return;
          setMessage('Đã xóa ' + item.name + '.');
        }}><Trash2 size={16} /> Xóa</button>}
      </figure>;
      })}
    </div>
  </section>;
}
