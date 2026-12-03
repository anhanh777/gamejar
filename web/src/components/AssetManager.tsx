import { useEffect, useState } from 'react';
import { Search, Trash2, Upload } from 'lucide-react';
import { StudioModState } from '../types/game';

interface AssetManagerProps {
  mods: StudioModState;
  onUpdateMods: (next: StudioModState) => void;
}

export function AssetManager({ mods, onUpdateMods }: AssetManagerProps) {
  const [catalog, setCatalog] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'all' | 'img' | 'tex' | 'custom'>('all');
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let current = true;
    fetch('/assets/catalog.json').then((response) => {
      if (!response.ok) throw new Error('Không tải được danh mục.');
      return response.json() as Promise<string[]>;
    }).then((files) => {
      if (current) setCatalog(files);
    }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, []);

  function upload(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const key = file.name.replace(/\.[^.]+$/, '');
      try {
        if (!key || typeof reader.result !== 'string') throw new Error('Không đọc được ảnh.');
        onUpdateMods({ ...mods, customAssets: { ...mods.customAssets, [key]: reader.result } });
        setView('custom');
        setFilter('');
        setMessage('Đã lưu ' + file.name + '.');
      } catch {
        setMessage('Không thể lưu ảnh. Hãy kiểm tra dung lượng lưu trữ của trình duyệt.');
      }
    };
    reader.onerror = () => setMessage('Không đọc được ảnh.');
    reader.readAsDataURL(file);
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
        <input type="file" accept="image/png,image/webp" aria-label="Tải ảnh lên" onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) upload(file);
          event.target.value = '';
        }} />
      </label>
    </div>
    {message && <p role="status">{message}</p>}
    {loadError && <p role="alert">Không tải được danh mục ảnh gốc.</p>}
    {!visible.length && <p className="muted">{catalog.length || loadError || view === 'custom' ? 'Không tìm thấy ảnh.' : 'Đang tải tài nguyên…'}</p>}
    <div className="asset-grid">
      {visible.map((item) => <figure className="asset-tile" key={item.kind + ':' + item.name}>
        <img className="pixel-canvas" src={item.src} alt="" loading="lazy" decoding="async" />
        <figcaption>{item.name}</figcaption>
        {item.kind === 'custom' && <button className="btn btn-quiet" aria-label={'Xóa ' + item.name} onClick={() => {
          const next = { ...mods.customAssets };
          delete next[item.name];
          onUpdateMods({ ...mods, customAssets: next });
          setMessage('Đã xóa ' + item.name + '.');
        }}><Trash2 size={16} /> Xóa</button>}
      </figure>)}
    </div>
  </section>;
}
