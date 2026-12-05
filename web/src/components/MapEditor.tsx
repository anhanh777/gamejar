import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, DoorOpen, Grid2X2, Image, MapPin, PawPrint, Play, Waves } from 'lucide-react';
import { CustomNpc, CustomPortal, GameDatabase, GameMap, StudioModState, TileDef } from '../types/game';
import { loadMap, loadModTiles } from '../services/gameData';
import { canEnterTile } from '../services/gameplay';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';
import { NpcInspector } from './NpcInspector';
import { withNpcDraft } from '../services/studioNpc';
import type { StudioImages } from '../services/studioArtwork';
import { MapEncounterEditor } from './MapEncounterEditor';
import { MapGallery } from './MapGallery';

type Layer = 'image' | 'collision' | 'portals' | 'npcs' | 'encounters';
const LAYERS = [
  { id: 'image', label: 'Hình ảnh', icon: Image },
  { id: 'collision', label: 'Va chạm', icon: Waves },
  { id: 'portals', label: 'Cổng', icon: DoorOpen },
  { id: 'npcs', label: 'NPC', icon: MapPin },
  { id: 'encounters', label: 'Sủng vật hoang dã', icon: PawPrint },
] as const;

interface MapEditorProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  onUpdateMods: (next: StudioModState) => Promise<boolean>;
  selectedMapId: number | null;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
  onSelectMap: (id: number | null) => void;
  onTestMap: (id: number) => Promise<void>;
  onTestEncounter: React.ComponentProps<typeof MapEncounterEditor>['onTest'];
}

export function MapEditor(props: MapEditorProps) {
  const { gameDb, mods, selectedMapId, onSelectMap } = props;
  const [query, setQuery] = useState('');
  const [lastMapId, setLastMapId] = useState<number | null>(null);

  if (selectedMapId === null) {
    return <MapGallery gameDb={gameDb} editedMaps={mods.editedMaps} query={query} onQuery={setQuery}
      focusMapId={lastMapId} onOpen={(id) => { setLastMapId(id); onSelectMap(id); }} />;
  }

  return <MapDetails key={selectedMapId} {...props} selectedMapId={selectedMapId}
    onBack={() => { setLastMapId(selectedMapId); onSelectMap(null); }} />;
}

function MapDetails({ gameDb, mods, onUpdateMods, selectedMapId, onBack, onTestMap, onTestNpc, onTestEncounter }:
  Omit<MapEditorProps, 'selectedMapId' | 'onSelectMap'> & { selectedMapId: number; onBack: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [assets, setAssets] = useState<{ mapId: number; layout: GameMap; tiles: TileDef[]; images: HTMLImageElement[] }>();
  const [layer, setLayer] = useState<Layer>('image');
  const [cell, setCell] = useState<{ x: number; y: number }>();
  const [selectedTile, setSelectedTile] = useState(0);
  const [terrain, setTerrain] = useState(1);
  const [grid, setGrid] = useState(false);
  const [status, setStatus] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [testing, setTesting] = useState(false);
  const available = assets?.mapId === selectedMapId ? assets : undefined;
  const map = available && (mods.editedMaps[selectedMapId] ?? available.layout);
  const portals = mods.portals.filter((p) => p.fromMapId === selectedMapId);
  const npcs = mods.npcs.filter((n) => n.mapId === selectedMapId);
  const matchesCell = (entry: { x: number; y: number }) => Boolean(cell && entry.x === cell.x && entry.y === cell.y);
  const portal = portals.find(matchesCell);
  const npc = npcs.find(matchesCell);
  const summary = gameDb.mapIndex.find((entry) => entry.id === selectedMapId);

  useEffect(() => { headingRef.current?.focus(); }, []);

  useEffect(() => {
    let current = true;
    setLoadError(false);
    async function load() {
      const layout = await loadMap(selectedMapId);
      const tilesetId = mods.editedMaps[selectedMapId]?.tilesetId ?? layout.tilesetId;
      const [tiles, images] = await Promise.all([
        loadModTiles(tilesetId), loadTilesetImages(gameDb.modInfo[tilesetId] ?? []),
      ]);
      if (current) setAssets({ mapId: selectedMapId, layout, tiles, images });
    }
    void load().catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [selectedMapId, gameDb.modInfo, mods.editedMaps[selectedMapId]?.tilesetId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !available) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = map.tileSize || 16;
    canvas.width = map.width * size;
    canvas.height = map.height * size;
    renderMapToCanvas(ctx, map, available.tiles, available.images, 0, 0, canvas.width, canvas.height,
      { showGrid: grid, showCollision: layer === 'collision' });

    if (layer === 'portals' || layer === 'npcs') {
      const entries = layer === 'portals' ? mods.portals.filter((entry) => entry.fromMapId === map.id)
        : mods.npcs.filter((entry) => entry.mapId === map.id);
      for (const entry of entries) {
        ctx.fillStyle = layer === 'portals' ? '#9fe5d5bb' : '#ffbc83bb';
        ctx.fillRect(entry.x * size + 2, entry.y * size + 2, size - 4, size - 4);
      }
    }

    if (cell) {
      ctx.strokeStyle = '#fff1ce';
      ctx.lineWidth = 2;
      ctx.strokeRect(cell.x * size + 1, cell.y * size + 1, size - 2, size - 2);
    }
  }, [map, available, grid, layer, cell, mods.portals, mods.npcs]);

  async function paint() {
    if (!map || !cell || !available) return;
    const layerIndex = layer === 'collision' ? 0 : map.layers.findIndex((entry) => entry?.type === 1 && entry.grid);
    const value = layer === 'collision' ? terrain : selectedTile;
    if (!map.layers[layerIndex]?.grid || (layer === 'image' && !available.tiles[value])) return;
    const next = structuredClone(map);
    next.layers[layerIndex].grid![cell.y][cell.x] = value;
    if (!await onUpdateMods({ ...mods, editedMaps: { ...mods.editedMaps, [map.id]: next } })) return;
    setStatus('Đã cập nhật ô (' + cell.x + ', ' + cell.y + ').');
  }

  async function saveNpc(next: CustomNpc, images: StudioImages) {
    if (!await onUpdateMods(withNpcDraft(mods, next, images))) return false;
    setStatus(next.id ? 'Đã lưu NPC.' : 'Đã đặt NPC.');
    return true;
  }

  async function testMap() {
    setTesting(true);
    try {
      await onTestMap(selectedMapId);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không mở được bản đồ thử.');
    } finally {
      setTesting(false);
    }
  }

  return <>
    <header className="studio-toolbar map-detail-header">
      <div>
        <h2 ref={headingRef} tabIndex={-1}>Map #{selectedMapId}</h2>
        {(map ?? summary) && <span className="muted">{(map ?? summary)?.width} × {(map ?? summary)?.height} ô</span>}
      </div>
      <button type="button" className="btn btn-secondary" onClick={onBack}><ArrowLeft size={17} /> Danh sách bản đồ</button>
    </header>
    <div className="map-studio">
    <aside className="map-tools panel" aria-label="Lớp chỉnh sửa">
      {LAYERS.map(({ id, label, icon: Icon }) => <button key={id} type="button" className="btn btn-secondary"
        aria-pressed={layer === id} onClick={() => setLayer(id)}><Icon size={16} /> {label}</button>)}
      {layer === 'npcs' && <div className="map-entity-list">{npcs.map((entry) =>
        <button key={entry.id} aria-pressed={matchesCell(entry)} onClick={() => setCell({ x: entry.x, y: entry.y })}>{entry.name}</button>)}</div>}
      {layer === 'portals' && <div className="map-entity-list">{portals.map((entry) =>
        <button key={entry.id} aria-pressed={matchesCell(entry)} onClick={() => setCell({ x: entry.x, y: entry.y })}>{entry.label}</button>)}</div>}
    </aside>

    <section className="map-preview panel" aria-label="Xem trước bản đồ">
      <div className="studio-toolbar">
        <h3>Xem trước bản đồ</h3>
        <button className="btn btn-icon" aria-label="Lưới tọa độ" aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid2X2 size={18} /></button>
      </div>
      {map ? <div className="canvas-scroll"><canvas ref={canvasRef} className="pixel-canvas"
        aria-label={'Bản đồ ' + map.id + ', ' + map.width + ' nhân ' + map.height + ' ô'}
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          setCell({
            x: Math.min(map.width - 1, Math.max(0, Math.floor((event.clientX - bounds.left) / bounds.width * map.width))),
            y: Math.min(map.height - 1, Math.max(0, Math.floor((event.clientY - bounds.top) / bounds.height * map.height))),
          });
          setStatus('');
        }} /></div>
        : <p role="status">{loadError ? 'Không tải được bản đồ.' : 'Đang tải bản đồ…'}</p>}
      {layer === 'collision' && <p className="muted">Đỏ: vật cản · Xanh: nước cần mở khóa</p>}
      <div className="studio-toolbar">
        <span className="muted">{status || (cell ? 'Ô (' + cell.x + ', ' + cell.y + ')' : 'Chọn một ô trên bản đồ.')}</span>
        <button className="btn btn-primary" disabled={testing || !map} onClick={() => void testMap()}><Play size={17} /> Chơi thử bản đồ</button>
      </div>
    </section>

    <aside className="map-inspector panel" aria-label="Thuộc tính bản đồ">
      {layer !== 'encounters' && <h2>Thuộc tính</h2>}
      {map && layer === 'encounters' && <MapEncounterEditor key={map.id} gameDb={gameDb} mods={mods}
        map={map} selectedTile={cell} onSave={onUpdateMods} onTest={onTestEncounter} />}
      {map && <div className="editor-fields">
        <label>Cột<input type="number" min={0} max={map.width - 1} value={cell?.x ?? ''}
          onChange={(event) => setCell({ x: Math.min(map.width - 1, Math.max(0, Math.trunc(Number(event.target.value)))), y: cell?.y ?? 0 })} /></label>
        <label>Hàng<input type="number" min={0} max={map.height - 1} value={cell?.y ?? ''}
          onChange={(event) => setCell({ x: cell?.x ?? 0, y: Math.min(map.height - 1, Math.max(0, Math.trunc(Number(event.target.value)))) })} /></label>
      </div>}
      {map && cell && (layer === 'image' || layer === 'collision') && <>
        {layer === 'image' ? <label>Mã ô hình ảnh<input type="number" min={0} max={(available?.tiles.length ?? 1) - 1} value={selectedTile}
          onChange={(event) => setSelectedTile(Number(event.target.value))} /></label>
          : <label>Loại địa hình<select value={terrain} onChange={(event) => setTerrain(Number(event.target.value))}>
            <option value={0}>Lối đi</option><option value={1}>Cản đường</option><option value={2}>Nước</option>
          </select></label>}
        <button className="btn btn-primary" onClick={paint}>Áp dụng vào ô</button>
      </>}
      {map && cell && layer === 'portals' && (portal || (!npc && canEnterTile(map, cell.x, cell.y)) ? (
        <PortalInspector key={portal?.id ?? selectedMapId + ':' + cell.x + ':' + cell.y} portal={portal} maps={gameDb.mapIndex}
          onSave={async (target) => {
            const entry = { ...target, id: portal?.id ?? 'p-' + Date.now(), fromMapId: selectedMapId, ...cell };
            if (!await onUpdateMods({ ...mods, portals: portal ? mods.portals.map((item) => item.id === portal.id ? entry : item) : [...mods.portals, entry] })) return;
            setStatus('Đã lưu cổng.');
          }}
          onDelete={portal ? async () => {
            if (!await onUpdateMods({ ...mods, portals: mods.portals.filter((item) => item.id !== portal.id) })) return;
            setStatus('Đã xóa cổng.');
          } : undefined} />
      ) : <p className="muted">Cần một ô trống có thể đi qua để đặt cổng.</p>)}
      {map && cell && layer === 'npcs' && (npc || (!portal && canEnterTile(map, cell.x, cell.y)) ? (
        <>
          <NpcInspector key={npc?.id ?? selectedMapId + ':' + cell.x + ':' + cell.y}
            initial={npc ?? { id: '', mapId: selectedMapId, ...cell, spriteId: 1, name: '', dialog: 'Xin chào!' }}
            exists={Boolean(npc)} gameDb={gameDb} mods={mods} onSave={saveNpc} onTest={onTestNpc} />
          {npc && <button className="btn btn-danger" onClick={async () => {
            if (!await onUpdateMods({ ...mods, npcs: mods.npcs.filter((entry) => entry.id !== npc.id) })) return;
            setStatus('Đã xóa NPC.');
          }}>Xóa NPC</button>}
        </>
      ) : <p className="muted">Cần một ô trống có thể đi qua để đặt NPC.</p>)}
    </aside>
    </div>
  </>;
}

function PortalInspector({ portal, maps, onSave, onDelete }: {
  portal?: CustomPortal;
  maps: GameDatabase['mapIndex'];
  onSave: (target: Pick<CustomPortal, 'label' | 'toMapId' | 'toX' | 'toY'>) => void;
  onDelete?: () => void;
}) {
  const [mapId, setMapId] = useState(portal?.toMapId ?? maps[1]?.id ?? maps[0]?.id ?? 0);
  const [x, setX] = useState(portal?.toX ?? 5);
  const [y, setY] = useState(portal?.toY ?? 5);
  const [label, setLabel] = useState(portal?.label ?? '');
  const target = maps.find((entry) => entry.id === mapId);

  return <form className="inspector-form" onSubmit={(event) => {
    event.preventDefault();
    onSave({ toMapId: mapId, toX: x, toY: y, label: label.trim() || 'Tới Map #' + mapId });
  }}>
    <label>Tên cổng<input value={label} onChange={(event) => setLabel(event.target.value)} /></label>
    <label>Bản đồ đích<select value={mapId} onChange={(event) => {
      const next = maps.find((entry) => entry.id === Number(event.target.value));
      if (!next) return;
      setMapId(next.id); setX(Math.min(x, next.width - 1)); setY(Math.min(y, next.height - 1));
    }}>{maps.map((entry) => <option key={entry.id} value={entry.id}>Map #{entry.id}</option>)}</select></label>
    <div className="editor-fields">
      <label>Cột đích<input type="number" min={0} max={(target?.width ?? 1) - 1} value={x} onChange={(event) => setX(Number(event.target.value))} /></label>
      <label>Hàng đích<input type="number" min={0} max={(target?.height ?? 1) - 1} value={y} onChange={(event) => setY(Number(event.target.value))} /></label>
    </div>
    <button className="btn btn-primary" type="submit">{portal ? 'Lưu cổng' : 'Đặt cổng tại ô này'}</button>
    {onDelete && <button className="btn btn-danger" type="button" onClick={onDelete}>Xóa cổng</button>}
  </form>;
}
