import { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { loadOriginalData, readOriginalScene, readOriginalTable, sceneDialogueIds } from '../services/originalData';
import { isNativeScene, nativeColumnIsEditable, nativeColumnLabel, nativeEditFormat, nativeTables, type NativeEdits } from '../services/nativeEdits';
import { NativeRecordEditor } from './NativeRecordEditor';

const sourceGroups = [
  ['all', 'Tất cả tệp'], ['event', 'Cảnh và sự kiện'], ['script', 'Bảng dữ liệu'], ['map', 'Bản đồ'],
  ['mod', 'Ô bản đồ'], ['img', 'Ảnh'], ['spr', 'Sprite'], ['tex', 'Họa tiết'],
  ['ui', 'Giao diện'], ['sound', 'Âm thanh'], ['logo', 'Logo'],
];

interface Props {
  edits?: NativeEdits;
  onSave?: (edits: NativeEdits) => Promise<boolean>;
  initialGroup?: string;
  initialPath?: string;
}

const nativeGroup = (path: string) => path.split('/')[1];
const nativeFileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function OriginalDataBrowser({ edits = {}, onSave, initialGroup, initialPath = 'data/event/scene_0.mid' }: Props) {
  const [source, setSource] = useState<Awaited<ReturnType<typeof loadOriginalData>>>();
  const [group, setGroup] = useState(initialGroup ?? nativeGroup(initialPath));
  const [path, setPath] = useState(initialGroup && nativeGroup(initialPath) !== initialGroup ? '' : initialPath);
  const [roomId, setRoomId] = useState(0);
  const [tableId, setTableId] = useState(0);
  const [rowId, setRowId] = useState(0);
  const [search, setSearch] = useState('');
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

  const query = search.trim().toLocaleLowerCase('vi');
  const files = source?.files.filter(({ path }) => (group === 'all' || nativeGroup(path) === group) &&
    (!query || [path, nativeTables[path]?.name ?? ''].some((term) => term.toLocaleLowerCase('vi').includes(query)))) ?? [];
  const file = files.find((entry) => entry.path === path) ?? files[0];
  const selectedPath = file?.path;
  const preview = useMemo(() => {
    if (!source || !selectedPath) return;
    const data = source.read(selectedPath);
    try {
      return isNativeScene(selectedPath)
        ? { rooms: readOriginalScene(data) }
        : { tables: readOriginalTable(selectedPath, data) };
    } catch {
      return { error: 'Không đọc được nội dung xem trước của tệp này.' };
    }
  }, [source, selectedPath]);

  if (loadError) return <p role="alert">{loadError}</p>;
  if (!source) return <p role="status">Đang tải dữ liệu JAR gốc…</p>;

  const room = preview?.rooms?.find((entry) => entry.id === roomId) ?? preview?.rooms?.[0];
  const roomDialogue = room ? sceneDialogueIds(room) : [];
  const table = preview?.tables?.[tableId];
  const canEdit = selectedPath && onSave && nativeEditFormat(selectedPath);
  const fileEdits: Record<string, string | number> = (selectedPath && edits[selectedPath]) || {};
  const saveEdits = async (changes: Record<string, string | number>) => {
    if (!selectedPath || !onSave) return false;
    const next = { ...edits };
    if (Object.keys(changes).length) next[selectedPath] = changes;
    else delete next[selectedPath];
    return onSave(next);
  };
  const selectFile = (next: string) => { setPath(next); setRoomId(0); setTableId(0); setRowId(0); };
  const image = selectedPath && /^(img|tex)$/.test(nativeGroup(selectedPath))
    ? '/assets/' + selectedPath.slice(5).replace(/\.mid$/, '.png') : undefined;
  return <div className="editor-layout">
    <aside className="studio-card panel editor-browser">
      {hasJarRunner && <a className="btn btn-secondary" href="/j2me-runtime/run.html?fractionScale=1&mobile=1"
        target="_blank" rel="noopener">Đối chiếu JAR ở tab riêng</a>}
      <label className="settings-field">Nhóm dữ liệu
        <select value={group} onChange={(event) => { setGroup(event.target.value); setSearch(''); selectFile(''); }}>
          {sourceGroups.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="search-field"><Search size={16} aria-hidden="true" />
        <input type="search" aria-label="Tìm dữ liệu JAR" placeholder="Tên hoặc đường dẫn tệp" value={search}
          onChange={(event) => { setSearch(event.target.value); selectFile(''); }} />
      </label>
      <label className="settings-field">Tệp nguồn
        <select value={selectedPath ?? ''} onChange={(event) => selectFile(event.target.value)}>
          {files.map(({ path }) => <option key={path} value={path}>{nativeTables[path]?.name ?? nativeFileName(path)}</option>)}
        </select>
      </label>
      <p className="muted">{files.length} tệp · {source.files.length} tệp trong JAR</p>
      {preview?.rooms && <label className="settings-field">Phòng
        <select value={room?.id ?? ''} onChange={(event) => setRoomId(Number(event.target.value))}>
          {preview.rooms.map(({ id, name, mapId }) => <option key={id} value={id}>#{id} · {name} · Map #{mapId}</option>)}
        </select>
      </label>}
    </aside>
    <section className="studio-card panel">
      {file && <>
        <h2>{nativeTables[file.path]?.name ?? nativeFileName(file.path)}</h2>
        <p className="muted">{file.path} · {file.length.toLocaleString('vi-VN')} byte{onSave && (canEdit ? ' · Xuất được sang JAR' : ' · Tra cứu')}</p>
        {!!Object.keys(fileEdits).length && <p>{Object.keys(fileEdits).length} giá trị đã lưu trong gói mod.</p>}
        <button type="button" className="btn btn-secondary" onClick={() => {
          const url = URL.createObjectURL(new Blob([source.read(file.path)]));
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = nativeFileName(file.path);
          anchor.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}><Download size={16} /> Tải tệp gốc</button>
      </>}
      {!file && <p className="muted">Không tìm thấy tệp.</p>}
      {image && <img key={image} src={image} alt={nativeFileName(selectedPath!)} className="pixel-canvas native-artwork" />}
      {preview?.error && <p role="alert">{preview.error}</p>}
      {file && !preview?.error && !preview?.rooms && !preview?.tables && !image &&
        <p className="muted">Định dạng này có thể tải về để đối chiếu.</p>}
      {room && <>
        <h3>{room.name} · Map #{room.mapId}</h3>
        {canEdit && selectedPath && roomDialogue.length > 0 && <details>
          <summary>Sửa hội thoại trong phòng ({roomDialogue.length})</summary>
          <NativeRecordEditor key={selectedPath + ':' + room.id} path={selectedPath} values={roomDialogue.map((id) => room.strings[id])}
            edited={fileEdits} keyFor={(index) => room.id + ':0:' + roomDialogue[index]}
            labelFor={(index) => 'Văn bản #' + roomDialogue[index]} onSave={saveEdits} />
        </details>}
        <details>
          <summary>Nhân vật và đối tượng ({room.actors.length})</summary>
          <div className="dialog-preview">{room.actors.map((actor) => <span key={actor.id}>
            #{actor.id} · {actor.type === 0 ? room.labels[actor.args[3]] || 'Nhân vật' : actor.type === 1 ? 'Cổng' : 'Đối tượng'}
            {' · Sprite #'}{actor.spriteId} · ({actor.x}, {actor.y})
            {actor.type === 1 && <> · Cảnh #{actor.args[1]}, phòng #{actor.args[2]}</>}
          </span>)}</div>
        </details>
        <details open>
          <summary>Sự kiện ({room.events.length})</summary>
          <div className="dialog-preview">{room.events.map((event) => <details key={event.id}>
            <summary>#{event.id} · {event.commands.length} lệnh</summary>
            {event.commands.map(({ opcode, args, textIds }, index) => <div key={index}>
              <small>{opcode}{args.length > 0 ? ' · ' + args.join(', ') : ''}</small>
              {textIds.map((id, position) => <p key={position}>{fileEdits[room.id + ':0:' + id] ?? room.strings[id]}</p>)}
            </div>)}
          </details>)}</div>
        </details>
      </>}
      {canEdit && selectedPath && preview?.tables && <>
        {preview.tables.length > 1 && <label className="settings-field">Bảng
          <select value={tableId} onChange={(event) => { setTableId(Number(event.target.value)); setRowId(0); }}>
            {preview.tables.map((_, index) => <option key={index} value={index}>Bảng #{index}</option>)}
          </select>
        </label>}
        {!!table?.length && <label className="settings-field">Bản ghi
          <select value={rowId} onChange={(event) => setRowId(Number(event.target.value))}>
            {table.map((row, index) => <option key={index} value={index}>#{index} · {typeof row[0] === 'string'
              ? row[0].slice(0, 70) : row.join(', ').slice(0, 70)}</option>)}
          </select>
        </label>}
        {table?.[rowId]?.length ? <NativeRecordEditor key={selectedPath + ':' + tableId + ':' + rowId}
          path={selectedPath} values={table[rowId]} edited={fileEdits} keyFor={(index) => tableId + ':' + rowId + ':' + index}
          canChange={(index) => nativeColumnIsEditable(selectedPath, index, table[rowId])}
          labelFor={(index) => nativeColumnLabel(selectedPath, index, table[rowId][index])}
          onSave={saveEdits} /> : <p className="muted">Bản ghi này trống.</p>}
      </>}
      {!canEdit && preview?.tables?.map((table, index) => <details key={index} open={preview.tables?.length === 1}>
        <summary>Bảng #{index} · {table.length} bản ghi</summary>
        <div className="dialog-preview">{table.map((row, id) => <span key={id}>#{id} · {row.join(' · ')}</span>)}</div>
      </details>)}
    </section>
  </div>;
}
