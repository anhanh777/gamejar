import { useEffect, useRef, useState } from 'react';
import { MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { loadStoryPath, type StoryPath } from '../services/storyPath';
import { withNpcDraft } from '../services/studioNpc';
import { imageSource, type StudioImages } from '../services/studioArtwork';
import { editableNpcAppearance, npcFieldKey } from '../services/nativeNpcs';
import { SpritePreview } from './SpritePreview';
import { NpcInspector } from './NpcInspector';
import { OriginalNpcEditor } from './OriginalNpcEditor';
import { NpcPlacement } from './NpcPlacement';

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
    </div>
    {view === 'studio' ? <StudioNpcs gameDb={gameDb} mods={mods} onSave={onSave}
      onOpenMap={onOpenMap} onTestNpc={onTestNpc} /> : <OriginalNpcs gameDb={gameDb} mods={mods} onSave={onSave}
        onOpenMap={onOpenMap} onOpenStory={onOpenStory} />}
  </div>;
}

function StudioNpcs({ gameDb, mods, onSave, onTestNpc, onOpenMap }: Omit<Props, 'onOpenStory'>) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<CustomNpc>();
  const [deleting, setDeleting] = useState(false);
  const formHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { formHeading.current?.focus(); }, [selected, draft]);
  const term = query.trim().toLocaleLowerCase('vi');
  const entries = mods.npcs.filter((npc) =>
    (npc.name + ' Map #' + npc.mapId + ' ' + (npc.quest?.title ?? '')).toLocaleLowerCase('vi').includes(term));
  const npc = creating ? draft : mods.npcs.find(({ id }) => id === selected);

  return <div className="script-editor">
    <section className="studio-card panel" aria-label="Danh sách NPC Studio">
      <div className="studio-toolbar">
        <h2>NPC Studio <small>({mods.npcs.length})</small></h2>
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary" onClick={() => {
            setCreating(true); setDraft(undefined); setSelected(undefined);
          }}><Plus size={17} /> Thêm NPC</button>
          <button type="button" className="btn btn-secondary" onClick={() => onOpenMap(null)}><MapPin size={16} /> Đặt NPC trên map</button>
        </div>
      </div>
      <label className="search-field"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label="Tìm NPC Studio" placeholder="Tên NPC, map hoặc nhiệm vụ"
          value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="manager-card-grid">{entries.map((entry) => <article className="manager-card" data-selected={entry.id === npc?.id} key={entry.id}>
        <div className="manager-card-heading">
          <SpritePreview spriteId={entry.spriteId} imageUrl={imageSource(mods.customAssets, entry.assetId)} size={64} fitArtwork />
          <div><h3>{entry.name}</h3><small>Map #{entry.mapId} · Ô ({entry.x}, {entry.y})</small></div>
        </div>
        {entry.quest && <small>{entry.quest.title}</small>}
        <div className="manager-card-actions">
          <button type="button" className="btn btn-secondary" aria-pressed={entry.id === selected}
            onClick={() => { setCreating(false); setSelected(entry.id); }}><Pencil size={15} /> Sửa</button>
          <button type="button" className="btn btn-danger" disabled={deleting} onClick={async () => {
            if (!window.confirm('Xóa NPC ' + entry.name + ' và nhiệm vụ gắn với NPC này?')) return;
            setDeleting(true);
            try {
              if (await onSave({ ...mods, npcs: mods.npcs.filter(({ id }) => id !== entry.id) }) && selected === entry.id) {
                setSelected(undefined);
              }
            } finally { setDeleting(false); }
          }}><Trash2 size={15} /> Xóa</button>
        </div>
      </article>)}</div>
      {!entries.length && <p className="muted">{mods.npcs.length ? 'Không tìm thấy NPC phù hợp.' : 'Chưa có NPC Studio.'}</p>}
    </section>
    {creating && !npc && <NpcPlacement gameDb={gameDb} mods={mods} onChoose={setDraft} onClose={() => setCreating(false)} />}
    {npc && <section className="studio-card panel" aria-label="Hồ sơ NPC Studio">
      <div className="studio-toolbar">
        <div><h2 ref={formHeading} tabIndex={-1}>{creating ? 'NPC mới' : npc.name}</h2><small>Map #{npc.mapId} · Ô ({npc.x}, {npc.y})</small></div>
        <div className="sheet-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onOpenMap(npc.mapId)}><MapPin size={16} /> Mở Map #{npc.mapId}</button>
          <button type="button" className="btn btn-icon" aria-label="Đóng hồ sơ NPC" onClick={() => {
            setCreating(false); setDraft(undefined); setSelected(undefined);
          }}><X size={16} /></button>
        </div>
      </div>
      <NpcInspector key={npc.id || 'new'} initial={npc} exists={!creating} gameDb={gameDb} mods={mods} onTest={onTestNpc}
        onSave={async (next, images) => {
          const update = withNpcDraft(mods, next, images);
          if (!await onSave(update)) return false;
          if (creating) {
            setCreating(false); setDraft(undefined); setSelected(update.npcs[update.npcs.length - 1]?.id); setQuery('');
          }
          return true;
        }} />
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
  const [limit, setLimit] = useState(24);

  useEffect(() => {
    let active = true;
    void loadStoryPath().then((value) => { if (active) setStory(value); }, () => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, []);

  if (!story) return <p role="status">{loadError ? 'Không tải được NPC gốc.' : 'Đang đọc danh sách NPC gốc…'}</p>;
  const allRooms = [...story.rooms.values()].sort((a, b) => a.scene - b.scene || a.room.id - b.room.id);
  const mapIds = [...new Set(allRooms.map(({ room }) => room.mapId))].sort((a, b) => a - b);
  const rooms = allRooms.filter(({ room }) => mapId === undefined || room.mapId === mapId);
  const current = rooms.find(({ key }) => key === location) ??
    rooms.find(({ room }) => room.actors.some(editableNpcAppearance)) ?? rooms[0];
  if (!current) return <p className="muted">JAR chưa có phòng để tra cứu.</p>;
  const term = query.trim().toLocaleLowerCase('vi');
  const actors = current.room.actors.filter(editableNpcAppearance).map((actor) => ({
    ...actor, name: current.room.labels[actor.args[3]]?.trim() || 'NPC #' + actor.id,
  })).filter(({ name, id, spriteId }) => (name + ' #' + id + ' Sprite #' + spriteId).toLocaleLowerCase('vi').includes(term));
  const actor = actors.find(({ id }) => id === selected);

  const saved = mods.nativeEdits?.[current.path] ?? {};
  return <div className="script-editor native-npc-layout"><section className="studio-card panel">
    <div className="studio-toolbar">
      <h2>NPC gốc theo phòng</h2>
      <div className="sheet-actions">
        {gameDb.mapIndex.some(({ id }) => id === current.room.mapId) &&
          <button type="button" className="btn btn-secondary" onClick={() => onOpenMap(current.room.mapId)}>Mở Map #{current.room.mapId}</button>}
        <button type="button" className="btn btn-secondary" onClick={onOpenStory}>Mở Cốt truyện</button>
      </div>
    </div>
    <div className="manager-filters"><label className="settings-field">Bản đồ<select value={mapId ?? ''} onChange={(event) => {
      setMapId(event.target.value === '' ? undefined : Number(event.target.value));
      setLocation(''); setSelected(undefined); setQuery(''); setLimit(24);
    }}>
      <option value="">Tất cả bản đồ</option>
      {mapIds.map((id) => <option key={id} value={id}>Map #{id}{gameDb.chs[384 + id] ? ' · ' + gameDb.chs[384 + id] : ''}</option>)}
    </select></label>
      <label className="settings-field">Phòng JAR<select value={current.key} onChange={(event) => {
        setLocation(event.target.value); setSelected(undefined); setQuery(''); setLimit(24);
      }}>
        {rooms.map(({ key, scene, room }) => <option key={key} value={key}>{room.name} · Map #{room.mapId} · {scene}/{room.id}</option>)}
      </select></label>
      <label className="settings-field">Tìm trong phòng<input type="search" value={query} onChange={(event) => {
        setQuery(event.target.value); setLimit(24);
      }} /></label></div>
    <div className="manager-card-grid">{actors.slice(0, limit).map((entry) => {
      const sprite = Number(saved[npcFieldKey(current.room.id, entry.id, 'sprite')] ?? entry.spriteId);
      const hidden = saved[npcFieldKey(current.room.id, entry.id, 'hidden')] === 1;
      return <button type="button" key={entry.id} className="manager-card manager-card-select" aria-pressed={selected === entry.id}
        onClick={() => setSelected(entry.id)}>
        <SpritePreview spriteId={sprite} size={64} />
        <span><strong>{entry.name}</strong><small>#{entry.id}{hidden ? ' · Đã ẩn' : ' · Sprite #' + sprite}</small></span>
        <Pencil size={15} aria-hidden="true" />
      </button>;
    })}</div>
    {actors.length > limit && <button type="button" className="btn btn-secondary" onClick={() => setLimit(limit + 24)}>
      Hiện thêm NPC ({actors.length - limit})
    </button>}
    {!actors.length && <p className="muted">Không tìm thấy nhân vật trong phòng đã chọn.</p>}
  </section>
    {actor ? <OriginalNpcEditor key={current.key + ':' + actor.id} location={current} actor={actor} story={story}
      gameDb={gameDb} mods={mods} onSave={onSave} />
      : <section className="studio-card panel"><p className="muted">Chọn một NPC trong danh sách để xem và chỉnh hồ sơ.</p></section>}
  </div>;
}
