import { useEffect, useState } from 'react';
import { MapPin, Plus, Search, Trash2 } from 'lucide-react';
import type { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { loadStoryPath, type StoryPath } from '../services/storyPath';
import { withNpcDraft } from '../services/studioNpc';
import type { StudioImages } from '../services/studioArtwork';
import { NpcInspector } from './NpcInspector';
import { OriginalNpcEditor } from './OriginalNpcEditor';

interface Props {
  gameDb: GameDatabase;
  mods: StudioModState;
  onSave: (mods: StudioModState) => Promise<boolean>;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
  onOpenMap: (id: number | null) => void;
  onOpenStory: () => void;
}

export default function NpcManager({ gameDb, mods, onSave, onTestNpc, onOpenMap, onOpenStory }: Props) {
  const [view, setView] = useState<'studio' | 'original'>('studio');
  return <div className="script-editor">
    <div className="studio-toolbar">
      <nav className="mode-switch sheet-tabs" aria-label="Danh mục NPC">
        <button type="button" className="mode-button" aria-pressed={view === 'studio'} onClick={() => setView('studio')}>NPC Studio</button>
        <button type="button" className="mode-button" aria-pressed={view === 'original'} onClick={() => setView('original')}>NPC gốc</button>
      </nav>
      <button type="button" className="btn btn-primary" onClick={() => onOpenMap(null)}><Plus size={17} /> Đặt NPC trên map</button>
    </div>
    {view === 'studio' ? <StudioNpcs gameDb={gameDb} mods={mods} onSave={onSave}
      onOpenMap={onOpenMap} onTestNpc={onTestNpc} /> : <OriginalNpcs gameDb={gameDb} mods={mods} onSave={onSave}
        onOpenMap={onOpenMap} onOpenStory={onOpenStory} />}
  </div>;
}

function StudioNpcs({ gameDb, mods, onSave, onTestNpc, onOpenMap }: Omit<Props, 'onOpenStory'>) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const term = query.trim().toLocaleLowerCase('vi');
  const entries = mods.npcs.filter((npc) =>
    (npc.name + ' Map #' + npc.mapId + ' ' + (npc.quest?.title ?? '')).toLocaleLowerCase('vi').includes(term));
  const npc = entries.find(({ id }) => id === selected) ?? entries[0];

  return <div className="editor-layout">
    <aside className="studio-card panel editor-browser">
      <label className="search-field"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label="Tìm NPC Studio" placeholder="Tên NPC, map hoặc nhiệm vụ"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="editor-results">{entries.map((entry) => <button type="button" key={entry.id}
        className="editor-row" aria-pressed={entry.id === npc?.id} onClick={() => setSelected(entry.id)}>
        <strong>{entry.name}</strong><small>Map #{entry.mapId} · Ô ({entry.x}, {entry.y})</small>
      </button>)}</div>
      {!entries.length && <p className="muted">{mods.npcs.length ? 'Không tìm thấy NPC phù hợp.' : 'Chưa có NPC Studio.'}</p>}
    </aside>
    {npc && <section className="studio-card panel">
      <div className="studio-toolbar">
        <h2>{npc.name}</h2>
        <button type="button" className="btn btn-secondary" onClick={() => onOpenMap(npc.mapId)}><MapPin size={16} /> Mở Map #{npc.mapId}</button>
      </div>
      <NpcInspector key={npc.id} initial={npc} exists gameDb={gameDb} mods={mods} onTest={onTestNpc}
        onSave={(next, images) => onSave(withNpcDraft(mods, next, images))} />
      <button type="button" className="btn btn-danger" disabled={deleting} onClick={async () => {
        if (!window.confirm('Xóa NPC ' + npc.name + ' và thiết lập nhiệm vụ gắn với NPC này?')) return;
        setDeleting(true);
        try { await onSave({ ...mods, npcs: mods.npcs.filter((entry) => entry.id !== npc.id) }); }
        finally { setDeleting(false); }
      }}><Trash2 size={16} /> Xóa NPC</button>
    </section>}
  </div>;
}

function OriginalNpcs({ gameDb, mods, onSave, onOpenMap, onOpenStory }: Omit<Props, 'onTestNpc'>) {
  const [story, setStory] = useState<StoryPath>();
  const [loadError, setLoadError] = useState(false);
  const [location, setLocation] = useState('');
  const [query, setQuery] = useState('');
  const [mapId, setMapId] = useState<number>();
  const [selected, setSelected] = useState<number>();

  useEffect(() => {
    let active = true;
    void loadStoryPath().then((value) => { if (active) setStory(value); }, () => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, []);

  if (!story) return <p role="status">{loadError ? 'Không tải được NPC gốc.' : 'Đang đọc danh sách NPC gốc…'}</p>;
  const allRooms = [...story.rooms.values()].sort((a, b) => a.scene - b.scene || a.room.id - b.room.id);
  const mapIds = [...new Set(allRooms.map(({ room }) => room.mapId))].sort((a, b) => a - b);
  const rooms = allRooms.filter(({ room }) => mapId === undefined || room.mapId === mapId);
  const current = rooms.find(({ key }) => key === location) ?? rooms[0];
  if (!current) return <p className="muted">JAR chưa có phòng để tra cứu.</p>;
  const term = query.trim().toLocaleLowerCase('vi');
  const actors = current.room.actors.filter(({ type }) => type === 0).map((actor) => ({
    ...actor, name: current.room.labels[actor.args[3]] || 'Nhân vật #' + actor.id,
  })).filter(({ name, id, spriteId }) => (name + ' #' + id + ' Sprite #' + spriteId).toLocaleLowerCase('vi').includes(term));
  const actor = actors.find(({ id }) => id === selected);

  return <div className="editor-layout native-npc-layout"><section className="studio-card panel editor-browser">
    <div className="studio-toolbar">
      <h2>Nhân vật gốc theo phòng</h2>
      <div className="sheet-actions">
        {gameDb.mapIndex.some(({ id }) => id === current.room.mapId) &&
          <button type="button" className="btn btn-secondary" onClick={() => onOpenMap(current.room.mapId)}>Mở Map #{current.room.mapId}</button>}
        <button type="button" className="btn btn-secondary" onClick={onOpenStory}>Mở Cốt truyện</button>
      </div>
    </div>
    <label className="settings-field">Bản đồ<select value={mapId ?? ''} onChange={(event) => {
      setMapId(event.target.value === '' ? undefined : Number(event.target.value));
      setLocation(''); setSelected(undefined); setQuery('');
    }}>
      <option value="">Tất cả bản đồ</option>
      {mapIds.map((id) => <option key={id} value={id}>Map #{id}{gameDb.chs[384 + id] ? ' · ' + gameDb.chs[384 + id] : ''}</option>)}
    </select></label>
      <label className="settings-field">Phòng JAR<select value={current.key} onChange={(event) => {
        setLocation(event.target.value); setSelected(undefined); setQuery('');
      }}>
        {rooms.map(({ key, scene, room }) => <option key={key} value={key}>{room.name} · Map #{room.mapId} · {scene}/{room.id}</option>)}
      </select></label>
      <label className="settings-field">Tìm trong phòng<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <div className="editor-results">{actors.map((actor) => <button type="button" className="editor-row" key={actor.id}
      aria-pressed={selected === actor.id} onClick={() => setSelected(actor.id)}>
      <strong>{actor.name}</strong><small>#{actor.id} · Sprite #{actor.spriteId} · ({actor.x}, {actor.y}) px</small>
    </button>)}</div>
    {!actors.length && <p className="muted">Không tìm thấy nhân vật trong phòng đã chọn.</p>}
  </section>
    {actor ? <OriginalNpcEditor key={current.key + ':' + actor.id} location={current} actor={actor} story={story}
      gameDb={gameDb} mods={mods} onSave={onSave} />
      : <section className="studio-card panel"><p className="muted">Chọn một NPC trong danh sách để xem và chỉnh hồ sơ.</p></section>}
  </div>;
}
