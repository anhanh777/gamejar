import { useEffect, useState } from 'react';
import { PawPrint, RotateCcw, Save } from 'lucide-react';
import type { StudioModState } from '../types/game';
import { loadOriginalData, readOriginalScene, readOriginalTable } from '../services/originalData';
import { isNativeScene } from '../services/nativeEdits';

const ridePath = 'data/script/petRide.mid';
// game.k.U reads petRide using l[scene] + room. Only scenes covered by l have room labels here.
const roomOffsets = [0, 2, 9, 17, 25, 38, 45, 47, 60, 67, 75, 90];
const mounts = [
  { name: 'Lục đi điểu', reward: 'Nguyên Mộc Thành Nhất', effect: 'Tăng tốc di chuyển' },
  { name: 'Hư không hành giả', reward: 'Hắc Thạch Thành Nhị', effect: 'Tăng tốc, tránh gặp địch' },
  { name: 'Hải âu', reward: 'Bạch Long Thành', effect: 'Tuyến đường lên Thiên Giới' },
  { name: 'Nham sơn long', reward: 'Bạch Long Thành Hữu', effect: 'Phá một số chướng ngại, tránh gặp địch' },
];

async function loadMountData() {
  const source = await loadOriginalData();
  const table = readOriginalTable(ridePath, source.read(ridePath))?.[0] as number[][] | undefined;
  if (!table) throw new Error('Không đọc được bảng thú cưỡi.');
  const rooms = source.files.filter(({ path }) => isNativeScene(path)).flatMap(({ path }) => {
    const scene = Number(path.slice('data/event/scene_'.length, -4));
    const offset = roomOffsets[scene];
    if (offset === undefined) return [];
    return readOriginalScene(source.read(path)).flatMap((room) => {
      const row = offset + room.id;
      if (!table[row]) return [];
      return [{ row, scene, id: room.id, name: room.name, mapId: room.mapId }];
    });
  }).sort((a, b) => a.row - b.row);
  return { table, rooms };
}

export default function MountManager({ mods, onSave }: {
  mods: StudioModState;
  onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadMountData>>>();
  const [row, setRow] = useState<number>();
  const [changes, setChanges] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let active = true;
    void loadMountData().then((value) => { if (active) setData(value); },
      (error) => { if (active) setStatus(error instanceof Error ? error.message : 'Không tải được thú cưỡi.'); });
    return () => { active = false; };
  }, []);

  if (!data) return <p role="status">{status || 'Đang tải quyền cưỡi từ JAR…'}</p>;
  const current = row ?? data.rooms[0]?.row;
  if (current === undefined) return <p className="muted">Chưa có phòng để chỉnh quyền cưỡi.</p>;
  const { table, rooms } = data;
  const saved = mods.nativeEdits?.[ridePath] ?? {};
  const dirty = Object.keys(changes).length > 0;

  function change(column: number, value: number) {
    const key = '0:' + current + ':' + column;
    setChanges((previous) => {
      const next = { ...previous };
      if (value === (saved[key] ?? table[current][column])) delete next[key];
      else next[key] = value;
      return next;
    });
    setStatus('');
  }

  async function apply() {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const edits = { ...saved };
      for (const [key, value] of Object.entries(changes)) {
        const [, record, column] = key.split(':').map(Number);
        if (value === table[record][column]) delete edits[key];
        else edits[key] = value;
      }
      const nativeEdits = { ...mods.nativeEdits };
      if (Object.keys(edits).length) nativeEdits[ridePath] = edits;
      else delete nativeEdits[ridePath];
      if (await onSave({ ...mods, nativeEdits: Object.keys(nativeEdits).length ? nativeEdits : undefined })) {
        setChanges({});
        setStatus('Đã lưu quyền cưỡi vào gói mod.');
      }
    } finally {
      setSaving(false);
    }
  }

  return <section className="studio-card panel">
    <div className="studio-toolbar">
      <div><h2>Quyền cưỡi theo phòng</h2><small>Áp dụng khi đóng gói JAR. Điều khiển cưỡi vẫn chạy trong JAR.</small></div>
      <label className="settings-field">Phòng JAR<select value={current} onChange={(event) => setRow(Number(event.target.value))}>
        {rooms.map((room) => <option key={room.row} value={room.row}>{room.name} · Map #{room.mapId} · {room.scene}/{room.id}</option>)}
      </select></label>
    </div>
    <div className="studio-record-grid">
      {mounts.map(({ name, effect, reward }, column) => {
        const key = '0:' + current + ':' + column;
        const value = changes[key] ?? saved[key] ?? table[current][column];
        return <article key={name} className="studio-card panel">
          <h3 className="mount-name"><PawPrint size={17} aria-hidden="true" /> {name}</h3>
          <span>{effect}</span><small>Nhận dây cương ở {reward}</small>
          <label className="mount-toggle"><input type="checkbox" checked={value === 2} disabled={saving}
            onChange={(event) => change(column, event.target.checked ? 2 : 1)} /> Cho phép cưỡi</label>
        </article>;
      })}
    </div>
    <div className="sheet-actions">
      <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={() => void apply()}><Save size={16} /> Lưu quyền cưỡi</button>
      <button type="button" className="btn btn-secondary" disabled={saving}
        onClick={() => mounts.forEach((_, column) => change(column, table[current][column]))}>
        <RotateCcw size={16} /> Dùng quyền gốc của phòng
      </button>
      {dirty && <button type="button" className="btn btn-quiet" disabled={saving} onClick={() => setChanges({})}>Hủy bản nháp</button>}
    </div>
    {status && <p role="status">{status}</p>}
  </section>;
}
