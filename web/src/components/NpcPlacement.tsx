import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { loadMap } from '../services/gameData';
import { arrivalCell, mapLinkTileError } from '../services/mapLinks';
import { npcFieldKey } from '../services/nativeNpcs';
import { loadStoryPath, type StoryPath } from '../services/storyPath';

export function NpcPlacement({ gameDb, mods, onChoose, onClose }: {
  gameDb: GameDatabase;
  mods: StudioModState;
  onChoose: (npc: CustomNpc) => void;
  onClose: () => void;
}) {
  const [story, setStory] = useState<StoryPath>();
  const [mapId, setMapId] = useState<number>();
  const [x, setX] = useState('4');
  const [y, setY] = useState('3');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    let active = true;
    void loadStoryPath().then((value) => { if (active) setStory(value); },
      () => { if (active) setStatus('Không tải được phòng gốc để kiểm tra ô đặt NPC.'); });
    return () => { active = false; };
  }, []);

  const rooms = [...story?.rooms.values() ?? []];
  const mapCounts = new Map<number, number>();
  for (const { room } of rooms) mapCounts.set(room.mapId, (mapCounts.get(room.mapId) ?? 0) + 1);
  const maps = gameDb.mapIndex.filter(({ id }) => mapCounts.get(id) === 1);
  const selected = maps.find(({ id }) => id === mapId) ?? maps.find(({ id }) => id === 2) ?? maps[0];
  const location = rooms.find(({ room }) => room.mapId === selected?.id);

  async function place() {
    if (!selected || !location || busy) return;
    const cell = { x: Number(x), y: Number(y) };
    if (!x || !y) return setStatus('Nhập cột và hàng của ô đặt NPC.');
    setBusy(true);
    try {
      const map = mods.editedMaps[selected.id] ?? await loadMap(selected.id);
      const saved = mods.nativeEdits?.[location.path] ?? {};
      const room = { ...location.room, actors: location.room.actors.map((actor) => ({
        ...actor,
        x: Number(saved[npcFieldKey(location.room.id, actor.id, 'x')] ?? actor.x),
        y: Number(saved[npcFieldKey(location.room.id, actor.id, 'y')] ?? actor.y),
      })) };
      const occupied = [
        ...mods.npcs.filter(({ mapId }) => mapId === selected.id),
        ...[...mods.portals, ...gameDb.originalPortals].flatMap((portal) => [
          ...(portal.fromMapId === selected.id ? [portal] : []),
          ...(portal.toMapId === selected.id ? [arrivalCell(portal)] : []),
        ]),
      ];
      const error = mapLinkTileError(map, cell, [room], occupied);
      if (error) return setStatus(error);
      onChoose({ id: '', name: '', dialog: 'Xin chào!', spriteId: 66, mapId: map.id, ...cell });
    } catch {
      setStatus('Không tải được bản đồ để kiểm tra vị trí.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="studio-card panel manager-form" aria-label="Thêm NPC Studio" onSubmit={(event) => {
    event.preventDefault(); void place();
  }}>
    <div className="studio-toolbar"><h2 ref={heading} tabIndex={-1}>Chọn vị trí NPC mới</h2>
      <button type="button" className="btn btn-icon" aria-label="Đóng phần thêm NPC" disabled={busy} onClick={onClose}><X size={16} /></button>
    </div>
    <label className="settings-field">Bản đồ đặt NPC<select value={selected?.id ?? ''} disabled={busy || !selected}
      onChange={(event) => { setMapId(Number(event.target.value)); setStatus(''); }}>
      {!selected && <option value="">Đang tải bản đồ…</option>}
      {maps.map(({ id }) => <option key={id} value={id}>Map #{id} · {gameDb.chs[384 + id]}</option>)}
    </select></label>
    <div className="editor-fields">
      <label className="settings-field">Cột đặt NPC<input type="number" min={0} max={(selected?.width ?? 1) - 1} value={x} required disabled={busy}
        onChange={(event) => { setX(event.target.value); setStatus(''); }} /></label>
      <label className="settings-field">Hàng đặt NPC<input type="number" min={0} max={(selected?.height ?? 1) - 1} value={y} required disabled={busy}
        onChange={(event) => { setY(event.target.value); setStatus(''); }} /></label>
    </div>
    <button type="submit" className="btn btn-primary" disabled={busy || !selected}><ArrowRight size={16} /> Tiếp tục chỉnh NPC</button>
    {status && <p role="status">{status}</p>}
  </form>;
}
