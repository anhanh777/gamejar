import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Gamepad2,
  Package,
  Flame,
  Map as MapIcon,
  MessageSquare,
  Image as ImageIcon,
  Database,
} from 'lucide-react';
import {
  GameDatabase,
  GameEntry,
  PlayerSaveState,
  StudioModState,
  StudioTab,
} from './types/game';
import {
  GAMES_CATALOG,
  loadGameDatabase,
  loadPlayerSave,
  loadStudioMods,
  savePlayerSave,
  saveStudioMods,
} from './services/gameData';
import { GamePortal } from './components/GamePortal';
import { GamePlayer } from './components/GamePlayer';
import { ItemEditor } from './components/ItemEditor';
import { PetEditor } from './components/PetEditor';
import { MapEditor } from './components/MapEditor';
import { ScriptEditor } from './components/ScriptEditor';
import { AssetManager } from './components/AssetManager';
import { DataManager } from './components/DataManager';

const TABS: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
  { id: 'player', label: 'Chơi Game', icon: <Gamepad2 size={16} /> },
  { id: 'items', label: 'Vật phẩm', icon: <Package size={16} /> },
  { id: 'pets', label: 'Sủng vật', icon: <Flame size={16} /> },
  { id: 'maps', label: 'Quản lý Map', icon: <MapIcon size={16} /> },
  { id: 'scripts', label: 'Cốt truyện', icon: <MessageSquare size={16} /> },
  { id: 'assets', label: 'Kho Ảnh', icon: <ImageIcon size={16} /> },
  { id: 'data', label: 'Lưu & Deploy', icon: <Database size={16} /> },
];

export function App() {
  const [gameDb, setGameDb] = useState<GameDatabase | null>(null);
  const [mods, setMods] = useState<StudioModState | null>(null);
  const [playerSave, setPlayerSave] = useState<PlayerSaveState>(() => loadPlayerSave());
  const [activeGame, setActiveGame] = useState<GameEntry | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('player');
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    loadGameDatabase().then((db) => {
      setGameDb(db);
      setMods(loadStudioMods(db));
    }).catch(() => setLoadFailed(true));
  }, []);

  const handleUpdateMods = (next: StudioModState) => {
    saveStudioMods(next);
    setMods(next);
  };

  const handleUpdateSave = (next: PlayerSaveState) => {
    savePlayerSave(next);
    setPlayerSave(next);
  };

  if (!gameDb || !mods) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        {loadFailed
          ? <button className="btn btn-primary" onClick={() => window.location.reload()}>Tải lại dữ liệu game</button>
          : <p style={{ color: 'var(--text-muted)' }}>Đang tải dữ liệu game đã giải mã...</p>}
      </div>
    );
  }

  if (!activeGame) {
    return (
      <GamePortal
        games={GAMES_CATALOG}
        playerSave={playerSave}
        onSelectGame={(game, tab) => {
          setActiveGame(game);
          setActiveTab(tab);
        }}
      />
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Workspace Header */}
      <header
        style={{
          background: 'var(--bg-panel)',
          borderBottom: '1px solid var(--border)',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn-secondary" onClick={() => setActiveGame(null)}>
            <ArrowLeft size={15} /> Danh sách Game
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <img
              src={activeGame.iconUrl}
              alt=""
              className="pixel-canvas"
              style={{ width: 28, height: 28, borderRadius: 6 }}
            />
            <strong style={{ fontSize: 15 }}>{activeGame.title}</strong>
          </div>
        </div>

        {/* Studio Navigation Tabs */}
        <nav style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setActiveTab(tab.id)}
              style={{ padding: '7px 12px' }}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main style={{ flex: 1, padding: '20px', maxWidth: 1360, width: '100%', margin: '0 auto' }}>
        {activeTab === 'player' && (
          <GamePlayer
            gameDb={gameDb}
            mods={mods}
            playerSave={playerSave}
            onUpdateSave={handleUpdateSave}
          />
        )}
        {activeTab === 'items' && (
          <ItemEditor
            mods={mods}
            playerSave={playerSave}
            onUpdateMods={handleUpdateMods}
            onUpdateSave={handleUpdateSave}
          />
        )}
        {activeTab === 'pets' && (
          <PetEditor
            mods={mods}
            playerSave={playerSave}
            onUpdateMods={handleUpdateMods}
            onUpdateSave={handleUpdateSave}
          />
        )}
        {activeTab === 'maps' && (
          <MapEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} />
        )}
        {activeTab === 'scripts' && (
          <ScriptEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} />
        )}
        {activeTab === 'assets' && <AssetManager mods={mods} onUpdateMods={handleUpdateMods} />}
        {activeTab === 'data' && <DataManager gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} />}
      </main>
    </div>
  );
}

export default App;
