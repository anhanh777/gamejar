import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import type { MountProfile, StudioModState } from '../types/game';
import { MAX_CUSTOM_JAR_MOUNTS, mountFrameIds, mountRoomKey, mountRoomOffsets, type MountRoom } from '../services/mountProfiles';
import { loadStoryPath, type StoryEntry, type StoryRoom } from '../services/storyPath';
import { loadOriginalData, readOriginalTable } from '../services/originalData';
import { MountRidePreview } from './MountAnimationPreview';

export default function MountModEditor({ mods, onSave }: {
  mods: StudioModState;
  onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const profiles = (mods.mountProfiles ?? []).filter((mount) => mount.id.startsWith('mount-'));
  const [selected, setSelected] = useState('');
  const [quests, setQuests] = useState<StoryEntry[]>();
  const [rooms, setRooms] = useState<StoryRoom[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void Promise.all([loadStoryPath(), loadOriginalData()]).then(([story, source]) => {
      if (!active) return;
      const path = 'data/script/petRide.mid';
      const permissions = readOriginalTable(path, source.read(path))?.[0];
      if (!permissions) throw new Error('Thiếu bảng quyền cưỡi trong JAR.');
      setQuests(story.main);
      setRooms([...story.rooms.values()].filter(({ scene, room }) =>
        mountRoomOffsets[scene] !== undefined && permissions[mountRoomOffsets[scene] + room.id] !== undefined));
    }).catch(() => {
      if (active) setError('Không tải được danh sách phòng JAR. Tải lại trang để chỉnh quyền theo phòng.');
    });
    return () => { active = false; };
  }, []);
  const profile = profiles.find(({ id }) => id === selected) ?? profiles[0];
  if (!profile) return <p>Tạo thú mới và tải bộ khung ở tab Thú cưỡi để thiết lập cách nhận trong JAR.</p>;

  return <section className="save-mod-form" aria-label="Mod thú cưỡi">
    <label>Thú cưỡi tự tạo<select value={profile.id} onChange={(event) => setSelected(event.target.value)}>
      {profiles.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
    </select></label>
    <MountGrantForm key={profile.id} profile={profile} mods={mods} quests={quests} rooms={rooms} onSave={onSave} />
    {error && <p className="muted">{error}</p>}
  </section>;
}

function MountGrantForm({ profile, mods, quests, rooms, onSave }: {
  profile: MountProfile; mods: StudioModState; quests?: StoryEntry[]; rooms?: StoryRoom[]; onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const [mode, setMode] = useState(profile.acquisition?.mode ?? 'disabled');
  const [milestone, setMilestone] = useState(profile.acquisition?.mode === 'story' ? profile.acquisition.milestone : 1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [inherit, setInherit] = useState(profile.rideRooms === undefined);
  const [rideRooms, setRideRooms] = useState(profile.rideRooms ?? []);
  const ready = mountFrameIds(profile.animations).length > 0;
  const limit = !profile.acquisition &&
    (mods.mountProfiles ?? []).filter((mount) => mount.acquisition).length >= MAX_CUSTOM_JAR_MOUNTS;

  async function save() {
    setBusy(true);
    setStatus('');
    const acquisition = mode === 'disabled' ? undefined : mode === 'start'
      ? { mode: 'start' as const } : { mode: 'story' as const, milestone };
    try {
      if (await onSave({ ...mods, mountProfiles: mods.mountProfiles?.map((entry) =>
        entry.id === profile.id ? { ...entry, acquisition, rideRooms: inherit ? undefined : rideRooms } : entry) })) {
        setStatus('Đã lưu cách nhận và quyền cưỡi. Xuất JSON để đóng gói JAR.');
      }
    } finally {
      setBusy(false);
    }
  }

  return <>
    <label>Cách nhận trong JAR<select value={mode} disabled={busy} onChange={(event) => {
      setMode(event.target.value as typeof mode); setStatus('');
    }}>
      <option value="disabled">Chỉ xem thử trong Studio</option>
      <option value="start">Có sẵn từ đầu</option>
      <option value="story">Khi mở mốc nhiệm vụ chính</option>
    </select></label>
    {mode === 'story' && <label>Mốc nhiệm vụ<select value={milestone} disabled={busy}
      onChange={(event) => setMilestone(Number(event.target.value))}>
      {Array.from({ length: 49 }, (_, id) => <option key={id} value={id}>
        #{id} {quests?.find((quest) => quest.id === id)?.titles.find(Boolean) ?? ''}
      </option>)}
    </select></label>}
    <p className="muted">Trong JAR, dùng phím Lên/Xuống để đổi trang menu thú cưỡi. Save cũ đủ điều kiện vẫn có thể nhận thú.</p>
    <label>Quyền cưỡi theo phòng<select value={inherit ? 'inherit' : 'custom'} disabled={busy}
      onChange={(event) => { setInherit(event.target.value === 'inherit'); setStatus(''); }}>
      <option value="inherit">Theo Lục đi điểu</option>
      <option value="custom">Chỉ các phòng đã chọn</option>
    </select></label>
    {!inherit && <MountRoomPicker rooms={rooms} selected={rideRooms} pending={busy}
      onChange={(next) => { setRideRooms(next); setStatus(''); }} />}
    {mode !== 'disabled' && !ready && <p role="alert">Tải ít nhất một bộ khung ở tab Thú cưỡi trước khi xuất sang JAR.</p>}
    {mode !== 'disabled' && limit && <p role="alert">Mỗi gói JAR hỗ trợ tối đa {MAX_CUSTOM_JAR_MOUNTS} thú cưỡi tự tạo.</p>}
    {ready && <MountRidePreview profile={profile} images={mods.customAssets} />}
    <div className="sheet-actions"><button type="button" className="btn btn-primary"
      disabled={busy || (mode !== 'disabled' && (!ready || limit))} onClick={() => void save()}><Save size={16} /> Lưu cách nhận và quyền cưỡi</button></div>
    {status && <p role="status">{status}</p>}
  </>;
}

function MountRoomPicker({ rooms, selected, pending, onChange }: {
  rooms?: StoryRoom[]; selected: MountRoom[]; pending: boolean; onChange: (rooms: MountRoom[]) => void;
}) {
  const [map, setMap] = useState<number>();
  const maps = new Map<number, StoryRoom[]>();
  for (const entry of rooms ?? []) {
    const group = maps.get(entry.room.mapId);
    if (group) group.push(entry);
    else maps.set(entry.room.mapId, [entry]);
  }
  const options = [...maps.keys()].sort((a, b) => a - b);
  const current = map ?? options[0];
  const visible = maps.get(current) ?? [];
  const selectedKeys = new Set(selected.map(mountRoomKey));
  const visibleKeys = new Set(visible.map(({ scene, room }) => mountRoomKey({ scene, room: room.id })));
  const allowed = visible.filter(({ scene, room }) => selectedKeys.has(mountRoomKey({ scene, room: room.id }))).length;

  function toggle(entries: MountRoom[], enabled: boolean) {
    const keys = new Set(entries.map(mountRoomKey));
    const next = selected.filter((entry) => !keys.has(mountRoomKey(entry)));
    if (enabled) next.push(...entries);
    onChange(next.sort((a, b) => mountRoomKey(a) - mountRoomKey(b)));
  }

  return <section className="pet-frame-editor" aria-label="Phòng được phép cưỡi">
    <p className="muted">{selected.length
      ? selected.length + ' phòng được phép cưỡi. Game sẽ cho xuống thú khi sang phòng ngoài danh sách.'
      : 'Danh sách trống sẽ cấm cưỡi thú này ở mọi phòng.'}</p>
    <label>Map để chọn phòng<select value={current ?? ''} disabled={pending || !options.length}
      onChange={(event) => setMap(Number(event.target.value))}>
      {!options.length && <option value="">Danh sách map JAR chưa có</option>}
      {options.map((id) => {
        const group = maps.get(id) ?? [];
        const checked = group.filter(({ scene, room }) => selectedKeys.has(mountRoomKey({ scene, room: room.id }))).length;
        return <option key={id} value={id}>Map #{id} · {group[0]?.room.name} · {checked}/{group.length} phòng</option>;
      })}
    </select></label>
    {visible.length > 0 && <>
      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" disabled={pending || allowed === visible.length}
          onClick={() => toggle(visible.map(({ scene, room }) => ({ scene, room: room.id })), true)}>Chọn cả map</button>
        <button type="button" className="btn btn-secondary" disabled={pending || !allowed}
          onClick={() => onChange(selected.filter((entry) => !visibleKeys.has(mountRoomKey(entry))))}>Bỏ chọn map</button>
      </div>
      <div className="manager-card-grid">
        {visible.map(({ key, scene, room }) => {
          const entry = { scene, room: room.id };
          return <div className="manager-card" key={key}><label className="mount-toggle">
            <span><input type="checkbox" disabled={pending} checked={selectedKeys.has(mountRoomKey(entry))}
              onChange={(event) => toggle([entry], event.target.checked)} /> {room.name}</span>
            <small>Cảnh {scene} · Phòng {room.id}</small>
          </label></div>;
        })}
      </div>
    </>}
  </section>;
}
