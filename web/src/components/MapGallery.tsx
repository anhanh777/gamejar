import { useEffect, useRef, useState } from 'react';
import { Map as MapIcon, Search } from 'lucide-react';
import type { GameDatabase, GameMap, StudioModState } from '../types/game';
import { loadMap, loadModTiles } from '../services/gameData';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';

interface MapGalleryProps {
  gameDb: GameDatabase;
  editedMaps: StudioModState['editedMaps'];
  query: string;
  onQuery: (value: string) => void;
  focusMapId: number | null;
  onOpen: (mapId: number) => void;
}

function normalizeSearch(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
}

export function MapGallery({ gameDb, editedMaps, query, onQuery, focusMapId, onOpen }: MapGalleryProps) {
  const lastCard = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const roomsByMap = new Map<number, string[]>();
  for (const room of gameDb.encounterRooms ?? []) {
    const names = roomsByMap.get(room.mapId) ?? [];
    names.push(room.name);
    roomsByMap.set(room.mapId, names);
  }
  const term = normalizeSearch(query);
  const entries = gameDb.mapIndex.filter(({ id }) => normalizeSearch('Map #' + id).includes(term)
    || roomsByMap.get(id)?.some((name) => normalizeSearch(name).includes(term)));

  useEffect(() => {
    if (focusMapId !== null) (lastCard.current ?? searchRef.current)?.focus();
  }, [focusMapId]);

  return <section className="map-gallery" aria-label="Danh sách bản đồ">
    <div className="studio-toolbar">
      <label className="map-gallery-search">
        <Search size={17} aria-hidden="true" />
        <input ref={searchRef} type="search" aria-label="Tìm bản đồ" placeholder="Tìm theo mã map hoặc tên phòng"
          value={query} onChange={(event) => onQuery(event.target.value)} />
      </label>
      <span className="muted" role="status">{entries.length} bản đồ</span>
    </div>
    {entries.length ? <div className="map-card-grid">
      {entries.map((entry) => {
        const edited = editedMaps[entry.id];
        const { width, height } = edited ?? entry;
        const rooms = roomsByMap.get(entry.id);
        return <button key={entry.id} ref={entry.id === focusMapId ? lastCard : undefined} type="button"
          className="map-card" onClick={() => onOpen(entry.id)}>
          <MapThumbnail entry={entry} edited={edited} modInfo={gameDb.modInfo} />
          <span className="map-card-details">
            <span className="map-card-title"><strong>Map #{entry.id}</strong>{edited && <span>Đã chỉnh</span>}</span>
            {rooms?.[0] && <span>{rooms[0]}</span>}
            <span className="muted">{width} × {height} ô{rooms?.length ? ' · ' + rooms.length + ' phòng' : ''}</span>
          </span>
        </button>;
      })}
    </div> : <p className="muted">Không tìm thấy bản đồ phù hợp.</p>}
  </section>;
}

function MapThumbnail({ entry, edited, modInfo }: {
  entry: GameDatabase['mapIndex'][number];
  edited?: GameMap;
  modInfo: GameDatabase['modInfo'];
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const { id, tilesetId } = edited ?? entry;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let current = true;
    setFailed(false);

    async function draw(target: HTMLCanvasElement) {
      const [map, tiles, images] = await Promise.all([
        edited ?? loadMap(id), loadModTiles(tilesetId), loadTilesetImages(modInfo[tilesetId] ?? []),
      ]);
      if (!current) return;
      const context = target.getContext('2d');
      if (!context) {
        setFailed(true);
        return;
      }
      const tileSize = map.tileSize || 16;
      const width = map.width * tileSize;
      const height = map.height * tileSize;
      const scale = Math.min(1, 256 / Math.max(width, height));
      target.width = Math.max(1, Math.round(width * scale));
      target.height = Math.max(1, Math.round(height * scale));
      context.scale(target.width / width, target.height / height);
      renderMapToCanvas(context, map, tiles, images, 0, 0, width, height);
    }

    const load = () => { void draw(canvas).catch(() => { if (current) setFailed(true); }); };
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => { current = false; };
    }
    const observer = new IntersectionObserver(([item]) => {
      if (!item?.isIntersecting) return;
      observer.disconnect();
      load();
    }, { rootMargin: '120px' });
    observer.observe(canvas);
    return () => { current = false; observer.disconnect(); };
  }, [id, tilesetId, edited, modInfo]);

  return <span className="map-card-preview" aria-hidden="true">
    <canvas ref={canvasRef} hidden={failed} />
    {failed && <MapIcon size={26} />}
  </span>;
}
