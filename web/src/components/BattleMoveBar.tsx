import { useEffect, useRef, useState } from 'react';
import { Info, Shield, Sparkles, Swords } from 'lucide-react';
import { drawSpriteThumbnail, LoadedSprite } from '../services/spriteRenderer';

export interface BattleMove {
  id?: number;
  name: string;
  damage: number;
  detail: string;
  guard?: boolean;
  remaining?: number;
  frame?: number;
}

export function BattleMoveBar({ moves, sprite, busy, onAttack }: {
  moves: BattleMove[];
  sprite?: LoadedSprite;
  busy: boolean;
  onAttack: (id?: number) => void;
}) {
  const [preview, setPreview] = useState<string | number>();
  const active = busy ? undefined : moves.find((move) => (move.id ?? 'basic') === preview);
  const describe = (move: BattleMove) => move.guard ? 'Đỡ đòn' : `Dự kiến trừ ${move.damage} HP`;

  return <div className="battle-moves" onKeyDown={(event) => {
    if (event.key === 'Escape') setPreview(undefined);
  }}>
    {active && <div className="battle-move-tooltip" role="tooltip">
      <strong>{active.name} · {describe(active)}</strong>
      <p>{active.detail}</p>
    </div>}
    <div className="battle-move-strip" role="group" aria-label="Đánh thường và kỹ năng">
      {moves.map((move) => {
        const key = move.id ?? 'basic';
        const Icon = move.guard ? Shield : move.id === undefined ? Swords : Sparkles;
        const detail = `${describe(move)}. ${move.detail}${move.remaining === undefined ? '' : ` Còn ${move.remaining} lượt.`}`;
        return <div key={key} className="battle-move" onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setPreview(key);
        }} onPointerLeave={(event) => {
          if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) setPreview(undefined);
        }} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setPreview(undefined);
        }}>
          <button type="button" className="battle-move-button" data-basic={move.id === undefined}
            aria-description={detail} aria-disabled={busy || move.remaining === 0}
            onFocus={() => setPreview(key)} onClick={() => {
              if (busy || move.remaining === 0) return;
              setPreview(undefined);
              onAttack(move.id);
            }}>
            <span className="battle-move-image">
              {sprite && !move.guard && move.frame !== undefined ? <MoveThumbnail sprite={sprite} frame={move.frame} /> : <Icon size={21} aria-hidden="true" />}
            </span>
            <strong>{move.name}</strong>
            <small>{move.remaining === undefined ? 'Không tốn lượt' : `${move.remaining} lượt`}</small>
          </button>
          <button type="button" className="battle-move-info" aria-label={`Thông tin ${move.name}`} aria-description={detail}
            onFocus={() => setPreview(key)} onClick={() => setPreview(key)}><Info size={15} aria-hidden="true" /></button>
        </div>;
      })}
    </div>
  </div>;
}

function MoveThumbnail({ sprite, frame }: { sprite: LoadedSprite; frame: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, 34, 34);
    drawSpriteThumbnail(context, sprite, frame, 34);
  }, [sprite, frame]);
  return <canvas ref={ref} width={34} height={34} className="pixel-canvas" aria-hidden="true" />;
}
