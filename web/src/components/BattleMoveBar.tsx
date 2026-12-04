import { useEffect, useRef, useState } from 'react';
import { Info, Swords } from 'lucide-react';
import { drawSkillIcon, loadSkillArt } from '../services/skillEffects';

export interface BattleMove {
  id?: number;
  spriteId?: number;
  iconUrl?: string;
  name: string;
  damage: number;
  detail: string;
  guard?: boolean;
  remaining?: number;
}

export function BattleMoveBar({ moves, busy, onAttack }: {
  moves: BattleMove[];
  busy: boolean;
  onAttack: (id?: number) => void;
}) {
  const [preview, setPreview] = useState<string | number>();
  const active = busy ? undefined : moves.find((move) => (move.id ?? 'basic') === preview);
  const describe = (move: BattleMove) => move.guard ? 'Hiệu ứng trạng thái' : `Dự kiến trừ ${move.damage} HP`;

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
        const detail = `${describe(move)}. ${move.detail}${move.remaining === undefined ? '' : ` Còn ${move.remaining} lượt.`}`;
        return <div key={key} className="battle-move" onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setPreview(key);
        }} onPointerLeave={(event) => {
          if (event.pointerType === 'mouse' && !event.currentTarget.contains(document.activeElement)) setPreview(undefined);
        }} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setPreview(undefined);
        }}>
          <button type="button" className="battle-move-button" data-basic={move.id === undefined}
            data-element={move.id === undefined ? undefined : Math.floor(move.id / 10)}
            aria-label={move.name} aria-description={detail} aria-disabled={busy || move.remaining === 0}
            onFocus={() => setPreview(key)} onClick={() => {
              if (busy || move.remaining === 0) return;
              setPreview(undefined);
              onAttack(move.id);
            }}>
            <span className="battle-move-image">
              {move.id === undefined ? <Swords size={24} aria-hidden="true" /> : <SkillThumbnail id={move.spriteId ?? move.id} imageUrl={move.iconUrl} />}
            </span>
            <strong>{move.name}</strong>
            <small className="battle-move-charge" aria-hidden="true">{move.remaining ?? '∞'}</small>
          </button>
          <button type="button" className="battle-move-info" aria-label={`Thông tin ${move.name}`} aria-description={detail}
            onFocus={() => setPreview(key)} onClick={() => setPreview(key)}><Info size={15} aria-hidden="true" /></button>
        </div>;
      })}
    </div>
  </div>;
}

export function SkillThumbnail({ id, imageUrl }: { id: number; imageUrl?: string }) {
  const [failed, setFailed] = useState<string>();
  const custom = Boolean(imageUrl && imageUrl !== failed);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) return;
    let cancelled = false;
    drawSkillIcon(context, id, null);
    void loadSkillArt(Math.floor(id / 10)).then((sprite) => {
      if (cancelled) return;
      context.clearRect(0, 0, 32, 32);
      drawSkillIcon(context, id, sprite);
    });
    return () => { cancelled = true; };
  }, [id, custom]);
  if (custom) return <img src={imageUrl} className="skill-thumbnail pixel-canvas" width={32} height={32} alt=""
    onError={() => setFailed(imageUrl)} />;
  return <canvas ref={ref} width={32} height={32} className="pixel-canvas" aria-hidden="true" />;
}
