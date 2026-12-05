import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { addStudioQuestExample, loadMap } from '../services/gameData';
import type { StoryPath, StoryRoom } from '../services/storyPath';
import type { StudioImages } from '../services/studioArtwork';
import { withNpcDraft } from '../services/studioNpc';
import { NpcInspector } from './NpcInspector';

interface Props {
  gameDb: GameDatabase;
  mods: StudioModState;
  story: StoryPath;
  npc?: CustomNpc;
  initialMap?: number;
  onSave: (next: StudioModState) => Promise<boolean>;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
  onCreated: (id: string) => void;
}

export function StoryQuestEditor({ gameDb, mods, story, npc, initialMap, onSave, onTestNpc, onCreated }: Props) {
  const [draft, setDraft] = useState<CustomNpc>();
  const [x, setX] = useState('4');
  const [y, setY] = useState('3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locations = useMemo(() => {
    const grouped = new Map<number, StoryRoom[]>();
    for (const room of story.rooms.values()) grouped.set(room.room.mapId, [...grouped.get(room.room.mapId) ?? [], room]);
    return grouped;
  }, [story]);
  const eligible = [...locations.entries()]
    .filter(([id, options]) => options.length === 1 && gameDb.mapIndex.some((map) => map.id === id))
    .sort(([a], [b]) => a - b);
  const [sourceMap, setSourceMap] = useState(() => eligible.some(([id]) => id === initialMap) ? initialMap! : 2);
  const label = (id: number) => locations.get(id)?.map(({ room }) => room.name).join(' / ') || 'Map #' + id;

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

  const current = npc ?? draft;
  return <div className="story-quest-form">
      {!current ? <>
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
        {!mods.npcs.length && <button type="button" className="btn btn-secondary" disabled={busy} onClick={async () => {
          const next = addStudioQuestExample(mods);
          setBusy(true);
          try { if (await onSave(next) && next.npcs[0]) onCreated(next.npcs[0].id); }
          finally { setBusy(false); }
        }}>Thêm nhiệm vụ mẫu</button>}
      </> : <>
        <p className="story-place-label"><MapPin size={16} aria-hidden="true" /> {label(current.mapId)} · Ô ({current.x}, {current.y})</p>
        {current.quest && <ol className="story-quest-steps">
          <li>Nhận từ {current.name}</li>
          <li>Đến {label(current.quest.targetMapId)}</li>
          {current.challenge && <li>Thắng pet của {current.name} khi quay lại</li>}
          {current.quest.requiredPetId !== undefined && <li>Giao {mods.pets.find((pet) => pet.id === current.quest?.requiredPetId)?.name ?? 'pet được yêu cầu'}</li>}
          <li>Quay lại nhận {current.quest.gold} vàng và 1 huy chương{current.quest.petReward && (
            ' cùng ' + (mods.pets.find((pet) => pet.id === current.quest?.petReward?.petId)?.name ?? 'pet thưởng'))}</li>
        </ol>}
        <NpcInspector key={current.id || [current.mapId, current.x, current.y].join(':')} initial={current} exists={Boolean(current.id)}
          gameDb={gameDb} mods={mods} questMaps={eligible.map(([id, [entry]]) => ({ id, name: entry.room.name }))}
          onTest={onTestNpc} onSave={async (npc, images) => {
            if (npc.quest && locations.size && locations.get(npc.quest.targetMapId)?.length !== 1) {
              throw new Error('Chọn bản đồ đích chỉ tương ứng với một phòng trong JAR.');
            }
            const next = withNpcDraft(mods, npc, images);
            if (!await onSave(next)) return false;
            const created = next.npcs[next.npcs.length - 1];
            if (!current.id && created) onCreated(created.id);
            return true;
          }} />
      </>}
      {error && <p role="alert">{error}</p>}
  </div>;
}
