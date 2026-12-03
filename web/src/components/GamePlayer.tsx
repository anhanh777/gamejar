import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Maximize2,
  Save,
  Upload,
  Download,
  RotateCcw,
  Backpack,
  Swords,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  GameDatabase,
  GameMap,
  PlayerSaveState,
  ScreenScaleMode,
  StudioModState,
  TileDef,
} from '../types/game';
import { loadMap, loadModTiles, savePlayerSave } from '../services/gameData';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';

interface GamePlayerProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onUpdateSave: (save: PlayerSaveState) => void;
}

const NATIVE_W = 240;
const NATIVE_H = 320;

interface BattleState {
  enemyPetId: number;
  enemyName: string;
  enemyLevel: number;
  enemyHp: number;
  enemyMaxHp: number;
  log: string;
}

export const GamePlayer: React.FC<GamePlayerProps> = ({
  gameDb,
  mods,
  playerSave,
  onUpdateSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [scaleMode, setScaleMode] = useState<ScreenScaleMode>('2x');
  const [currentMap, setCurrentMap] = useState<GameMap | null>(null);
  const [tiles, setTiles] = useState<TileDef[]>([]);
  const [tileImages, setTileImages] = useState<HTMLImageElement[]>([]);
  const [dialogText, setDialogText] = useState<string | null>(null);
  const [showBag, setShowBag] = useState(false);
  const [battle, setBattle] = useState<BattleState | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 2200);
  };

  // Load map & tileset whenever playerSave.mapId or mods.editedMaps changes
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const mapData = mods.editedMaps[playerSave.mapId] ?? (await loadMap(playerSave.mapId));
      const tileDefs = await loadModTiles(mapData.tilesetId);
      const imgIds = gameDb.modInfo[mapData.tilesetId] ?? [];
      const imgs = await loadTilesetImages(imgIds);
      if (!cancelled) {
        setCurrentMap(mapData);
        setTiles(tileDefs);
        setTileImages(imgs);
      }
    }
    load().catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [playerSave.mapId, mods.editedMaps, gameDb.modInfo]);

  // Draw frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentMap || tiles.length === 0 || tileImages.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ts = currentMap.tileSize || 16;
    const mapPxW = currentMap.width * ts;
    const mapPxH = currentMap.height * ts;

    let camX = playerSave.x * ts + ts / 2 - NATIVE_W / 2;
    let camY = playerSave.y * ts + ts / 2 - NATIVE_H / 2;
    camX = Math.max(0, Math.min(Math.max(0, mapPxW - NATIVE_W), camX));
    camY = Math.max(0, Math.min(Math.max(0, mapPxH - NATIVE_H), camY));

    renderMapToCanvas(ctx, currentMap, tiles, tileImages, camX, camY, NATIVE_W, NATIVE_H);

    // Draw Portals on current map
    const mapPortals = mods.portals.filter((p) => p.fromMapId === currentMap.id);
    for (const p of mapPortals) {
      const px = p.x * ts - camX;
      const py = p.y * ts - camY;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1.5, py + 1.5, ts - 3, ts - 3);
    }

    // Draw NPCs on current map
    const mapNpcs = mods.npcs.filter((n) => n.mapId === currentMap.id);
    for (const npc of mapNpcs) {
      const nx = npc.x * ts - camX;
      const ny = npc.y * ts - camY;
      ctx.fillStyle = '#facc15';
      ctx.fillRect(nx + 2, ny + 1, ts - 4, ts - 2);
      ctx.strokeStyle = '#713f12';
      ctx.strokeRect(nx + 2, ny + 1, ts - 4, ts - 2);
      ctx.fillStyle = '#000';
      ctx.fillRect(nx + 5, ny + 4, 2, 2);
      ctx.fillRect(nx + ts - 7, ny + 4, 2, 2);
    }

    // Draw Player
    const plX = playerSave.x * ts - camX;
    const plY = playerSave.y * ts - camY;
    ctx.fillStyle = '#f97316';
    ctx.fillRect(plX + 2, plY + 1, ts - 4, ts - 2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(plX + 2, plY + 1, ts - 4, ts - 2);
    // Direction indicator
    ctx.fillStyle = '#fff';
    if (playerSave.direction === 'down') ctx.fillRect(plX + ts / 2 - 2, plY + ts - 5, 4, 2);
    if (playerSave.direction === 'up') ctx.fillRect(plX + ts / 2 - 2, plY + 3, 4, 2);
    if (playerSave.direction === 'left') ctx.fillRect(plX + 3, plY + ts / 2 - 2, 2, 4);
    if (playerSave.direction === 'right') ctx.fillRect(plX + ts - 5, plY + ts / 2 - 2, 2, 4);

    // Top HUD bar (J2ME style)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(0, 0, NATIVE_W, 18);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`Map #${currentMap.id} (${playerSave.x},${playerSave.y})`, 6, 12);
    ctx.fillStyle = '#facc15';
    ctx.fillText(`${playerSave.gold}G`, NATIVE_W - 46, 12);
  }, [currentMap, tiles, tileImages, playerSave, mods.portals, mods.npcs]);

  const movePlayer = useCallback(
    (dx: number, dy: number, dir: PlayerSaveState['direction']) => {
      if (!currentMap || battle || dialogText || showBag) return;
      const nx = Math.max(0, Math.min(currentMap.width - 1, playerSave.x + dx));
      const ny = Math.max(0, Math.min(currentMap.height - 1, playerSave.y + dy));

      // Check portal
      const portal = mods.portals.find(
        (p) => p.fromMapId === currentMap.id && p.x === nx && p.y === ny
      );
      if (portal) {
        const next: PlayerSaveState = {
          ...playerSave,
          mapId: portal.toMapId,
          x: portal.toX,
          y: portal.toY,
          direction: dir,
          steps: playerSave.steps + 1,
        };
        onUpdateSave(next);
        savePlayerSave(next);
        showToast(`Dịch chuyển tới Map #${portal.toMapId}`);
        return;
      }

      const nextSave: PlayerSaveState = {
        ...playerSave,
        x: nx,
        y: ny,
        direction: dir,
        steps: playerSave.steps + 1,
      };
      onUpdateSave(nextSave);
      if (nextSave.steps % 5 === 0) {
        savePlayerSave(nextSave);
      }

      // Random wild pet encounter (~12% chance per step)
      if ((nx !== playerSave.x || ny !== playerSave.y) && Math.random() < 0.12 && mods.pets.length > 0) {
        const pet = mods.pets[Math.floor(Math.random() * Math.min(mods.pets.length, 25))];
        const lv = Math.max(2, Math.floor(Math.random() * 6) + 2);
        const maxHp = Math.max(40, Math.round((pet.hp * lv) / 10));
        setBattle({
          enemyPetId: pet.id,
          enemyName: pet.name,
          enemyLevel: lv,
          enemyHp: maxHp,
          enemyMaxHp: maxHp,
          log: `${pet.name} hoang dã (Lv.${lv}) xuất hiện!`,
        });
      }
    },
    [currentMap, battle, dialogText, showBag, playerSave, mods.portals, mods.pets, onUpdateSave]
  );

  const handleActionA = useCallback(() => {
    if (dialogText) {
      setDialogText(null);
      return;
    }
    if (!currentMap || battle) return;
    // Check adjacent NPC
    const npc = mods.npcs.find(
      (n) =>
        n.mapId === currentMap.id &&
        Math.abs(n.x - playerSave.x) + Math.abs(n.y - playerSave.y) <= 1
    );
    if (npc) {
      setDialogText(`${npc.name}: "${npc.dialog}"`);
      return;
    }
    showToast('Không có NPC ở gần.');
  }, [dialogText, currentMap, battle, mods.npcs, playerSave.x, playerSave.y]);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        movePlayer(0, -1, 'up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        movePlayer(0, 1, 'down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        movePlayer(-1, 0, 'left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        movePlayer(1, 0, 'right');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleActionA();
      } else if (e.key === 'Escape') {
        setShowBag((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [movePlayer, handleActionA]);

  const handleAttack = () => {
    if (!battle) return;
    const active = playerSave.party[0];
    const myPet = mods.pets.find((p) => p.id === active?.petId) ?? mods.pets[0];
    const dmg = Math.max(12, Math.round((myPet?.atk ?? 20) * 1.2 + Math.random() * 10));
    const nextEnemyHp = Math.max(0, battle.enemyHp - dmg);

    if (nextEnemyHp === 0) {
      const rewardGold = battle.enemyLevel * 25;
      const nextSave: PlayerSaveState = {
        ...playerSave,
        gold: playerSave.gold + rewardGold,
      };
      onUpdateSave(nextSave);
      savePlayerSave(nextSave);
      showToast(`Thắng ${battle.enemyName}! +${rewardGold} Vàng`);
      setBattle(null);
      return;
    }

    const enemyDmg = Math.max(4, Math.round(battle.enemyLevel * 3));
    const nextParty = playerSave.party.map((p, idx) =>
      idx === 0 ? { ...p, hp: Math.max(1, p.hp - enemyDmg) } : p
    );
    onUpdateSave({ ...playerSave, party: nextParty });
    setBattle({
      ...battle,
      enemyHp: nextEnemyHp,
      log: `${myPet?.name || 'Sủng vật'} gây ${dmg} ST! Địch phản công ${enemyDmg} ST.`,
    });
  };

  const handleUseItemInBattle = (itemId: number) => {
    const item = mods.items.find((i) => i.id === itemId);
    if (!item || !battle) return;

    const nextInv = playerSave.inventory
      .map((slot) => (slot.itemId === itemId ? { ...slot, qty: slot.qty - 1 } : slot))
      .filter((slot) => slot.qty > 0);

    if (item.category === 'capture') {
      const chance = Math.min(0.95, 0.4 + (1 - battle.enemyHp / battle.enemyMaxHp) * 0.5);
      if (Math.random() < chance) {
        const nextSave: PlayerSaveState = {
          ...playerSave,
          inventory: nextInv,
          party: [
            ...playerSave.party,
            {
              petId: battle.enemyPetId,
              level: battle.enemyLevel,
              hp: battle.enemyMaxHp,
              maxHp: battle.enemyMaxHp,
              exp: 0,
            },
          ],
        };
        onUpdateSave(nextSave);
        savePlayerSave(nextSave);
        showToast(`Thu phục thành công ${battle.enemyName}!`);
        setBattle(null);
        return;
      }
      onUpdateSave({ ...playerSave, inventory: nextInv });
      setBattle({ ...battle, log: `Ném ${item.name} nhưng ${battle.enemyName} thoát ra!` });
      return;
    }

    // Heal item
    const heal = Math.max(30, item.power * 2);
    const nextParty = playerSave.party.map((p, idx) =>
      idx === 0 ? { ...p, hp: Math.min(p.maxHp, p.hp + heal) } : p
    );
    onUpdateSave({ ...playerSave, inventory: nextInv, party: nextParty });
    setBattle({ ...battle, log: `Dùng ${item.name}, hồi ${heal} HP!` });
  };

  const handleExportSave = () => {
    const blob = new Blob([JSON.stringify(playerSave, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vqsv-save-map${playerSave.mapId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSave = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as PlayerSaveState;
        onUpdateSave(parsed);
        savePlayerSave(parsed);
        showToast('Đã nạp file save!');
      } catch {
        showToast('File save không hợp lệ!');
      }
    };
    reader.readAsText(file);
  };

  const scaleStyle: React.CSSProperties =
    scaleMode === '1x'
      ? { width: 240, height: 320 }
      : scaleMode === '2x'
        ? { width: 480, height: 640 }
        : scaleMode === '3x'
          ? { width: 720, height: 960 }
          : { width: 'min(92vw, 540px)', aspectRatio: '3 / 4' };

  const activePet = playerSave.party[0];
  const activePetInfo = mods.pets.find((p) => p.id === activePet?.petId);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background: 'var(--bg-panel)',
          padding: '12px 16px',
          borderRadius: 12,
          border: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginRight: 4 }}>
            Kích cỡ màn hình:
          </span>
          {(['1x', '2x', '3x', 'fit'] as ScreenScaleMode[]).map((mode) => (
            <button
              key={mode}
              className={`btn ${scaleMode === mode ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setScaleMode(mode)}
              style={{ padding: '6px 12px' }}
            >
              {mode === 'fit' ? 'Fit' : mode.toUpperCase()}
            </button>
          ))}
          <button
            className="btn btn-secondary"
            onClick={() => stageRef.current?.requestFullscreen?.()}
            style={{ padding: '6px 12px' }}
          >
            <Maximize2 size={14} /> Fullscreen
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary"
            onClick={() => setShowBag((v) => !v)}
          >
            <Backpack size={15} /> Túi đồ ({playerSave.inventory.length})
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              savePlayerSave(playerSave);
              showToast('Đã lưu tiến trình vào trình duyệt!');
            }}
          >
            <Save size={15} /> Lưu Game
          </button>
          <button className="btn btn-secondary" onClick={handleExportSave}>
            <Download size={15} /> Xuất Save
          </button>
          <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> Nạp Save
            <input type="file" accept=".json" hidden onChange={handleImportSave} />
          </label>
          <button
            className="btn btn-danger"
            onClick={() => {
              localStorage.removeItem('vqsv_player_save_v1');
              window.location.reload();
            }}
            title="Chơi lại từ đầu"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {/* Main Stage + Virtual Controls */}
      <div
        ref={stageRef}
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'flex-start',
          gap: 24,
          background: '#090d16',
          padding: 24,
          borderRadius: 14,
          border: '1px solid var(--border)',
        }}
      >
        {/* Game Screen */}
        <div
          style={{
            position: 'relative',
            ...scaleStyle,
            borderRadius: 10,
            overflow: 'hidden',
            border: '3px solid #334155',
            boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            background: '#000',
          }}
        >
          <canvas
            ref={canvasRef}
            width={NATIVE_W}
            height={NATIVE_H}
            className="pixel-canvas"
            style={{ width: '100%', height: '100%', display: 'block' }}
          />

          {/* Toast */}
          {statusToast && (
            <div
              style={{
                position: 'absolute',
                top: 26,
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'rgba(15, 23, 42, 0.92)',
                border: '1px solid var(--accent)',
                color: '#fff',
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 12,
                whiteSpace: 'nowrap',
              }}
            >
              {statusToast}
            </div>
          )}

          {/* NPC Dialog Overlay */}
          {dialogText && (
            <div
              onClick={() => setDialogText(null)}
              style={{
                position: 'absolute',
                inset: 'auto 8px 8px 8px',
                background: 'rgba(15, 23, 42, 0.95)',
                border: '2px solid #facc15',
                borderRadius: 8,
                padding: 12,
                fontSize: 13,
                lineHeight: 1.5,
                cursor: 'pointer',
              }}
            >
              <p>{dialogText}</p>
              <div style={{ textAlign: 'right', fontSize: 11, color: '#facc15', marginTop: 6 }}>
                Nhấn Enter hoặc click để đóng ▼
              </div>
            </div>
          )}

          {/* Bag Overlay */}
          {showBag && !battle && (
            <div
              style={{
                position: 'absolute',
                inset: 12,
                background: 'rgba(15, 23, 42, 0.96)',
                border: '2px solid var(--info)',
                borderRadius: 10,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                overflowY: 'auto',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>Đội hình &amp; Túi đồ</strong>
                <button className="btn btn-secondary" onClick={() => setShowBag(false)}>
                  Đóng
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Sủng vật ({playerSave.party.length}):
              </div>
              {playerSave.party.map((slot, idx) => {
                const pet = mods.pets.find((p) => p.id === slot.petId);
                return (
                  <div
                    key={idx}
                    style={{
                      background: 'var(--bg-card)',
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>
                      {pet?.name || `Pet #${slot.petId}`} (Lv.{slot.level})
                    </span>
                    <span style={{ color: 'var(--success)' }}>
                      HP {slot.hp}/{slot.maxHp}
                    </span>
                  </div>
                );
              })}
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Vật phẩm:
              </div>
              {playerSave.inventory.map((slot) => {
                const item = mods.items.find((i) => i.id === slot.itemId);
                return (
                  <div
                    key={slot.itemId}
                    style={{
                      background: 'var(--bg-card)',
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>{item?.name || `Item #${slot.itemId}`}</span>
                    <span>x{slot.qty}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Turn-Based Battle Overlay */}
          {battle && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'linear-gradient(180deg, #1e293b 0%, #0f172a 100%)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: 14,
              }}
            >
              <div
                style={{
                  background: 'rgba(0,0,0,0.45)',
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <strong>{battle.enemyName}</strong>
                  <span>Lv.{battle.enemyLevel}</span>
                </div>
                <div
                  style={{
                    height: 8,
                    background: '#334155',
                    borderRadius: 4,
                    marginTop: 6,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${(battle.enemyHp / battle.enemyMaxHp) * 100}%`,
                      height: '100%',
                      background: 'var(--danger)',
                    }}
                  />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  HP: {battle.enemyHp}/{battle.enemyMaxHp}
                </div>
              </div>

              <div style={{ textAlign: 'center' }}>
                <Swords size={40} color="var(--accent)" />
                <p style={{ fontSize: 12, marginTop: 8, color: '#e2e8f0' }}>{battle.log}</p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activePet && (
                  <div style={{ fontSize: 12, color: 'var(--success)' }}>
                    {activePetInfo?.name || 'Sủng vật'}: HP {activePet.hp}/{activePet.maxHp}
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button className="btn btn-primary" onClick={handleAttack}>
                    Tấn công
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      const cap = playerSave.inventory.find(
                        (s) => mods.items.find((i) => i.id === s.itemId)?.category === 'capture'
                      );
                      if (cap) handleUseItemInBattle(cap.itemId);
                      else setBattle({ ...battle, log: 'Hết cầu bắt sủng vật!' });
                    }}
                  >
                    Bắt Sủng Vật
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      const heal = playerSave.inventory.find(
                        (s) => mods.items.find((i) => i.id === s.itemId)?.category === 'consumable'
                      );
                      if (heal) handleUseItemInBattle(heal.itemId);
                      else setBattle({ ...battle, log: 'Hết thuốc hồi máu!' });
                    }}
                  >
                    Dùng Thuốc
                  </button>
                  <button className="btn btn-danger" onClick={() => setBattle(null)}>
                    Chạy trốn
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Side Info & Virtual Gamepad */}
        <div
          style={{
            width: 240,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Điều khiển</h3>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Dùng phím <strong>Mũi tên / WASD</strong> để di chuyển, <strong>Enter / Space</strong>{' '}
              để nói chuyện NPC, <strong>Esc</strong> để mở Túi đồ.
            </p>
          </div>

          {/* Virtual D-Pad */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 48px)', gap: 6, justifyContent: 'center' }}>
            <div />
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(0, -1, 'up')}
            >
              <ChevronUp size={18} />
            </button>
            <div />
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(-1, 0, 'left')}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="btn btn-primary"
              style={{ height: 44, justifyContent: 'center', fontSize: 12 }}
              onClick={handleActionA}
            >
              OK
            </button>
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(1, 0, 'right')}
            >
              <ChevronRight size={18} />
            </button>
            <div />
            <button
              className="btn btn-secondary"
              style={{ height: 44, justifyContent: 'center' }}
              onClick={() => movePlayer(0, 1, 'down')}
            >
              <ChevronDown size={18} />
            </button>
            <div />
          </div>

          {/* Quick Teleport */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
              Chuyển nhanh Map (Test):
            </label>
            <select
              value={playerSave.mapId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                onUpdateSave({ ...playerSave, mapId: nextId, x: 5, y: 5 });
              }}
              style={{ width: '100%' }}
            >
              {gameDb.mapIndex.map((m) => (
                <option key={m.id} value={m.id}>
                  Map #{m.id} ({m.width}×{m.height})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
