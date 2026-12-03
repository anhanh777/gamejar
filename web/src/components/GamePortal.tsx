import React from 'react';
import { Play, Wrench, Gamepad2, Sparkles, HardDrive } from 'lucide-react';
import { GameEntry, PlayerSaveState, StudioTab } from '../types/game';

interface GamePortalProps {
  games: GameEntry[];
  playerSave: PlayerSaveState;
  onSelectGame: (game: GameEntry, initialTab: StudioTab) => void;
}

export const GamePortal: React.FC<GamePortalProps> = ({
  games,
  playerSave,
  onSelectGame,
}) => {
  return (
    <div style={{ maxWidth: 1120, margin: '0 auto', padding: '36px 20px' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 36,
          paddingBottom: 24,
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #f97316, #dc2626)',
              display: 'grid',
              placeItems: 'center',
              boxShadow: '0 8px 24px rgba(249,115,22,0.3)',
            }}
          >
            <Gamepad2 size={26} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>
              GameHub Studio
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
              Cổng chơi game &amp; chỉnh sửa nội dung (Deploy Vercel)
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            padding: '10px 14px',
            borderRadius: 10,
            fontSize: 13,
          }}
        >
          <HardDrive size={16} color="var(--success)" />
          <span>
            Save gần nhất: <strong>Map #{playerSave.mapId}</strong> ·{' '}
            {playerSave.gold.toLocaleString()} Vàng
          </span>
        </div>
      </header>

      <section>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 18,
            color: 'var(--text-muted)',
            fontSize: 13,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
          }}
        >
          <Sparkles size={15} color="var(--accent)" />
          Danh sách Game ({games.length})
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: 20,
          }}
        >
          {games.map((game) => (
            <div
              key={game.id}
              style={{
                background: 'var(--bg-panel)',
                border: '1px solid var(--border)',
                borderRadius: 14,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                transition: 'transform 0.15s ease, border-color 0.15s ease',
              }}
            >
              <div
                style={{
                  height: 170,
                  background: '#0b1220',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  borderBottom: '1px solid var(--border)',
                  padding: 16,
                }}
              >
                <img
                  src={game.coverUrl}
                  alt={game.title}
                  className="pixel-canvas"
                  style={{
                    maxHeight: '100%',
                    maxWidth: '100%',
                    objectFit: 'contain',
                  }}
                />
                <span
                  className="badge"
                  style={{ position: 'absolute', top: 12, right: 12 }}
                >
                  {game.version}
                </span>
              </div>

              <div style={{ padding: 20, flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img
                    src={game.iconUrl}
                    alt=""
                    className="pixel-canvas"
                    style={{ width: 32, height: 32, borderRadius: 6 }}
                  />
                  <div>
                    <h2 style={{ fontSize: 17, fontWeight: 700 }}>{game.title}</h2>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{game.subtitle}</p>
                  </div>
                </div>

                <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55, flex: 1 }}>
                  {game.description}
                </p>

                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    marginTop: 8,
                    paddingTop: 14,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  {game.playable ? (
                    <>
                      <button
                        className="btn btn-primary"
                        style={{ flex: 1, justifyContent: 'center' }}
                        onClick={() => onSelectGame(game, 'player')}
                      >
                        <Play size={16} />
                        Chơi ngay
                      </button>
                      <button
                        className="btn btn-secondary"
                        onClick={() => onSelectGame(game, 'items')}
                        title="Mở Studio chỉnh sửa vật phẩm, map, sủng vật"
                      >
                        <Wrench size={16} />
                        Studio
                      </button>
                    </>
                  ) : (
                    <button
                      className="btn btn-secondary"
                      style={{ flex: 1, justifyContent: 'center', opacity: 0.6, cursor: 'not-allowed' }}
                      disabled
                    >
                      Sẵn sàng thêm game mới
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
