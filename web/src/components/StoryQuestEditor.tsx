import { useEffect, useMemo, useState } from 'react';
import { Flag, MapPin, Plus } from 'lucide-react';
import type { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { addStudioQuestExample, loadMap } from '../services/gameData';
import { loadStoryPath, type StoryRoom } from '../services/storyPath';
import type { StudioImages } from '../services/studioArtwork';
import { withNpcDraft } from '../services/studioNpc';
import { NpcInspector } from './NpcInspector';

interface Props {
  gameDb: GameDatabase;
  mods: StudioModState;
  onSave: (next: StudioModState) => Promise<boolean>;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
}

export function StoryQuestEditor({ gameDb, mods, onSave, onTestNpc }: Props) {
  const [rooms, setRooms] = useState<StoryRoom[]>([]);
  const [selectedId, setSelectedId] = useState(mods.npcs[0]?.id);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<CustomNpc>();
  const [sourceMap, setSourceMap] = useState(2);
  const [x, setX] = useState('4');
  const [y, setY] = useState('3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locations = useMemo(() => {
    const grouped = new Map<number, StoryRoom[]>();
    for (const room of rooms) grouped.set(room.room.mapId, [...grouped.get(room.room.mapId) ?? [], room]);
    return grouped;
  }, [rooms]);
  const eligible = [...locations.entries()]
    .filter(([id, options]) => options.length === 1 && gameDb.mapIndex.some((map) => map.id === id))
    .sort(([a], [b]) => a - b);
  const label = (id: number) => locations.get(id)?.map(({ room }) => room.name).join(' / ') || 'Map #' + id;

  useEffect(() => {
    let active = true;
    loadStoryPath().then((story) => { if (active) setRooms([...story.rooms.values()]); })
      .catch(() => { if (active) setError('Không tải được danh sách phòng JAR để đặt NPC.'); });
    return () => { active = false; };
  }, []);

  async function createDraft() {
    const px = Number(x), py = Number(y);
    if (!x.trim() || !y.trim() || !Number.isInteger(px) || !Number.isInteger(py) || px < 0 || py < 0) {
      setError('Nhập cột và hàng là số nguyên từ 0 trở lên.');
      return;
    }
    const room = locations.get(sourceMap)?.[0]?.room;
    const other = eligible.find(([id]) => id === 5 && id !== sourceMap)?.[0] ?? eligible.find(([id]) => id !== sourceMap)?.[0];
    if (!room || other === undefined) return;
    setBusy(true);
    try {
      const map = mods.editedMaps[sourceMap] ?? await loadMap(sourceMap);
      if (map.layers[0]?.grid?.[py]?.[px] !== 0) throw new Error('Chọn một ô đi được trên bản đồ.');
      if (room.actors.some((actor) => Math.floor(actor.x / map.tileSize) === px && Math.floor(actor.y / map.tileSize) === py) ||
        mods.npcs.some((npc) => npc.mapId === sourceMap && npc.x === px && npc.y === py) ||
        mods.portals.some((portal) => portal.fromMapId === sourceMap && portal.x === px && portal.y === py ||
          portal.toMapId === sourceMap && portal.toX === px && portal.toY === py)) {
        throw new Error('Ô này đã có NPC, cổng hoặc đối tượng gốc.');
      }
      setDraft({ id: '', name: 'Người giao nhiệm vụ', mapId: sourceMap, x: px, y: py, spriteId: 66, dialog: '',
        quest: { title: 'Nhiệm vụ mới', targetMapId: other, gold: 100 } });
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không đặt được NPC trên bản đồ.');
    } finally {
      setBusy(false);
    }
  }

  const current = adding ? draft : mods.npcs.find(({ id }) => id === selectedId) ?? mods.npcs[0];
  return <div className="story-layout">
    <aside className="panel studio-card story-sidebar">
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { setAdding(true); setDraft(undefined); setError(''); }}>
        <Plus size={17} /> Thêm nhiệm vụ
      </button>
      {!mods.npcs.length && !adding && <button type="button" className="btn btn-secondary"
        onClick={() => void onSave(addStudioQuestExample(mods))}>Thêm nhiệm vụ mẫu</button>}
      <div className="editor-results">
        {mods.npcs.map((npc) => <button key={npc.id} type="button" className="editor-row" aria-pressed={npc.id === current?.id}
          disabled={busy} onClick={() => { setSelectedId(npc.id); setAdding(false); setError(''); }}>
          <strong>{npc.quest?.title || npc.name}</strong><small>{npc.name} · {label(npc.mapId)}</small>
        </button>)}
        {!mods.npcs.length && <p className="muted">Chưa có nhiệm vụ tự tạo.</p>}
      </div>
    </aside>
    <section className="panel studio-card story-detail">
      {adding && !draft ? <>
        <h2>Đặt NPC giao nhiệm vụ</h2>
        <form className="inspector-form" onSubmit={(event) => { event.preventDefault(); void createDraft(); }}>
          <label>Bản đồ đặt NPC
            <select value={sourceMap} disabled={busy} onChange={(event) => setSourceMap(Number(event.target.value))}>
              {eligible.map(([id, [entry]]) => <option key={id} value={id}>{entry.room.name} · Map #{id}</option>)}
            </select>
          </label>
          <div className="story-coordinates">
            <label>Cột<input type="number" min={0} required value={x} disabled={busy} onChange={(event) => setX(event.target.value)} /></label>
            <label>Hàng<input type="number" min={0} required value={y} disabled={busy} onChange={(event) => setY(event.target.value)} /></label>
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy || !eligible.length}>Tiếp tục</button>
        </form>
      </> : current ? <>
        <h2>{current.quest?.title || current.name}</h2>
        <p className="story-place-label"><MapPin size={16} aria-hidden="true" /> {label(current.mapId)} · Ô ({current.x}, {current.y})</p>
        {current.quest && <ol className="story-quest-steps">
          <li>Nhận từ {current.name}</li>
          <li>Đến {label(current.quest.targetMapId)}</li>
          <li>Quay lại nhận {current.quest.gold} vàng và 1 huy chương</li>
        </ol>}
        <NpcInspector key={current.id || [current.mapId, current.x, current.y].join(':')} initial={current} exists={Boolean(current.id)}
          gameDb={gameDb} mods={mods} questMaps={rooms.length ? eligible.map(([id, [entry]]) => ({ id, name: entry.room.name })) : undefined}
          onTest={onTestNpc} onSave={async (npc, images) => {
            if (npc.quest && locations.size && locations.get(npc.quest.targetMapId)?.length !== 1) {
              throw new Error('Chọn bản đồ đích chỉ tương ứng với một phòng trong JAR.');
            }
            const next = withNpcDraft(mods, npc, images);
            if (!await onSave(next)) return false;
            if (adding) {
              setSelectedId(next.npcs[next.npcs.length - 1]?.id);
              setDraft(undefined);
              setAdding(false);
            }
            return true;
          }} />
      </> : <>
        <h2><Flag size={18} aria-hidden="true" /> Nhiệm vụ tự tạo</h2>
        <p>Nhiệm vụ đi–về gồm NPC giao việc, bản đồ cần đến và phần thưởng khi quay lại.</p>
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
  </div>;
}
