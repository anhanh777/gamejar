import { Gamepad2, MapPin, Play, Plus, Wrench } from 'lucide-react';
import { GameDatabase, GameEntry, PlayerSaveState } from '../types/game';

interface GamePortalProps {
  games: GameEntry[];
  gameDb: GameDatabase;
  playerSave: PlayerSaveState;
  hasSave: boolean;
  hasBrowserJar: boolean;
  onOpen: (game: GameEntry, mode: 'new' | 'continue' | 'studio' | 'jar') => void;
}

export function GamePortal({ games, gameDb, playerSave, hasSave, hasBrowserJar, onOpen }: GamePortalProps) {
  const area = gameDb.chs[384 + playerSave.mapId] ?? 'Map #' + playerSave.mapId;
  return (
    <main className="portal-page">
      <header className="portal-bar">
        <span className="brand-button"><Gamepad2 size={23} aria-hidden="true" /> GameHub Studio</span>
      </header>
      {games.filter((game) => game.playable).map((game) => (
        <section className="portal-hero panel" key={game.id} aria-label={game.title}>
          <div className="portal-content">
            <img src={game.iconUrl} alt="" className="portal-icon pixel-canvas" />
            <h1>{game.title}</h1>
            <p>Chỉnh sửa dữ liệu, chơi thử và xuất gói mod để nạp vào JAR.</p>
            {hasSave && (
              <div className="save-summary">
                <MapPin size={20} aria-hidden="true" />
                <div><strong>{area}</strong><br /><span>Lưu lần cuối {new Date(playerSave.savedAt).toLocaleString('vi-VN')}</span></div>
              </div>
            )}
            <div className="portal-actions">
              <button className="btn btn-primary" onClick={() => onOpen(game, 'studio')}><Wrench size={18} /> Mở Studio</button>
              {hasSave && <button className="btn btn-secondary" onClick={() => onOpen(game, 'continue')}><Play size={18} /> Chơi tiếp bản web</button>}
              <button className="btn btn-secondary" onClick={() => onOpen(game, 'new')}>
                {hasSave ? <Plus size={18} /> : <Play size={18} />} {hasSave ? 'Chơi thử mới' : 'Chơi thử bản web'}
              </button>
              {hasBrowserJar && <button className="btn btn-secondary" onClick={() => onOpen(game, 'jar')}><Gamepad2 size={18} /> Đối chiếu JAR</button>}
            </div>
          </div>
          <div className="portal-art" aria-hidden="true">
            <img className="pixel-canvas" src="/assets/tex/menu.png" alt="" />
          </div>
        </section>
      ))}
    </main>
  );
}
