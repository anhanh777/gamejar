import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Database, FileStack, Flame, Gamepad2, Image, Map, MessageSquare, Package, PawPrint, SlidersHorizontal, Users } from 'lucide-react';
import { CustomNpc, EncounterRoll, EncounterTerrain, GameDatabase, GameEntry, PlayerSaveState, StudioModState, StudioTab } from './types/game';
import { createStartingSave, extractDefaultPets, GAMES_CATALOG, hasPlayerSave, loadGameDatabase, loadMap, loadPlayerSave,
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
import { SkillLibrary } from './components/SkillLibrary';
import { SaveModEditor } from './components/SaveModEditor';
import { npcTestSpawn, withNpcDraft } from './services/studioNpc';
import type { StudioImages } from './services/studioArtwork';
import { withStudioSkills } from './services/studioSkills';

const NpcManager = lazy(() => import('./components/NpcManager'));
const MountManager = lazy(() => import('./components/MountManager'));
const NativeDataManager = lazy(() => import('./components/NativeDataManager'));

const WORKSPACE_TABS = [
  { id: 'player', label: 'Chơi Game', icon: Gamepad2 },
  { id: 'items', label: 'Vật phẩm', icon: Package },
  { id: 'pets', label: 'Sủng vật', icon: Flame },
  { id: 'skills', label: 'Kho Kỹ năng', icon: BookOpen },
  { id: 'mod', label: 'Mod', icon: SlidersHorizontal },
  { id: 'maps', label: 'Quản lý Map', title: 'Bản đồ và NPC', icon: Map },
  { id: 'npcs', label: 'NPC', title: 'Quản lý NPC', icon: Users },
  { id: 'mounts', label: 'Thú cưỡi', icon: PawPrint },
  { id: 'scripts', label: 'Cốt truyện', title: 'Cây cốt truyện', icon: MessageSquare },
  { id: 'assets', label: 'Kho Ảnh', title: 'Tài nguyên', icon: Image },
  { id: 'native', label: 'Dữ liệu JAR', icon: FileStack },
  { id: 'data', label: 'Nhập & Xuất', title: 'Gói mod', icon: Database },
] as const;

function studioStorageWarning(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (name === 'QuotaExceededError') return 'Bộ nhớ Studio đã đầy. Hãy giải phóng dung lượng rồi thử lưu lại.';
  if (name === 'SecurityError' || name === 'InvalidStateError') {
    return 'Trình duyệt đang chặn bộ nhớ IndexedDB của Studio. Hãy kiểm tra quyền lưu dữ liệu của trang.';
  }
  const detail = error instanceof Error && error.message ? ' (' + error.message + ')' : '';
  return 'Trình duyệt chưa lưu được thay đổi của Studio. Hãy thử lưu lại trước khi đóng trang.' + detail;
}

export function App() {
  const [originalDb, setGameDb] = useState<GameDatabase | null>(null);
  const [mods, setMods] = useState<StudioModState | null>(null);
  const gameDb = useMemo(() => originalDb && mods ? withStudioSkills(originalDb, mods) : originalDb, [originalDb, mods]);
  const [playerSave, setPlayerSave] = useState(loadPlayerSave);
  const [hasSave, setHasSave] = useState(hasPlayerSave);
  const [saveWarning, setSaveWarning] = useState('');
  const [studioWarning, setStudioWarning] = useState('');
  const studioWrites = useRef(Promise.resolve());
  const studioCommitPending = useRef(false);
  const [activeGame, setActiveGame] = useState<GameEntry | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('player');
  const [studioTab, setStudioTab] = useState<StudioTab>('items');
  const [studioMap, setStudioMap] = useState<number | null>(null);
  const [studioSkill, setStudioSkill] = useState(0);
  const [practiceSave, setPracticeSave] = useState<PlayerSaveState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [npcPractice, setNpcPractice] = useState<{
    id: number; mods: StudioModState; save: PlayerSaveState; encounter?: EncounterRoll; roomId?: number;
  }>();
  const npcTestRequest = useRef(0);
  const npcTestRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (npcPractice) npcTestRef.current?.scrollIntoView({ block: 'nearest' });
  }, [npcPractice?.id]);

  useEffect(() => {
    loadGameDatabase().then(async (db) => {
      const loadedMods = await loadStudioMods(db);
      setPlayerSave((save) => initializePetSkillbooks(save, withStudioSkills(db, loadedMods), loadedMods));
      setGameDb(db);
      setMods(loadedMods);
    }).catch(() => setLoadFailed(true));
  }, []);

  const persistStudioMods = async (next: StudioModState, autosave = false, clearPetDraft = false): Promise<true | string> => {
    if (studioCommitPending.current) {
      const warning = 'Studio đang lưu một thay đổi. Hãy đợi một chút rồi thử lại.';
      setStudioWarning(warning);
      return warning;
    }
    if (autosave) setMods(next);
    else studioCommitPending.current = true;

    const write = studioWrites.current.then(() => saveStudioMods(next, clearPetDraft));
    studioWrites.current = write.catch(() => {});
    try {
      await write;
      if (!autosave) {
        setMods(next);
        if (originalDb) setPlayerSave((save) => initializePetSkillbooks(save, withStudioSkills(originalDb, next), next));
      }
      setStudioWarning('');
      return true;
    } catch (error) {
      const warning = studioStorageWarning(error);
      setStudioWarning(warning);
      return warning;
    } finally {
      if (!autosave) studioCommitPending.current = false;
    }
  };

  const handleUpdateMods = async (next: StudioModState, autosave = false) =>
    await persistStudioMods(next, autosave) === true;

  const handleUpdateSave = (next: PlayerSaveState): false | void => {
    const saved = { ...next, savedAt: new Date().toISOString() };
    try {
      savePlayerSave(saved);
      setPlayerSave(saved);
      setHasSave(true);
      setSaveWarning('');
    } catch (error) {
      if (error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'SecurityError')) {
        setPlayerSave(saved);
        setSaveWarning('Trình duyệt không lưu được tiến trình mới. Bạn vẫn có thể chơi và dùng Xuất Save trước khi đóng trang.');
      } else {
        setSaveWarning(error instanceof Error ? error.message : 'Không lưu được tiến trình.');
      }
      return false;
    }
  };

  const play = (game: GameEntry, mode: 'new' | 'continue' | 'studio') => {
    if (mode === 'new') {
      if (!mods) return;
      const initial = createStartingSave(mods);
      if ('error' in initial) {
        setActiveGame(game);
        setActiveTab('mod');
        return;
      }
      if (hasSave && !window.confirm('Chơi mới sẽ thay thế tiến trình đang lưu. Bạn muốn tiếp tục?')) return;
      handleUpdateSave(initial.save);
    }
    setActiveGame(game);
    setActiveTab(mode === 'studio' ? studioTab : 'player');
  };

  const backToStudio = () => {
    setPracticeSave(null);
    setActiveTab(studioTab);
  };

  function playTest(save: PlayerSaveState) {
    closeNpcPractice();
    setPracticeSave(save);
    setActiveTab('player');
  }

  function closeNpcPractice() {
    npcTestRequest.current++;
    setNpcPractice(undefined);
  }

  function navigateStudio(tab: StudioTab) {
    closeNpcPractice();
    setActiveTab(tab);
    setStudioTab(tab);
  }

  function openStudioMap(id: number | null) {
    setStudioMap(id);
    navigateStudio('maps');
  }

  async function testNpc(npc: CustomNpc, images: StudioImages) {
    if (!mods) return;
    const id = ++npcTestRequest.current;
    const map = mods.editedMaps[npc.mapId] ?? await loadMap(npc.mapId);
    if (npcTestRequest.current !== id) return;
    const draftMods = withNpcDraft(mods, npc, images);
    const spawn = npcTestSpawn(map, npc, draftMods, playerSave);
    if (!spawn) throw new Error('Bản đồ chưa có ô trống để chơi thử NPC.');
    setNpcPractice({ id, mods: draftMods, save: { ...structuredClone(playerSave), ...spawn } });
  }

  async function testMap(mapId: number) {
    if (!mods) return;
    const map = mods.editedMaps[mapId] ?? await loadMap(mapId);
    const spawn = findSpawn(map, 5, 5, mods.npcs);
    if (!spawn) throw new Error('Bản đồ chưa có ô trống để bắt đầu.');
    playTest({ ...playerSave, mapId, ...spawn });
  }

  async function testEncounter(mapId: number, roomId: number, terrain: EncounterTerrain, encounter: EncounterRoll,
    tile?: { x: number; y: number }) {
    if (!mods) return;
    const id = ++npcTestRequest.current;
    const map = mods.editedMaps[mapId] ?? await loadMap(mapId);
    if (npcTestRequest.current !== id) return;
    const grid = map.layers[0]?.grid ?? [];
    const free = (x: number, y: number) => grid[y]?.[x] === terrain &&
      !mods.npcs.some((npc) => npc.mapId === mapId && npc.x === x && npc.y === y);
    const y = grid.findIndex((row, index) => row.some((_, x) => free(x, index)));
    const spawn = tile && free(tile.x, tile.y) ? tile : y < 0 ? undefined : { x: grid[y].findIndex((_, x) => free(x, y)), y };
    if (!spawn) throw new Error('Bản đồ chưa có ô thuộc nhóm địa hình này.');
    const save = structuredClone(playerSave);
    if (!save.party.some((pet) => pet.hp > 0)) throw new Error('Cần một sủng vật còn HP trong đội để chơi thử.');
    setNpcPractice({ id, mods, encounter, roomId, save: { ...save, mapId, ...spawn } });
  }

  if (!originalDb || !gameDb || !mods) {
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
              closeNpcPractice();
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
                    if (activeTab !== id) closeNpcPractice();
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
          {saveWarning && !practiceSave && <p className="panel play-save-warning" role="alert">{saveWarning}</p>}
          <GamePlayer key={practiceSave ? 'practice' : 'play'} gameDb={gameDb} mods={mods}
            testing={Boolean(practiceSave)} playerSave={practiceSave ?? playerSave}
            getStartingSave={practiceSave ? undefined : () => createStartingSave(mods)}
            onUpdateSave={practiceSave ? setPracticeSave : handleUpdateSave} />
        </main>
      ) : (
        <main className="studio-shell">
          <div className="studio-content">
            <header className="studio-heading"><h1>{currentTab && ('title' in currentTab ? currentTab.title : currentTab.label)}</h1><span><i /> Lưu trên trình duyệt</span></header>
            {studioWarning && <p className="panel play-save-warning" role="alert">{studioWarning}</p>}
            {activeTab === 'items' && <ItemEditor mods={mods} playerSave={playerSave}
              onUpdateMods={handleUpdateMods} onUpdateSave={handleUpdateSave} />}
            {activeTab === 'pets' && <PetEditor mods={mods} originals={extractDefaultPets(gameDb)} playerSave={playerSave}
              onUpdateMods={handleUpdateMods} onSaveProfile={(next) => persistStudioMods(next, false, true)}
              onUpdateSave={handleUpdateSave} gameDb={gameDb} onOpenSkill={(id) => {
                setStudioSkill(id); setStudioTab('skills'); setActiveTab('skills');
              }} />}
            {activeTab === 'skills' && <SkillLibrary gameDb={gameDb} originalDb={originalDb} mods={mods} playerSave={playerSave} selectedId={studioSkill}
              onSelect={setStudioSkill} onSave={handleUpdateMods} />}
            {activeTab === 'mod' && <SaveModEditor gameDb={gameDb} mods={mods} playerSave={playerSave} onSave={handleUpdateSave}
              onSaveMounts={handleUpdateMods}
              onSaveStarting={(changes) => {
                const next = { ...mods, newGameChanges: changes.length ? changes : undefined };
                return handleUpdateMods(next);
              }} />}
            {activeTab === 'maps' && <MapEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods}
              selectedMapId={studioMap} onSelectMap={(id) => { closeNpcPractice(); setStudioMap(id); }} onTestMap={testMap}
              onTestNpc={testNpc} onTestEncounter={testEncounter} />}
            {activeTab === 'scripts' && <ScriptEditor gameDb={gameDb} mods={mods} onUpdateMods={handleUpdateMods} onTestNpc={testNpc}
              onOpenMap={openStudioMap} />}
            <Suspense fallback={<p role="status">Đang tải mục quản lý…</p>}>
              {activeTab === 'npcs' && <NpcManager gameDb={gameDb} mods={mods} onSave={handleUpdateMods}
                onOpenMap={openStudioMap} onOpenStory={() => navigateStudio('scripts')} onTestNpc={testNpc} />}
              {activeTab === 'mounts' && <MountManager mods={mods} onSave={handleUpdateMods} />}
              {activeTab === 'native' && <NativeDataManager mods={mods} onSave={handleUpdateMods} onNavigate={navigateStudio} />}
            </Suspense>
            {activeTab === 'assets' && <AssetManager mods={mods} onUpdateMods={handleUpdateMods} />}
            {activeTab === 'data' && <DataManager gameDb={originalDb} mods={mods} playerSave={playerSave} onUpdateMods={handleUpdateMods} />}
            {npcPractice && <section className="panel studio-pet-playtest" ref={npcTestRef}
              aria-label={npcPractice.encounter ? 'Trận thử hoang dã' : 'Chơi thử NPC'}>
              <header className="studio-toolbar"><div><h2>{npcPractice.encounter ? 'Trận thử hoang dã' : 'Chơi thử NPC trên bản đồ'}</h2>
                <p className="muted">{npcPractice.encounter ? 'Phẩm chất ' + npcPractice.encounter.quality
                  : 'Dùng Tương tác để nói chuyện và kiểm tra bản nháp.'}</p></div>
                <button className="btn btn-secondary" type="button" onClick={closeNpcPractice}>Đóng bản đồ thử</button>
              </header>
              <GamePlayer key={npcPractice.id} gameDb={gameDb} mods={npcPractice.mods} testing embeddedTest playerSave={npcPractice.save}
                studioEncounter={npcPractice.encounter} studioRoomId={npcPractice.roomId}
                onUpdateSave={(save) => setNpcPractice((current) => current?.id === npcPractice.id ? { ...current, save } : current)} />
            </section>}
          </div>
        </main>
      )}
    </div>
  );
}

export default App;
