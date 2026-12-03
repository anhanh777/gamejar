import { useEffect, useState } from 'react';
import { ArrowLeft, Database, Flame, Gamepad2, Image, Map, MessageSquare, Package } from 'lucide-react';
import { GameDatabase, GameEntry, PlayerSaveState, StudioModState, StudioTab } from './types/game';
import { createPlayerSave, extractDefaultPets, GAMES_CATALOG, hasPlayerSave, loadGameDatabase, loadMap, loadPlayerSave,
  loadStudioMods, savePlayerSave, saveStudioMods } from './services/gameData';
import { findSpawn } from './services/gameplay';
import { GamePortal } from './components/GamePortal';
import { GamePlayer } from './components/GamePlayer';
import { ItemEditor } from './components/ItemEditor';
import { PetEditor } from './components/PetEditor';
import { initializePetSkillbooks } from './services/petSkillbook';
import { MapEditor } from './components/MapEditor';
import { ScriptEditor } from './components/ScriptEditor';
import { AssetManager } from './components/AssetManager';
import { DataManager } from './components/DataManager';

const WORKSPACE_TABS = [
  { id: 'player', label: 'Chơi Game', icon: Gamepad2 },
  { id: 'items', label: 'Vật phẩm', icon: Package },
  { id: 'pets', label: 'Sủng vật', icon: Flame },
  { id: 'maps', label: 'Quản lý Map', title: 'Bản đồ và NPC', icon: Map },
  { id: 'scripts', label: 'Cốt truyện', title: 'Nhiệm vụ và hội thoại', icon: MessageSquare },
  { id: 'assets', label: 'Kho Ảnh', title: 'Tài nguyên', icon: Image },
  { id: 'data', label: 'Lưu & Deploy', title: 'Gói mod', icon: Database },
] as const;

export function App() {
  const [gameDb, setGameDb] = useState<GameDatabase | null>(null);
  const [mods, setMods] = useState<StudioModState | null>(null);
  const [playerSave, setPlayerSave] = useState(loadPlayerSave);
  const [hasSave, setHasSave] = useState(hasPlayerSave);
  const [activeGame, setActiveGame] = useState<GameEntry | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('player');
  const [studioTab, setStudioTab] = useState<StudioTab>('items');
  const [studioMap, setStudioMap] = useState(0);
  const [practiceSave, setPracticeSave] = useState<PlayerSaveState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    loadGameDatabase().then((db) => {
      const loadedMods = loadStudioMods(db);
      setPlayerSave((save) => initializePetSkillbooks(save, db, loadedMods));
      setGameDb(db);
      setMods(loadedMods);
    }).catch(() => setLoadFailed(true));
  }, []);

  const handleUpdateMods = (next: StudioModState) => {
    saveStudioMods(next);
    setMods(next);
    if (gameDb) setPlayerSave((save) => initializePetSkillbooks(save, gameDb, next));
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

  function playTest(save: PlayerSaveState) {
    setPracticeSave(save);
    setActiveTab('player');
  }

  async function testMap(mapId: number) {
    if (!mods) return;
    const map = mods.editedMaps[mapId] ?? await loadMap(mapId);
    const spawn = findSpawn(map, 5, 5, mods.npcs);
    if (!spawn) throw new Error('Bản đồ chưa có ô trống để bắt đầu.');
    playTest({ ...playerSave, mapId, ...spawn });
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

  const currentTab = WORKSPACE_TABS.find((tab) => tab.id === activeTab);
  return (
    <div className="app-shell">
      <header className="app-bar">
        <div className="app-bar-inner">
          <div className="workspace-brand">
            <button className="btn btn-secondary" onClick={() => {
              setActiveGame(null);
              setPracticeSave(null);
            }}><ArrowLeft size={16} aria-hidden="true" /> Danh sách Game</button>
            <div className="workspace-game">
              <img src={activeGame.iconUrl} alt="" className="pixel-canvas" />
              <strong>{activeGame.title}</strong>
            </div>
          </div>
          {practiceSave
            ? <button className="btn btn-secondary" onClick={backToStudio}><ArrowLeft size={16} aria-hidden="true" /> Về Studio</button>
            : <nav className="workspace-tabs" aria-label="Các tab quản lý game">
              {WORKSPACE_TABS.map(({ id, icon: Icon, label }) => (
                <button key={id} type="button" className={'btn ' + (activeTab === id ? 'btn-primary' : 'btn-secondary')}
                  aria-current={activeTab === id ? 'page' : undefined} onClick={() => {
                    setActiveTab(id);
                    if (id !== 'player') setStudioTab(id);
                  }}>
                  <Icon size={16} aria-hidden="true" /> {label}
                </button>
              ))}
            </nav>}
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
          <div className="studio-content">
            <header className="studio-heading"><h1>{currentTab && ('title' in currentTab ? currentTab.title : currentTab.label)}</h1><span><i /> Lưu trên trình duyệt</span></header>
            {activeTab === 'items' && <ItemEditor mods={mods} playerSave={playerSave}
              onUpdateMods={handleUpdateMods} onUpdateSave={handleUpdateSave} />}
            {activeTab === 'pets' && <PetEditor mods={mods} originals={extractDefaultPets(gameDb)} playerSave={playerSave}
              onUpdateMods={handleUpdateMods} onUpdateSave={handleUpdateSave} onPlayTest={playTest} />}
            {activeTab === 'maps' && <MapEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods}
              selectedMapId={studioMap} onSelectMap={setStudioMap} onTestMap={testMap} />}
            {activeTab === 'scripts' && <ScriptEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} />}
            {activeTab === 'assets' && <AssetManager mods={mods} onUpdateMods={handleUpdateMods} />}
            {activeTab === 'data' && <DataManager gameDb={gameDb} mods={mods} playerSave={playerSave} onUpdateMods={handleUpdateMods} />}
          </div>
        </main>
      )}
    </div>
  );
}

export default App;
