import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { loadOriginalData, readOriginalScene, readOriginalTable } from '../services/originalData';

const sourceGroups = [
  ['event', 'Cảnh và sự kiện'], ['script', 'Bảng dữ liệu'], ['map', 'Bản đồ'],
  ['mod', 'Ô bản đồ'], ['img', 'Ảnh'], ['spr', 'Sprite'], ['tex', 'Họa tiết'],
  ['ui', 'Giao diện'], ['sound', 'Âm thanh'], ['logo', 'Logo'],
];

export function OriginalDataBrowser() {
  const [source, setSource] = useState<Awaited<ReturnType<typeof loadOriginalData>>>();
  const [group, setGroup] = useState('event');
  const [path, setPath] = useState('data/event/scene_0.mid');
  const [roomId, setRoomId] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [hasJarRunner, setHasJarRunner] = useState(false);

  useEffect(() => {
    let active = true;
    loadOriginalData().then((data) => {
      if (active) setSource(data);
    }).catch(() => {
      if (active) setLoadError('Không tải được dữ liệu JAR gốc.');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/j2me-runtime/ready.json', { signal: controller.signal }).then(async (response) => {
      if (response.ok && (await response.json()).runtime === 'freej2me-web') setHasJarRunner(true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  const files = source?.files.filter((file) => file.path.startsWith('data/' + group + '/')) ?? [];
  const file = files.find((entry) => entry.path === path) ?? files[0];
  const selectedPath = file?.path;
  const preview = useMemo(() => {
    if (!source || !selectedPath) return;
    const data = source.read(selectedPath);
    try {
      return /^data\/event\/scene_\d+\.mid$/.test(selectedPath)
        ? { rooms: readOriginalScene(data) }
        : { tables: readOriginalTable(selectedPath, data) };
    } catch {
      return { error: 'Không đọc được nội dung xem trước của tệp này.' };
    }
  }, [source, selectedPath]);

  if (loadError) return <p role="alert">{loadError}</p>;
  if (!source) return <p role="status">Đang tải dữ liệu JAR gốc…</p>;

  const room = preview?.rooms?.find((entry) => entry.id === roomId) ?? preview?.rooms?.[0];
  return <div className="editor-layout">
    <aside className="studio-card panel editor-browser">
      {hasJarRunner && <a className="btn btn-secondary" href="/j2me-runtime/run.html?fractionScale=1&mobile=1"
        target="_blank" rel="noopener">Đối chiếu JAR ở tab riêng</a>}
      <label className="settings-field">Nhóm dữ liệu
        <select value={group} onChange={(event) => { setGroup(event.target.value); setPath(''); setRoomId(0); }}>
          {sourceGroups.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="settings-field">Tệp nguồn
        <select value={selectedPath ?? ''} onChange={(event) => { setPath(event.target.value); setRoomId(0); }}>
          {files.map(({ path }) => <option key={path} value={path}>{path.slice(path.lastIndexOf('/') + 1)}</option>)}
        </select>
      </label>
      {preview?.rooms && <label className="settings-field">Phòng
        <select value={room?.id ?? ''} onChange={(event) => setRoomId(Number(event.target.value))}>
          {preview.rooms.map(({ id, name, mapId }) => <option key={id} value={id}>#{id} · {name} · Map #{mapId}</option>)}
        </select>
      </label>}
    </aside>
    <section className="studio-card panel">
      {file && <>
        <h2>{file.path}</h2>
        <button type="button" className="btn btn-secondary" onClick={() => {
          const url = URL.createObjectURL(new Blob([source.read(file.path)]));
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = file.path.slice(file.path.lastIndexOf('/') + 1);
          anchor.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}><Download size={16} /> Tải tệp gốc</button>
      </>}
      {preview?.error && <p role="alert">{preview.error}</p>}
      {room && <>
        <h3>{room.name} · Map #{room.mapId}</h3>
        <details>
          <summary>Nhân vật và đối tượng ({room.actors.length})</summary>
          <div className="dialog-preview">{room.actors.map((actor) => <span key={actor.id}>
            #{actor.id} · Kiểu {actor.type} · Sprite #{actor.spriteId} · ({actor.x}, {actor.y})
          </span>)}</div>
        </details>
        <details open>
          <summary>Sự kiện ({room.events.length})</summary>
          <div className="dialog-preview">{room.events.map((event) => <details key={event.id}>
            <summary>#{event.id} · {event.commands.length} lệnh</summary>
            {event.commands.map(({ opcode, args, textIds }, index) => <div key={index}>
              <small>{opcode}{args.length > 0 ? ' · ' + args.join(', ') : ''}</small>
              {textIds.map((id, position) => <p key={position}>{room.strings[id]}</p>)}
            </div>)}
          </details>)}</div>
        </details>
      </>}
      {preview?.tables?.map((table, index) => <details key={index} open={preview.tables?.length === 1}>
        <summary>Bảng #{index} · {table.length} bản ghi</summary>
        <div className="dialog-preview">{table.map((row, id) => <span key={id}>#{id} · {row.join(' · ')}</span>)}</div>
      </details>)}
    </section>
  </div>;
}
