import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { StudioModState, StudioTab } from '../types/game';
import { OriginalDataBrowser } from './OriginalDataBrowser';

const sections: { title: string; detail: string; tab?: StudioTab; status: string }[] = [
  { title: 'Vật phẩm', detail: 'Sửa thuộc tính vật phẩm gốc. Vật phẩm mới và xóa vật phẩm gốc chưa đóng gói được.',
    tab: 'items', status: 'Studio và một phần JAR' },
  { title: 'Sủng vật và tiến hóa', detail: 'Loài, chỉ số, ảnh chiến đấu, kỹ năng học và nhánh tiến hóa. Bản JAR dùng giới hạn của công cụ build.',
    tab: 'pets', status: 'Studio và một phần JAR' },
  { title: 'Hệ, chiêu và hiệu ứng', detail: 'Hồ sơ chiêu, biểu tượng, khung hiệu ứng và trận thử. Hiệu ứng mới dùng tác dụng của mẫu JAR đã chọn.',
    tab: 'skills', status: 'Studio và một phần JAR' },
  { title: 'Bản đồ và gặp hoang dã', detail: 'Ô bản đồ, điểm chuyển, NPC và cấu hình gặp hoang dã theo phòng.',
    tab: 'maps', status: 'Studio và một phần JAR' },
  { title: 'Cốt truyện, NPC và nhiệm vụ', detail: 'Hội thoại, NPC tùy chỉnh, nhiệm vụ đi–về. Tab này bổ sung văn bản cảnh và nội dung nhật ký gốc.',
    tab: 'scripts', status: 'Studio và một phần JAR' },
  { title: 'Dữ liệu khi chơi mới', detail: 'Cấu hình đội hình, vật phẩm và số dư. Khả năng đóng gói tùy loại thay đổi.',
    tab: 'mod', status: 'Studio và một phần JAR' },
  { title: 'Ảnh, sprite và giao diện', detail: 'Ảnh riêng cho các mục được hỗ trợ nằm ở Kho Ảnh. Tài nguyên gốc của JAR có thể tra cứu theo tệp.',
    tab: 'assets', status: 'Tùy tài nguyên' },
  { title: 'Bố trí và hiển thị chiến đấu', detail: 'Sửa các giá trị tọa độ gốc của nhân vật, vị trí chiến đấu và số sát thương trong kho tệp.',
    status: 'Xuất được sang JAR' },
  { title: 'Màu nền và cưỡi sủng vật', detail: 'Đổi màu nền theo phòng và quyền cưỡi theo từng nhóm sủng vật trong kho tệp.',
    status: 'Xuất được sang JAR' },
  { title: 'Điều kiện cốt truyện', detail: 'Tra cứu sự kiện, điều kiện nhiệm vụ, hiệu ứng trạng thái và bảng trận NPC.',
    status: 'Tra cứu dữ liệu gốc' },
  { title: 'Âm thanh và tệp giao diện', detail: 'Tìm và tải tài nguyên gốc theo đường dẫn.',
    status: 'Tra cứu dữ liệu gốc' },
];

interface Props {
  mods: StudioModState;
  onSave: (next: StudioModState) => Promise<boolean>;
  onNavigate: (tab: StudioTab) => void;
}

export function NativeDataManager({ mods, onSave, onNavigate }: Props) {
  const [view, setView] = useState<'overview' | 'files'>('overview');
  return <div className="script-editor">
    <nav className="mode-switch sheet-tabs" aria-label="Quản lý dữ liệu JAR">
      <button type="button" className="mode-button" aria-pressed={view === 'overview'} onClick={() => setView('overview')}>Danh mục quản lý</button>
      <button type="button" className="mode-button" aria-pressed={view === 'files'} onClick={() => setView('files')}>Tệp và bản ghi</button>
    </nav>
    {view === 'overview' ? <div className="studio-cards">
      {sections.map(({ title, detail, tab, status }) => <section className="studio-card panel" key={title}>
        <h2>{title}</h2>
        <p className="muted">{status}</p>
        <p>{detail}</p>
        <button type="button" className="btn btn-secondary" onClick={() => tab ? onNavigate(tab) : setView('files')}>
          {tab ? 'Mở mục quản lý' : 'Mở kho tệp'} <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </section>)}
    </div> : <OriginalDataBrowser edits={mods.nativeEdits}
      onSave={(edits) => onSave({ ...mods, nativeEdits: Object.keys(edits).length ? edits : undefined })} />}
  </div>;
}
