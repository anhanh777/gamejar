import { useEffect, useState } from 'react';
import { ArrowLeft, Database, Flame, Gamepad2, Image, Map, MessageSquare, Package, Wrench } from 'lucide-react';
import { GameDatabase, GameEntry, PlayerSaveState, StudioModState, StudioTab } from './types/game';
import { createPlayerSave, GAMES_CATALOG, hasPlayerSave, loadGameDatabase, loadMap, loadPlayerSave,
  loadStudioMods, savePlayerSave, saveStudioMods } from './services/gameData';
import { findSpawn } from './services/gameplay';
import { GamePortal } from './components/GamePortal';
import { GamePlayer } from './components/GamePlayer';
import { ItemEditor } from './components/ItemEditor';
import { PetEditor } from './components/PetEditor';
import { MapEditor } from './components/MapEditor';
import { ScriptEditor } from './components/ScriptEditor';
import { AssetManager } from './components/AssetManager';
import { DataManager } from './components/DataManager';

const STUDIO_TABS = [
  { id: 'maps', label: 'Bản đồ và NPC', icon: Map },
  { id: 'scripts', label: 'Nhiệm vụ và hội thoại', icon: MessageSquare },
  { id: 'pets', label: 'Sủng vật', icon: Flame },
  { id: 'items', label: 'Vật phẩm', icon: Package },
  { id: 'assets', label: 'Tài nguyên', icon: Image },
  { id: 'data', label: 'Gói mod', icon: Database },
] as const;

export function App() {
  const [gameDb, setGameDb] = useState<GameDatabase | null>(null);
  const [mods, setMods] = useState<StudioModState | null>(null);
  const [playerSave, setPlayerSave] = useState(loadPlayerSave);
  const [hasSave, setHasSave] = useState(hasPlayerSave);
  const [activeGame, setActiveGame] = useState<GameEntry | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('player');
  const [studioTab, setStudioTab] = useState<StudioTab>('maps');
  const [studioMap, setStudioMap] = useState(0);
  const [practiceSave, setPracticeSave] = useState<PlayerSaveState | null>(null);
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
    const saved = { ...next, savedAt: new Date().toISOString() };
    savePlayerSave(saved);
    setPlayerSave(saved);
    setHasSave(true);
  };

  const play = (game: GameEntry, mode: 'new' | 'continue' | 'studio') => {
    if (mode === 'new') {
      if (hasSave && !window.confirm('Chơi mới sẽ thay thế tiến trình đang lưu. Bạn muốn tiếp tục?')) return;
      handleUpdateSave(createPlayerSave());
    }
    setActiveGame(game);
    setActiveTab(mode === 'studio' ? studioTab : 'player');
  };

  const backToStudio = () => {
    setPracticeSave(null);
    setActiveTab(studioTab);
  };

  async function testMap(mapId: number) {
    if (!mods) return;
    const map = mods.editedMaps[mapId] ?? await loadMap(mapId);
    const spawn = findSpawn(map, 5, 5, mods.npcs);
    if (!spawn) throw new Error('Bản đồ chưa có ô trống để bắt đầu.');
    setPracticeSave({ ...playerSave, mapId, ...spawn });
    setActiveTab('player');
  }

  if (!gameDb || !mods) {
    return <main className="startup-state">
      {loadFailed
        ? <button className="btn btn-primary" onClick={() => window.location.reload()}>Tải lại dữ liệu game</button>
        : <p role="status">Đang tải dữ liệu game…</p>}
    </main>;
  }

  if (!activeGame) {
    return <GamePortal games={GAMES_CATALOG} gameDb={gameDb} playerSave={playerSave} hasSave={hasSave} onOpen={play} />;
  }

  const currentStudioTab = STUDIO_TABS.find((tab) => tab.id === activeTab);
  return (
    <div className="app-shell">
      <header className="app-bar">
        <div className="app-bar-inner">
          <button className="brand-button" aria-label="Về trang đầu GameHub Studio" onClick={() => {
            setActiveGame(null);
            setPracticeSave(null);
          }}>
            <Gamepad2 size={21} aria-hidden="true" /><span>GameHub Studio</span>
          </button>
          <nav className="mode-switch" aria-label="Chế độ">
            {practiceSave
              ? <button className="btn btn-secondary" onClick={backToStudio}><ArrowLeft size={16} /> Về Studio</button>
              : <>
                <button className="mode-button" aria-current={activeTab === 'player' ? 'page' : undefined}
                  onClick={() => setActiveTab('player')}><Gamepad2 size={17} /> Chơi game</button>
                <button className="mode-button" aria-current={activeTab !== 'player' ? 'page' : undefined}
                  onClick={backToStudio}><Wrench size={17} /> Studio</button>
              </>}
          </nav>
        </div>
      </header>
      {activeTab === 'player' ? (
        <main className="play-page">
          <GamePlayer key={practiceSave ? 'practice' : 'play'} gameDb={gameDb} mods={mods}
            testing={Boolean(practiceSave)} playerSave={practiceSave ?? playerSave}
            onUpdateSave={practiceSave ? setPracticeSave : handleUpdateSave} />
        </main>
      ) : (
        <main className="studio-shell">
          <nav className="studio-nav" aria-label="Công cụ Studio">
            {STUDIO_TABS.map(({ id, icon: Icon, label }) => (
              <button key={id} className="studio-nav-link" aria-current={activeTab === id ? 'page' : undefined}
                onClick={() => { setActiveTab(id); setStudioTab(id); }}>
                <Icon size={18} aria-hidden="true" /><span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="studio-content">
            <header className="studio-heading"><h1>{currentStudioTab?.label}</h1><span><i /> Lưu trên trình duyệt</span></header>
            {activeTab === 'items' && <ItemEditor mods={mods} playerSave={playerSave}
              onUpdateMods={handleUpdateMods} onUpdateSave={handleUpdateSave} />}
            {activeTab === 'pets' && <PetEditor mods={mods} playerSave={playerSave}
              onUpdateMods={handleUpdateMods} onUpdateSave={handleUpdateSave} />}
            {activeTab === 'maps' && <MapEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods}
              selectedMapId={studioMap} onSelectMap={setStudioMap} onTestMap={testMap} />}
            {activeTab === 'scripts' && <ScriptEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} />}
            {activeTab === 'assets' && <AssetManager mods={mods} onUpdateMods={handleUpdateMods} />}
            {activeTab === 'data' && <DataManager gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} />}
          </div>
        </main>
      )}
    </div>
  );
}

export default App;
