import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowRight, DoorOpen, ExternalLink, Repeat2 } from 'lucide-react';
import type { CustomPortal, GameDatabase, GameMap, StudioModState } from '../types/game';
import { loadMap, loadModTiles } from '../services/gameData';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';
import { adjacentMapCells, arrivalCell, loadMapLinkRooms, mapLinkTileError, sameMapCell, type MapCell } from '../services/mapLinks';

type LinkProps = {
  gameDb: GameDatabase;
  mods: StudioModState;
  map: GameMap;
  cell?: MapCell;
  onSelectCell: (cell: MapCell) => void;
  onOpenMap: (mapId: number) => void;
  onSave: (next: StudioModState) => Promise<boolean>;
};

const coordinates = (cell: MapCell) => '(' + cell.x + ', ' + cell.y + ')';
const mapLabel = (db: GameDatabase, id: number) => {
  const name = db.chs[384 + id];
  return 'Map #' + id + (name ? ' · ' + name : '');
};

export function MapPortalEditor({ gameDb, mods, map, cell, onSelectCell, onOpenMap, onSave }: LinkProps) {
  const original = gameDb.originalPortals;
  const links = [
    ...mods.portals.map((portal) => ({ portal, custom: true })),
    ...original.filter((portal) => !mods.portals.some((entry) => entry.fromMapId === portal.fromMapId && sameMapCell(entry, portal)))
      .map((portal) => ({ portal, custom: false })),
  ];
  const outgoing = links.filter(({ portal }) => portal.fromMapId === map.id);
  const incoming = links.filter(({ portal }) => portal.toMapId === map.id && portal.fromMapId !== map.id);
  const selected = outgoing.find(({ portal }) => cell && sameMapCell(portal, cell));
  return <>
    <h3><DoorOpen size={17} /> Nối bản đồ</h3>
    {[{ title: 'Đi từ map này', entries: outgoing, outbound: true },
      { title: 'Đi đến map này', entries: incoming, outbound: false }].map(({ title, entries, outbound }) => <div key={title} className="map-link-group">
      <strong>{title} <small>({entries.length})</small></strong>
      {entries.length > 0 && <div className="map-link-list">
        {entries.map(({ portal, custom }) => {
          const id = outbound ? portal.toMapId : portal.fromMapId;
          return <div className="map-link-row" key={portal.id}>
            <button type="button" className="map-link-select" aria-pressed={cell && sameMapCell(outbound ? portal : arrivalCell(portal), cell)}
              onClick={() => onSelectCell(outbound ? portal : arrivalCell(portal))}>
              {outbound ? <ArrowRight size={15} /> : <ArrowDownLeft size={15} />}
              <span><strong>{mapLabel(gameDb, id)}</strong>
                <small>{coordinates(portal)} → {coordinates(arrivalCell(portal))} · {custom ? portal.label || 'Studio' : 'Gốc'}</small></span>
            </button>
            {id !== map.id && gameDb.mapIndex.some((entry) => entry.id === id) && <button type="button" className="btn btn-icon"
              aria-label={'Mở Map #' + id} title={'Mở Map #' + id} onClick={() => onOpenMap(id)}><ExternalLink size={15} /></button>}
          </div>;
        })}
      </div>}
    </div>)}
    {!cell ? <p className="muted">Chọn một ô trên bản đồ để đặt cổng, hoặc chọn một cổng Studio để sửa.</p>
      : selected && !selected.custom ? <p className="muted">Cổng gốc tại {coordinates(cell)} đi đến {mapLabel(gameDb, selected.portal.toMapId)}.</p>
      : <LinkForm key={coordinates(cell)} gameDb={gameDb} mods={mods} map={map}
        cell={cell} portal={selected?.portal} onSave={onSave} />}
  </>;
}

function LinkForm({ gameDb, mods, map, cell, portal, onSave }:
  Pick<LinkProps, 'gameDb' | 'mods' | 'map' | 'onSave'> & { cell: MapCell; portal?: CustomPortal }) {
  const [rooms, setRooms] = useState<Awaited<ReturnType<typeof loadMapLinkRooms>>>();
  const [roomError, setRoomError] = useState(false);
  const [mapId, setMapId] = useState(portal?.toMapId);
  const [label, setLabel] = useState(portal?.label ?? '');
  const [targetCell, setTargetCell] = useState(portal && arrivalCell(portal));
  const [preview, setPreview] = useState<{ map: GameMap; tiles: Awaited<ReturnType<typeof loadModTiles>>; images: HTMLImageElement[] }>();
  const [previewError, setPreviewError] = useState(false);
  const [returnLink, setReturnLink] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const edited = mapId === undefined ? undefined : mods.editedMaps[mapId];
  const target = preview?.map.id === mapId ? preview : undefined;
  const targets = gameDb.mapIndex.filter(({ id }) => id === portal?.toMapId || rooms?.get(id)?.length === 1);

  useEffect(() => {
    let active = true;
    void loadMapLinkRooms().then((value) => { if (active) setRooms(value); }, () => { if (active) setRoomError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (mapId === undefined) return;
    let active = true;
    setPreviewError(false);
    async function load(id: number) {
      const map = edited ?? await loadMap(id);
      const [tiles, images] = await Promise.all([
        loadModTiles(map.tilesetId), loadTilesetImages(gameDb.modInfo[map.tilesetId] ?? []),
      ]);
      if (active) setPreview({ map, tiles, images });
    }
    void load(mapId).catch(() => { if (active) setPreviewError(true); });
    return () => { active = false; };
  }, [mapId, edited, gameDb.modInfo]);

  const usedCells = (id: number, reserveArrivals: boolean) => [
    ...mods.npcs.filter((entry) => entry.mapId === id),
    ...[...gameDb.originalPortals, ...mods.portals].filter((entry) => entry.id !== portal?.id)
      .flatMap((entry) => [
        ...(entry.fromMapId === id ? [entry] : []),
        ...(reserveArrivals && entry.toMapId === id ? [arrivalCell(entry)] : []),
      ]),
  ];
  const sourceUsed = usedCells(map.id, true);
  const sourceError = rooms && mapLinkTileError(map, cell, rooms.get(map.id), sourceUsed);
  const targetUsed = target ? usedCells(target.map.id, false) : [];
  const targetError = rooms && target && targetCell
    ? mapLinkTileError(target.map, targetCell, rooms.get(target.map.id), targetUsed)
      ?? (target.map.id === map.id && sameMapCell(cell, targetCell) ? 'Chọn điểm đáp khác ô đặt cổng.' : undefined)
    : undefined;
  const returnSource = returnLink && target && targetCell && adjacentMapCells(targetCell).find((candidate) =>
    !mapLinkTileError(target.map, candidate, rooms?.get(target.map.id), usedCells(target.map.id, true)));
  const returnTarget = returnLink && adjacentMapCells(cell).find((candidate) =>
    !mapLinkTileError(map, candidate, rooms?.get(map.id), usedCells(map.id, false)));
  const valid = target && targetCell && !sourceError && !targetError && rooms
    && (!returnLink || returnSource && returnTarget);

  useEffect(() => {
    if (!canvas.current || !target) return;
    const element = canvas.current;
    const context = element.getContext('2d');
    if (!context) return;
    const size = target.map.tileSize || 16;
    element.width = target.map.width * size;
    element.height = target.map.height * size;
    renderMapToCanvas(context, target.map, target.tiles, target.images, 0, 0, element.width, element.height, { showGrid: true, showCollision: true });
    for (const [point, color] of [[targetCell, '#ffe6a8'], [returnSource || undefined, '#94cdba']] as const) {
      if (!point) continue;
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(point.x * size + 1, point.y * size + 1, size - 2, size - 2);
    }
  }, [target, targetCell, returnSource]);

  async function submit() {
    if (!valid || !target || !targetCell || saving) return;
    setSaving(true);
    setStatus('');
    try {
      const entry: CustomPortal = {
        id: portal?.id ?? 'p-' + crypto.randomUUID(), fromMapId: map.id, ...cell, toMapId: target.map.id,
        toX: targetCell.x, toY: targetCell.y, label: label.trim() || 'Tới Map #' + target.map.id,
      };
      const portals = portal ? mods.portals.map((current) => current.id === portal.id ? entry : current) : [...mods.portals, entry];
      if (returnSource && returnTarget) portals.push({ id: 'p-' + crypto.randomUUID(), fromMapId: target.map.id,
        ...returnSource, toMapId: map.id, toX: returnTarget.x, toY: returnTarget.y, label: 'Về Map #' + map.id });
      if (await onSave({ ...mods, portals })) setStatus(returnLink ? 'Đã lưu cổng đi và cổng quay về.' : 'Đã lưu kết nối.');
      setReturnLink(false);
    } finally {
      setSaving(false);
    }
  }

  return <form className="inspector-form map-link-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <strong>Điểm đi · {coordinates(cell)}</strong>
    {!rooms && !roomError && <small role="status">Đang đọc dữ liệu phòng trong JAR…</small>}
    <fieldset disabled={saving || !rooms || Boolean(sourceError)} className="map-link-fields">
      <label>Tên cổng<input value={label} onChange={(event) => setLabel(event.target.value)} /></label>
      <label>Bản đồ đích<select value={mapId ?? ''} onChange={(event) => {
        setMapId(event.target.value === '' ? undefined : Number(event.target.value));
        setTargetCell(undefined); setPreview(undefined); setReturnLink(false); setStatus('');
      }}>
        <option value="">Chọn bản đồ đích</option>
        {targets.map(({ id }) => <option value={id} key={id}>{mapLabel(gameDb, id)}</option>)}
      </select></label>
      {mapId !== undefined && (target ? <>
        <div className="map-link-preview"><canvas ref={canvas} className="pixel-canvas" aria-label="Chọn điểm đáp trên bản đồ đích"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setTargetCell({
              x: Math.max(0, Math.min(target.map.width - 1, Math.floor((event.clientX - rect.left) * target.map.width / rect.width))),
              y: Math.max(0, Math.min(target.map.height - 1, Math.floor((event.clientY - rect.top) * target.map.height / rect.height))),
            });
            setStatus('');
          }} /></div>
        <small>Bấm ô trên map đích hoặc nhập tọa độ điểm đáp.</small>
        <div className="editor-fields">
          <label>Cột đích<input type="number" min={0} max={target.map.width - 1} value={Number.isFinite(targetCell?.x) ? targetCell?.x : ''}
            onChange={(event) => { setTargetCell({ x: event.target.valueAsNumber, y: targetCell?.y ?? 0 }); setStatus(''); }} /></label>
          <label>Hàng đích<input type="number" min={0} max={target.map.height - 1} value={Number.isFinite(targetCell?.y) ? targetCell?.y : ''}
            onChange={(event) => { setTargetCell({ x: targetCell?.x ?? 0, y: event.target.valueAsNumber }); setStatus(''); }} /></label>
        </div>
        {!portal && target.map.id !== map.id && <label className="map-link-return"><input type="checkbox" checked={returnLink}
          disabled={!targetCell || Boolean(targetError)} onChange={(event) => setReturnLink(event.target.checked)} />
          <Repeat2 size={16} /> Tạo thêm cổng quay về</label>}
        {returnLink && <small>{returnSource && returnTarget
          ? 'Cổng quay về · ' + coordinates(returnSource) + ' → ' + coordinates(returnTarget)
          : 'Hai đầu cần có ô đất trống liền kề để tạo cổng quay về.'}</small>}
      </> : <p role="status">{previewError ? 'Không tải được bản đồ đích.' : 'Đang tải bản đồ đích…'}</p>)}
      <button type="submit" className="btn btn-primary" disabled={!valid}>{portal ? 'Lưu kết nối' : 'Nối bản đồ'}</button>
    </fieldset>
    {portal && <button type="button" className="btn btn-danger" disabled={saving} onClick={async () => {
      setSaving(true);
      try {
        if (await onSave({ ...mods, portals: mods.portals.filter((entry) => entry.id !== portal.id) })) {
          setMapId(undefined); setTargetCell(undefined); setLabel(''); setPreview(undefined); setStatus('Đã xóa cổng Studio.');
        }
      }
      finally { setSaving(false); }
    }}>Xóa cổng Studio</button>}
    {(roomError || sourceError || targetError || status) && <small role="status">
      {roomError ? 'Không đọc được dữ liệu phòng trong JAR.' : sourceError || targetError || status}
    </small>}
  </form>;
}
