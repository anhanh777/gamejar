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
  const [cell, setCell] = useState<{ x: number; y: number }>();
  const [selectedTile, setSelectedTile] = useState(0);
  const [terrain, setTerrain] = useState(1);
  const [grid, setGrid] = useState(false);
  const [showCollision, setShowCollision] = useState(false);
  const [showEntities, setShowEntities] = useState(false);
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
  const artLayer = map?.layers.findIndex((entry, index) => index > 0 && entry?.type === 1 && entry.grid) ?? -1;
  const canPlace = Boolean(map && cell && canEnterTile(map, cell.x, cell.y));
  const cellKey = selectedMapId + ':' + cell?.x + ':' + cell?.y;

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
      { showGrid: grid, showCollision });

    if (showEntities) {
      for (const { entries, color } of [
        { entries: mods.portals.filter((entry) => entry.fromMapId === map.id), color: '#9fe5d5bb' },
        { entries: mods.npcs.filter((entry) => entry.mapId === map.id), color: '#ffbc83bb' },
      ]) {
        ctx.fillStyle = color;
        for (const entry of entries) {
          ctx.fillRect(entry.x * size + 2, entry.y * size + 2, size - 4, size - 4);
        }
      }
    }

    if (cell) {
      ctx.strokeStyle = '#fff1ce';
      ctx.lineWidth = 2;
      ctx.strokeRect(cell.x * size + 1, cell.y * size + 1, size - 2, size - 2);
    }
  }, [map, available, grid, showCollision, showEntities, cell, mods.portals, mods.npcs]);

  async function paint(layerIndex: number, value: number) {
    if (!map || !cell || !map.layers[layerIndex]?.grid) return;
    const next = structuredClone(map);
    next.layers[layerIndex].grid![cell.y][cell.x] = value;
    if (!await onUpdateMods({ ...mods, editedMaps: { ...mods.editedMaps, [map.id]: next } })) return;
    setStatus('Đã cập nhật ô (' + cell.x + ', ' + cell.y + ').');
  }

  function selectCell(x: number, y: number) {
    if (!map) return;
    setCell({
      x: Math.min(map.width - 1, Math.max(0, Math.trunc(x))),
      y: Math.min(map.height - 1, Math.max(0, Math.trunc(y))),
    });
    setStatus('');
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
      <section className="map-preview panel" aria-label="Xem trước bản đồ">
        <div className="studio-toolbar">
          <h3>Xem trước bản đồ</h3>
          <div className="map-layer-toggle">
            <button type="button" className="btn btn-icon" aria-label="Lưới tọa độ" title="Lưới tọa độ"
              aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid2X2 size={18} /></button>
            <button type="button" className="btn btn-icon" aria-label="Hiện va chạm" title="Hiện va chạm"
              aria-pressed={showCollision} onClick={() => setShowCollision(!showCollision)}><Waves size={18} /></button>
            <button type="button" className="btn btn-icon" aria-label="Hiện cổng và NPC" title="Hiện cổng và NPC"
              aria-pressed={showEntities} onClick={() => setShowEntities(!showEntities)}><MapPin size={18} /></button>
          </div>
        </div>
        {map ? <div className="canvas-scroll"><canvas ref={canvasRef} className="pixel-canvas"
          aria-label={'Bản đồ ' + map.id + ', ' + map.width + ' nhân ' + map.height + ' ô'}
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            selectCell((event.clientX - bounds.left) / bounds.width * map.width,
              (event.clientY - bounds.top) / bounds.height * map.height);
          }} /></div>
          : <p role="status">{loadError ? 'Không tải được bản đồ.' : 'Đang tải bản đồ…'}</p>}
        {showCollision && <small>Va chạm · Đỏ là vật cản, xanh là nước.</small>}
        {showEntities && <small>Vị trí · Xanh ngọc là cổng, cam là NPC.</small>}
        {map && <div className="map-coordinate-fields">
          <label>Cột<input type="number" min={0} max={map.width - 1} value={cell?.x ?? ''}
            onChange={(event) => selectCell(Number(event.target.value), cell?.y ?? 0)} /></label>
          <label>Hàng<input type="number" min={0} max={map.height - 1} value={cell?.y ?? ''}
            onChange={(event) => selectCell(cell?.x ?? 0, Number(event.target.value))} /></label>
        </div>}
        <div className="studio-toolbar">
          <span className="muted" role="status">{status || (cell ? 'Ô (' + cell.x + ', ' + cell.y + ')' : 'Chọn một ô trên bản đồ.')}</span>
          <button type="button" className="btn btn-primary" disabled={testing || !map}
            onClick={() => void testMap()}><Play size={17} /> Chơi thử bản đồ</button>
        </div>
      </section>

      <section className="map-settings panel" aria-label="Sủng vật hoang dã">
        <h3><PawPrint size={17} /> Sủng vật hoang dã</h3>
        {map && <MapEncounterEditor gameDb={gameDb} mods={mods} map={map} selectedTile={cell}
          onSave={onUpdateMods} onTest={onTestEncounter} />}
      </section>

      <section className="map-settings panel" aria-label="Hình ảnh">
        <h3><Image size={17} /> Hình ảnh</h3>
        {cell && artLayer >= 0 ? <>
          <label>Mã ô hình ảnh<input type="number" min={0} max={(available?.tiles.length ?? 1) - 1} value={selectedTile}
            onChange={(event) => setSelectedTile(Number(event.target.value))} /></label>
          <button type="button" className="btn btn-secondary" disabled={!available?.tiles[selectedTile]}
            onClick={() => void paint(artLayer, selectedTile)}>Áp dụng hình ảnh</button>
        </> : <p className="muted">{artLayer >= 0 ? 'Chọn ô để chỉnh hình ảnh.' : 'Bản đồ chưa có lớp hình ảnh để chỉnh.'}</p>}
      </section>

      <section className="map-settings panel" aria-label="Va chạm">
        <h3><Waves size={17} /> Va chạm</h3>
        {cell && map?.layers[0]?.grid ? <>
          <label>Loại địa hình<select value={terrain} onChange={(event) => setTerrain(Number(event.target.value))}>
            <option value={0}>Lối đi</option><option value={1}>Cản đường</option><option value={2}>Nước</option>
          </select></label>
          <button type="button" className="btn btn-secondary" onClick={() => { setShowCollision(true); void paint(0, terrain); }}>Áp dụng va chạm</button>
        </> : <p className="muted">Chọn ô để chỉnh lối đi, vật cản hoặc nước.</p>}
      </section>

      <section className="map-settings panel" aria-label="Cổng">
        <h3><DoorOpen size={17} /> Cổng <small>{portals.length}</small></h3>
        <div className="map-entity-list">{portals.map((entry) =>
          <button type="button" key={entry.id} aria-pressed={matchesCell(entry)}
            onClick={() => { setShowEntities(true); selectCell(entry.x, entry.y); }}>
            <strong>{entry.label || 'Tới Map #' + entry.toMapId}</strong><small>Ô ({entry.x}, {entry.y})</small>
          </button>)}</div>
        {map && cell && (portal || (!npc && canPlace)) ? (
          <PortalInspector key={portal?.id ?? cellKey} portal={portal} maps={gameDb.mapIndex}
            onSave={async (target) => {
              const entry = { ...target, id: portal?.id ?? 'p-' + Date.now(), fromMapId: selectedMapId, ...cell };
              if (!await onUpdateMods({ ...mods, portals: portal ? mods.portals.map((item) => item.id === portal.id ? entry : item) : [...mods.portals, entry] })) return;
              setShowEntities(true);
              setStatus('Đã lưu cổng.');
            }}
            onDelete={portal ? async () => {
              if (!await onUpdateMods({ ...mods, portals: mods.portals.filter((item) => item.id !== portal.id) })) return;
              setStatus('Đã xóa cổng.');
            } : undefined} />
        ) : <p className="muted">{cell ? 'Cần một ô trống có thể đi qua để đặt cổng.' : 'Chọn cổng để sửa, hoặc chọn một ô để đặt cổng.'}</p>}
      </section>

      <section className="map-settings panel" aria-label="NPC">
        <h3><MapPin size={17} /> NPC <small>{npcs.length}</small></h3>
        <div className="map-entity-list">{npcs.map((entry) =>
          <button type="button" key={entry.id} aria-pressed={matchesCell(entry)}
            onClick={() => { setShowEntities(true); selectCell(entry.x, entry.y); }}>
            <strong>{entry.name}</strong><small>Ô ({entry.x}, {entry.y})</small>
          </button>)}</div>
        {map && cell && (npc || (!portal && canPlace)) ? <>
          <NpcInspector key={npc?.id ?? cellKey}
            initial={npc ?? { id: '', mapId: selectedMapId, ...cell, spriteId: 1, name: '', dialog: 'Xin chào!' }}
            exists={Boolean(npc)} gameDb={gameDb} mods={mods} onSave={saveNpc} onTest={onTestNpc} />
          {npc && <button type="button" className="btn btn-danger" onClick={async () => {
            if (!await onUpdateMods({ ...mods, npcs: mods.npcs.filter((entry) => entry.id !== npc.id) })) return;
            setStatus('Đã xóa NPC.');
          }}>Xóa NPC</button>}
        </> : <p className="muted">{cell ? 'Cần một ô trống có thể đi qua để đặt NPC.' : 'Chọn NPC để sửa, hoặc chọn một ô để đặt NPC.'}</p>}
      </section>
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
