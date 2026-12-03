import React, { useEffect, useRef, useState } from 'react';
import { MapPin, DoorOpen, Paintbrush, Grid, Plus } from 'lucide-react';
import {
  CustomNpc,
  CustomPortal,
  GameDatabase,
  GameMap,
  StudioModState,
  TileDef,
} from '../types/game';
import { loadMap, loadModTiles } from '../services/gameData';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';

interface MapEditorProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  onUpdateMods: (next: StudioModState) => void;
}

type ToolMode = 'paint' | 'portal' | 'npc';

export const MapEditor: React.FC<MapEditorProps> = ({ gameDb, mods, onUpdateMods }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedMapId, setSelectedMapId] = useState<number>(0);
  const [mapData, setMapData] = useState<GameMap | null>(null);
  const [tiles, setTiles] = useState<TileDef[]>([]);
  const [tileImages, setTileImages] = useState<HTMLImageElement[]>([]);
  const [tool, setTool] = useState<ToolMode>('paint');
  const [selectedTileIdx, setSelectedTileIdx] = useState<number>(0);
  const [showGrid, setShowGrid] = useState(true);
  const [targetPortalMap, setTargetPortalMap] = useState<number>(1);
  const [npcName, setNpcName] = useState('NPC Mới');
  const [npcDialog, setNpcDialog] = useState('Xin chào nhà thám hiểm!');
  const [toast, setToast] = useState<string | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const m = mods.editedMaps[selectedMapId] ?? (await loadMap(selectedMapId));
      const t = await loadModTiles(m.tilesetId);
      const imgs = await loadTilesetImages(gameDb.modInfo[m.tilesetId] ?? []);
      if (!cancelled) {
        setMapData(m);
        setTiles(t);
        setTileImages(imgs);
      }
    }
    load().catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [selectedMapId, mods.editedMaps, gameDb.modInfo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !mapData || tiles.length === 0 || tileImages.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ts = mapData.tileSize || 16;
    const w = mapData.width * ts;
    const h = mapData.height * ts;
    canvas.width = w;
    canvas.height = h;

    renderMapToCanvas(ctx, mapData, tiles, tileImages, 0, 0, w, h, { showGrid });

    // Draw Portals
    for (const p of mods.portals.filter((pt) => pt.fromMapId === mapData.id)) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillRect(p.x * ts, p.y * ts, ts, ts);
      ctx.strokeStyle = '#38bdf8';
      ctx.strokeRect(p.x * ts + 0.5, p.y * ts + 0.5, ts - 1, ts - 1);
    }

    // Draw NPCs
    for (const n of mods.npcs.filter((np) => np.mapId === mapData.id)) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(n.x * ts + 2, n.y * ts + 2, ts - 4, ts - 4);
    }
  }, [mapData, tiles, tileImages, showGrid, mods.portals, mods.npcs]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!mapData || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = canvasRef.current.width / rect.width;
    const scaleY = canvasRef.current.height / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;
    const ts = mapData.tileSize || 16;
    const tx = Math.floor(px / ts);
    const ty = Math.floor(py / ts);
    if (tx < 0 || ty < 0 || tx >= mapData.width || ty >= mapData.height) return;

    if (tool === 'paint') {
      // Paint on the first grid layer (type 0 or 1)
      const layerIdx = mapData.layers.findIndex((l) => l && (l.type === 0 || l.type === 1) && l.grid);
      if (layerIdx === -1) return;
      const nextMap: GameMap = structuredClone(mapData);
      nextMap.layers[layerIdx].grid![ty][tx] = selectedTileIdx;
      setMapData(nextMap);
      onUpdateMods({
        ...mods,
        editedMaps: { ...mods.editedMaps, [mapData.id]: nextMap },
      });
    } else if (tool === 'portal') {
      const newPortal: CustomPortal = {
        id: `p-${Date.now()}`,
        fromMapId: mapData.id,
        x: tx,
        y: ty,
        toMapId: targetPortalMap,
        toX: 5,
        toY: 5,
        label: `Tới Map #${targetPortalMap}`,
      };
      onUpdateMods({ ...mods, portals: [...mods.portals, newPortal] });
      notify(`Đã đặt Portal tại (${tx},${ty}) -> Map #${targetPortalMap}`);
    } else if (tool === 'npc') {
      const newNpc: CustomNpc = {
        id: `npc-${Date.now()}`,
        mapId: mapData.id,
        x: tx,
        y: ty,
        name: npcName,
        spriteId: 0,
        dialog: npcDialog,
      };
      onUpdateMods({ ...mods, npcs: [...mods.npcs, newNpc] });
      notify(`Đã đặt NPC "${npcName}" tại (${tx},${ty})`);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 20 }}>
      {/* Left Sidebar */}
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          maxHeight: '78vh',
          overflowY: 'auto',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
          Chọn Bản đồ ({gameDb.mapIndex.length} map)
          <select
            value={selectedMapId}
            onChange={(e) => setSelectedMapId(Number(e.target.value))}
          >
            {gameDb.mapIndex.map((m) => (
              <option key={m.id} value={m.id}>
                Map #{m.id} ({m.width}×{m.height}) {mods.editedMaps[m.id] ? '★' : ''}
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Công cụ chỉnh sửa:</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              className={`btn ${tool === 'paint' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTool('paint')}
            >
              <Paintbrush size={14} /> Vẽ Tile
            </button>
            <button
              className={`btn ${tool === 'portal' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTool('portal')}
            >
              <DoorOpen size={14} /> Đặt Portal
            </button>
            <button
              className={`btn ${tool === 'npc' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTool('npc')}
            >
              <MapPin size={14} /> Đặt NPC
            </button>
          </div>
        </div>

        <button className="btn btn-secondary" onClick={() => setShowGrid((g) => !g)}>
          <Grid size={14} /> {showGrid ? 'Ẩn lưới tọa độ' : 'Hiện lưới tọa độ'}
        </button>

        {tool === 'paint' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Chọn Tile ID (0 – {Math.max(0, tiles.length - 1)}):
            </span>
            <input
              type="number"
              min={0}
              max={Math.max(0, tiles.length - 1)}
              value={selectedTileIdx}
              onChange={(e) => setSelectedTileIdx(Number(e.target.value))}
            />
          </div>
        )}

        {tool === 'portal' && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            Dịch chuyển tới Map ID:
            <select
              value={targetPortalMap}
              onChange={(e) => setTargetPortalMap(Number(e.target.value))}
            >
              {gameDb.mapIndex.map((m) => (
                <option key={m.id} value={m.id}>
                  Map #{m.id}
                </option>
              ))}
            </select>
          </label>
        )}

        {tool === 'npc' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              Tên NPC
              <input value={npcName} onChange={(e) => setNpcName(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              Lời thoại
              <textarea rows={2} value={npcDialog} onChange={(e) => setNpcDialog(e.target.value)} />
            </label>
          </div>
        )}

        {/* List Portals & NPCs on this map */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
            Portal &amp; NPC trên Map #{selectedMapId}
          </div>
          {mods.portals
            .filter((p) => p.fromMapId === selectedMapId)
            .map((p) => (
              <div
                key={p.id}
                style={{
                  fontSize: 11,
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '4px 0',
                }}
              >
                <span>
                  🚪 ({p.x},{p.y}) → Map #{p.toMapId}
                </span>
                <button
                  style={{ color: 'var(--danger)' }}
                  onClick={() =>
                    onUpdateMods({ ...mods, portals: mods.portals.filter((x) => x.id !== p.id) })
                  }
                >
                  Xóa
                </button>
              </div>
            ))}
          {mods.npcs
            .filter((n) => n.mapId === selectedMapId)
            .map((n) => (
              <div
                key={n.id}
                style={{
                  fontSize: 11,
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '4px 0',
                }}
              >
                <span>
                  🧑 {n.name} ({n.x},{n.y})
                </span>
                <button
                  style={{ color: 'var(--danger)' }}
                  onClick={() =>
                    onUpdateMods({ ...mods, npcs: mods.npcs.filter((x) => x.id !== n.id) })
                  }
                >
                  Xóa
                </button>
              </div>
            ))}
        </div>
      </div>

      {/* Map Canvas Viewport */}
      <div
        style={{
          background: '#090d16',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 16,
          overflow: 'auto',
          maxHeight: '78vh',
          position: 'relative',
        }}
      >
        {toast && (
          <div
            style={{
              position: 'sticky',
              top: 0,
              marginBottom: 10,
              padding: '8px 12px',
              background: 'rgba(34,197,94,0.2)',
              border: '1px solid var(--success)',
              borderRadius: 8,
              fontSize: 13,
              zIndex: 10,
            }}
          >
            {toast}
          </div>
        )}
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
          Click trực tiếp lên bản đồ để áp dụng công cụ đang chọn ({tool}).
        </p>
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="pixel-canvas"
          style={{
            cursor: 'crosshair',
            border: '1px solid var(--border)',
            transformOrigin: 'top left',
            width: mapData ? mapData.width * (mapData.tileSize || 16) * 1.5 : undefined,
          }}
        />
      </div>
    </div>
  );
};
