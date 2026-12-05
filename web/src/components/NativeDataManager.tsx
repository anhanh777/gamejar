import { useState } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { StudioModState, StudioTab } from '../types/game';
import type { NativeEdits } from '../services/nativeEdits';
import { OriginalDataBrowser } from './OriginalDataBrowser';

type Section = { title: string; detail: string } & (
  { tab: StudioTab } | { path?: string; group?: string; editable?: boolean }
);

const groups: { id: string; label: string; sections: Section[] }[] = [
  { id: 'travel', label: 'Map & di chuyển', sections: [
    { title: 'Bản đồ và cổng', detail: 'Sửa ô, va chạm, cổng đi và cổng về trên các map hiện có.', tab: 'maps' },
    { title: 'Sủng vật hoang dã', detail: 'Chọn phòng để sửa nhóm pet, cấp độ và phẩm chất.', tab: 'maps' },
    { title: 'Dịch chuyển và bến tàu', detail: 'Tra cứu giao diện gốc. Tuyến đường và điều kiện mở vẫn nằm trong JAR.', path: 'data/ui/transmit.ui' },
    { title: 'Tệp bản đồ và bộ ô', detail: 'Tra cứu và tải tài nguyên bản đồ gốc.', group: 'map' },
  ] },
  { id: 'story', label: 'NPC & nhiệm vụ', sections: [
    { title: 'Danh mục NPC', detail: 'Quản lý NPC Studio và tra cứu nhân vật gốc theo phòng.', tab: 'npcs' },
    { title: 'Cốt truyện và hội thoại', detail: 'Sửa nhật ký, hội thoại và pet trong các sự kiện hỗ trợ.', tab: 'scripts' },
    { title: 'Điều kiện nhiệm vụ bảng tin', detail: 'Xem các mã liên kết của nhiệm vụ trong JAR.', path: 'data/script/bqTask.mid' },
    { title: 'Cảnh và sự kiện', detail: 'Xem nhân vật và các lệnh. Sửa những đoạn hội thoại đã nhận diện.', group: 'event', editable: true },
  ] },
  { id: 'items', label: 'Vật phẩm & cửa hàng', sections: [
    { title: 'Danh mục vật phẩm', detail: 'Sửa thuộc tính, giá và biểu tượng vật phẩm.', tab: 'items' },
    { title: 'Dữ liệu khi chơi mới', detail: 'Cấu hình đội hình, vật phẩm và số dư khởi đầu.', tab: 'mod' },
    { title: 'Cửa hàng', detail: 'Tra cứu giao diện cửa hàng gốc. Danh sách bán theo NPC vẫn nằm trong JAR.', path: 'data/ui/shopbuy.ui' },
    { title: 'Rương và chìa khóa', detail: 'Tra cứu giao diện rương gốc. Vị trí và phần thưởng vẫn nằm trong sự kiện JAR.', path: 'data/ui/openbox.ui' },
  ] },
  { id: 'pets', label: 'Sủng vật & thú cưỡi', sections: [
    { title: 'Hồ sơ sủng vật', detail: 'Sửa chỉ số, ảnh, chiêu học và các dạng tiến hóa.', tab: 'pets' },
    { title: 'Thú cưỡi', detail: 'Xem dây cương và chỉnh quyền cưỡi theo phòng.', tab: 'mounts' },
    { title: 'Sổ sưu tập gốc', detail: 'Tra cứu giao diện sổ theo dõi sủng vật trong JAR.', path: 'data/ui/petmap.ui' },
  ] },
  { id: 'battle', label: 'Kỹ năng & chiến đấu', sections: [
    { title: 'Hệ, kỹ năng và hiệu ứng', detail: 'Quản lý chiêu, biểu tượng, ảnh động và trận thử.', tab: 'skills' },
    { title: 'Trận NPC và boss', detail: 'Tra cứu bảng trận JAR. Đổi pet ở những sự kiện hỗ trợ trong Cốt truyện.', path: 'data/script/battleNpc.mid' },
    { title: 'Hiệu ứng trạng thái', detail: 'Tra cứu bảng hiệu ứng gốc trong JAR.', path: 'data/script/bufDebuf.mid' },
    { title: 'Vị trí trong trận', detail: 'Chỉnh giá trị tọa độ chiến đấu gốc.', path: 'data/script/pos.mid', editable: true },
    { title: 'Màu nền theo phòng', detail: 'Chỉnh màu RGB ở các bản ghi có nền màu.', path: 'data/script/backPic.mid', editable: true },
  ] },
  { id: 'media', label: 'Ảnh, giao diện & âm thanh', sections: [
    { title: 'Kho Ảnh Studio', detail: 'Tải và quản lý ảnh dùng cho các hồ sơ.', tab: 'assets' },
    { title: 'Sprite JAR', detail: 'Tra cứu và tải tài nguyên sprite gốc.', group: 'spr' },
    { title: 'Giao diện JAR', detail: 'Tra cứu tệp menu và màn hình gốc.', group: 'ui' },
    { title: 'Âm thanh JAR', detail: 'Tra cứu và tải nhạc hoặc âm thanh gốc.', group: 'sound' },
  ] },
];

interface Props {
  mods: StudioModState;
  onSave: (next: StudioModState) => Promise<boolean>;
  onNavigate: (tab: StudioTab) => void;
}

export default function NativeDataManager({ mods, onSave, onNavigate }: Props) {
  const [view, setView] = useState('overview');
  const [opened, setOpened] = useState<Exclude<Section, { tab: StudioTab }>>();
  const current = groups.find(({ id }) => id === view);
  const saveEdits = (edits: NativeEdits) =>
    onSave({ ...mods, nativeEdits: Object.keys(edits).length ? edits : undefined });

  return <div className="script-editor">
    <nav className="mode-switch sheet-tabs native-sections" aria-label="Quản lý dữ liệu JAR">
      {[{ id: 'overview', label: 'Danh mục quản lý' }, ...groups, { id: 'files', label: 'Tệp và bản ghi' }].map(({ id, label }) =>
        <button key={id} type="button" className="mode-button" aria-pressed={view === id}
          onClick={() => { setView(id); setOpened(undefined); }}>{label}</button>)}
    </nav>
    {view === 'files' ? <OriginalDataBrowser edits={mods.nativeEdits} onSave={saveEdits} />
      : opened ? <>
        <div className="studio-toolbar">
          <h2>{opened.title}</h2>
          <button type="button" className="btn btn-secondary" onClick={() => setOpened(undefined)}>
            <ArrowLeft size={16} /> Về nhóm quản lý
          </button>
        </div>
        <OriginalDataBrowser key={opened.title} initialPath={opened.path} initialGroup={opened.group}
          edits={mods.nativeEdits} onSave={opened.editable ? saveEdits : undefined} />
      </> : current ? <div className="studio-cards">
        {current.sections.map((entry) => <section className="studio-card panel" key={entry.title}>
          <h2>{entry.title}</h2>
          <p>{entry.detail}</p>
          <button type="button" className="btn btn-secondary"
            onClick={() => 'tab' in entry ? onNavigate(entry.tab) : setOpened(entry)}>
            {'tab' in entry ? 'Mở mục quản lý' : entry.editable ? 'Mở bản ghi để sửa' : 'Tra cứu tệp'}
            <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </section>)}
      </div> : <div className="studio-cards">
        {groups.map((group) => <section className="studio-card panel" key={group.id}>
          <h2>{group.label}</h2>
          <p>{group.sections.map(({ title }) => title).join(' · ')}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setView(group.id)}>
            Mở nhóm <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </section>)}
      </div>}
  </div>;
}
