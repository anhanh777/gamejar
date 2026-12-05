import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import type { MountProfile, StudioModState } from '../types/game';
import { MAX_CUSTOM_JAR_MOUNTS, mountFrameIds } from '../services/mountProfiles';
import { loadStoryPath, type StoryEntry } from '../services/storyPath';
import { MountRidePreview } from './MountAnimationPreview';

export default function MountModEditor({ mods, onSave }: {
  mods: StudioModState;
  onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const profiles = (mods.mountProfiles ?? []).filter((mount) => mount.id.startsWith('mount-'));
  const [selected, setSelected] = useState('');
  const [quests, setQuests] = useState<StoryEntry[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void loadStoryPath().then(({ main }) => { if (active) setQuests(main); }, () => {
      if (active) setError('Không tải được tên nhiệm vụ. Bạn vẫn có thể chọn theo mã mốc.');
    });
    return () => { active = false; };
  }, []);
  const profile = profiles.find(({ id }) => id === selected) ?? profiles[0];
  if (!profile) return <p>Tạo thú mới và tải bộ khung ở tab Thú cưỡi để thiết lập cách nhận trong JAR.</p>;

  return <section className="save-mod-form" aria-label="Mod thú cưỡi">
    <label>Thú cưỡi tự tạo<select value={profile.id} onChange={(event) => setSelected(event.target.value)}>
      {profiles.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
    </select></label>
    <MountGrantForm key={profile.id} profile={profile} mods={mods} quests={quests} onSave={onSave} />
    {error && <p className="muted">{error}</p>}
  </section>;
}

function MountGrantForm({ profile, mods, quests, onSave }: {
  profile: MountProfile; mods: StudioModState; quests?: StoryEntry[]; onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const [mode, setMode] = useState(profile.acquisition?.mode ?? 'disabled');
  const [milestone, setMilestone] = useState(profile.acquisition?.mode === 'story' ? profile.acquisition.milestone : 1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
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
        entry.id === profile.id ? { ...entry, acquisition } : entry) })) setStatus('Đã lưu cách nhận thú cưỡi. Xuất JSON để đóng gói JAR.');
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
    <p className="muted">Trong JAR, mở menu thú cưỡi và dùng phím Lên/Xuống để đổi trang. Thú tự tạo dùng quyền cưỡi theo phòng của Lục đi điểu. Save cũ đủ điều kiện vẫn có thể nhận thú.</p>
    {mode !== 'disabled' && !ready && <p role="alert">Tải ít nhất một bộ khung ở tab Thú cưỡi trước khi xuất sang JAR.</p>}
    {mode !== 'disabled' && limit && <p role="alert">Mỗi gói JAR hỗ trợ tối đa {MAX_CUSTOM_JAR_MOUNTS} thú cưỡi tự tạo.</p>}
    {ready && <MountRidePreview profile={profile} images={mods.customAssets} />}
    <div className="sheet-actions"><button type="button" className="btn btn-primary"
      disabled={busy || (mode !== 'disabled' && (!ready || limit))} onClick={() => void save()}><Save size={16} /> Lưu cách nhận</button></div>
    {status && <p role="status">{status}</p>}
  </>;
}
