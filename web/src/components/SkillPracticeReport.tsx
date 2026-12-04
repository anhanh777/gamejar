export type PracticeStatus = { id: number; name: string; turns: number; kind: 'buff' | 'debuff' };

export type PracticeEntry = { side: 'ally' | 'enemy'; name: string } & (
  | { type: 'tick' }
  | { type: 'move'; predicted: number; damage: number; critical: boolean; missed: boolean;
      healed: number; reflected: number; remaining?: number; applied?: PracticeStatus & { side: 'ally' | 'enemy' } }
);

const sideName = { ally: 'Pet của bạn', enemy: 'Đối thủ' };

export function SkillPracticeReport({ entries, effects, playing }: {
  entries: PracticeEntry[];
  effects?: { ally: PracticeStatus[]; enemy: PracticeStatus[] };
  playing: boolean;
}) {
  return <section className="skill-practice-report panel" aria-label="Kết quả từng đòn">
    <h3>Kết quả từng đòn</h3>
    {playing && <p className="muted">Đang xử lý lượt…</p>}
    {effects && !playing && <div className="skill-practice-statuses" aria-label="Trạng thái hiện tại">
      {(['ally', 'enemy'] as const).map((side) => <div key={side}>
        <strong>{sideName[side]}</strong>
        <div className="battle-statuses">
          {effects[side].length ? effects[side].map((effect) => <span key={effect.kind + effect.id} data-kind={effect.kind}>
            {effect.name} · Còn {effect.turns} lượt
          </span>) : <small>Chưa có trạng thái</small>}
        </div>
      </div>)}
    </div>}
    {entries.length ? <PracticeHitList entries={entries} /> : <p className="muted">Dùng một đòn để xem kết quả.</p>}
  </section>;
}

export function PracticeHitList({ entries }: { entries: PracticeEntry[] }) {
  return <ol className="skill-practice-hits" aria-label="Các đòn đã thực hiện">
      {[...entries].reverse().map((entry, index) => <li key={entries.length - index} data-side={entry.side}>
        <div><small>{sideName[entry.side]}</small> <strong>{entry.name}</strong></div>
        {entry.type === 'move' && <>
          <div className="skill-practice-damage"><span>Dự kiến <b>{entry.predicted} HP</b></span>
            <span>Thực tế <b>{entry.damage} HP</b>{entry.missed ? ' · Hụt' : entry.critical ? ' · Chí mạng' : ''}</span>
          </div>
          {entry.applied && <div>{entry.applied.name} lên {sideName[entry.applied.side].toLocaleLowerCase('vi')}
            {' · Áp dụng '}{entry.applied.turns} lượt</div>}
          {entry.healed > 0 && <div>Hồi {entry.healed} HP</div>}
          {entry.reflected > 0 && <div>Dội lại {entry.reflected} HP</div>}
          {entry.remaining !== undefined && <small>Còn {entry.remaining} lượt dùng chiêu</small>}
        </>}
      </li>)}
  </ol>;
}
