import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, Flag, MapPin, MessageSquare, Route, Search, Swords } from 'lucide-react';
import type { StudioModState } from '../types/game';
import { eventNpc, eventRequirements, loadStoryPath, sceneEventDialogue, storyChapters, storyText, storyTitle,
  type StoryEntry, type StoryEvent, type StoryPath } from '../services/storyPath';
import { NativeRecordEditor } from './NativeRecordEditor';

interface Props {
  kind: 'main' | 'side';
  mods: StudioModState;
  onSave: (next: StudioModState) => Promise<boolean>;
  onOpenMap: (id: number) => void;
}

type SaveFile = (path: string, edits: Record<string, string | number>) => Promise<boolean>;

function StoryEventCard({ reference, label, story, mods, onSave, onOpenMap }: {
  reference: StoryEvent; label: string; story: StoryPath; mods: StudioModState;
  onSave: SaveFile; onOpenMap: Props['onOpenMap'];
}) {
  const { location, event } = reference;
  const { room, path } = location;
  const dialogue = sceneEventDialogue(reference);
  const requirements = eventRequirements(reference, story.rooms);
  const npc = eventNpc(reference);
  const combat = event.commands.some(({ opcode }) => [37, 54].includes(opcode));
  const edits = mods.nativeEdits?.[path] ?? {};
  return <article className="story-place">
    <span className="story-place-label"><MapPin size={16} aria-hidden="true" /> {label}</span>
    <h3>{room.name}</h3>
    <p className="muted">Map #{room.mapId}{npc ? ' · ' + npc : ''}</p>
    {!!requirements.length && <ul>{requirements.map((text) => <li key={text}>{text}</li>)}</ul>}
    {combat && <p className="story-place-label"><Swords size={16} aria-hidden="true" /> Có trận đấu trong sự kiện</p>}
    <button type="button" className="btn btn-secondary" onClick={() => onOpenMap(room.mapId)}>Xem bản đồ</button>
    {!!dialogue.length && <details className="story-expander">
      <summary><MessageSquare size={16} aria-hidden="true" /> Sửa lời thoại tại đây</summary>
      <NativeRecordEditor path={path} values={dialogue.map((id) => room.strings[id])}
        keyFor={(index) => room.id + ':0:' + dialogue[index]} labelFor={(index) => 'Lời thoại #' + dialogue[index]}
        edited={edits} onSave={(changes) => onSave(path, changes)} />
    </details>}
  </article>;
}

function JournalEditor({ entry, mods, onSave }: { entry: StoryEntry; mods: StudioModState; onSave: SaveFile }) {
  const { journal, id, titles, instructions, instructionRow } = entry;
  return <NativeRecordEditor path={journal} values={[...titles, ...instructions]}
    keyFor={(index) => index < titles.length ? '0:' + id + ':' + index : '0:' + instructionRow + ':' + (index - titles.length)}
    labelFor={(index) => index < titles.length ? 'Tên trong nhật ký' : 'Hướng dẫn trong nhật ký'}
    edited={mods.nativeEdits?.[journal] ?? {}} onSave={(changes) => onSave(journal, changes)} />;
}

export function StoryTimeline({ kind, mods, onSave, onOpenMap }: Props) {
  const [story, setStory] = useState<StoryPath>();
  const [error, setError] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [selectedId, setSelectedId] = useState(0);
  const [search, setSearch] = useState('');
  const detailRef = useRef<HTMLElement>(null);
  const query = search.trim().toLocaleLowerCase('vi');
  useEffect(() => {
    let active = true;
    loadStoryPath().then((data) => { if (active) setStory(data); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  if (error) return <p role="alert">Không đọc được lộ trình từ dữ liệu JAR.</p>;
  if (!story) return <p role="status">Đang đọc nhật ký và các mốc trong JAR…</p>;

  const entries = story[kind];
  const chapterRange = storyChapters[chapter];
  const visible = entries.filter((entry) => query
    ? [storyTitle(entry, mods.nativeEdits), ...entry.instructions, ...entry.starts.map(({ location }) => location.room.name)]
      .some((text) => text.toLocaleLowerCase('vi').includes(query))
    : kind === 'side' || entry.id >= chapterRange.from && entry.id <= chapterRange.to);
  const current = visible.find(({ id }) => id === selectedId) ?? visible[0];
  const select = (id: number) => {
    setSelectedId(id);
    const nextChapter = storyChapters.findIndex(({ from, to }) => id >= from && id <= to);
    if (kind === 'main' && nextChapter >= 0) setChapter(nextChapter);
  };
  const saveFile: SaveFile = (path, edits) => {
    const next = { ...mods.nativeEdits };
    if (Object.keys(edits).length) next[path] = edits;
    else delete next[path];
    return onSave({ ...mods, nativeEdits: Object.keys(next).length ? next : undefined });
  };
  const instructions = current?.instructions.map((text, index) => storyText(String(
    mods.nativeEdits?.[current.journal]?.['0:' + current.instructionRow + ':' + index] ?? text))).filter(Boolean);
  const move = (id: number) => { setSearch(''); select(id); };
  const selectMilestone = (id: number) => {
    select(id);
    if (window.matchMedia('(max-width: 740px)').matches) detailRef.current?.scrollIntoView({ block: 'start' });
  };

  return <div className="story-workspace">
    {kind === 'main' && <nav className="story-chapters" aria-label="Chặng cốt truyện">
      {storyChapters.map(({ name, from }, index) => <button key={name} type="button" className="story-chapter"
        aria-pressed={!query && index === chapter} onClick={() => move(from)}><Route size={16} aria-hidden="true" /> {name}</button>)}
    </nav>}
    <div className="story-layout">
      <aside className="panel studio-card story-sidebar">
        <h2>{kind === 'main' ? 'Các mốc chính' : 'Nhiệm vụ bảng tin'}</h2>
        <label className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Tìm mốc hoặc bản đồ" placeholder="Tìm mốc hoặc bản đồ" value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        {query && <p className="muted">{visible.length} kết quả trong {kind === 'main' ? 'tuyến chính' : 'nhiệm vụ phụ'}</p>}
        <ol className="story-milestones">
          {visible.map((entry) => <li key={entry.id}><button type="button" aria-current={entry.id === current?.id ? 'step' : undefined}
            onClick={() => selectMilestone(entry.id)}><span className="story-marker">{entry.id + 1}</span>
            <span><strong>{storyTitle(entry, mods.nativeEdits)}</strong>
              <small>{entry.starts[0]?.location.room.name ?? 'Nhật ký JAR'}</small></span>
          </button></li>)}
        </ol>
        {!visible.length && <p className="muted">Không tìm thấy mốc.</p>}
      </aside>
      <section className="panel studio-card story-detail" ref={detailRef} aria-label="Chi tiết mốc">
        {current ? <>
          <div className="story-heading">
            <div><p className="muted">{kind === 'main' ? 'Tuyến chính' : 'Nhiệm vụ bảng tin'} · {current.id + 1}/{entries.length}</p>
              <h2>{storyTitle(current, mods.nativeEdits)}</h2></div>
            {kind === 'main' && <div className="story-step-buttons">
              <button type="button" className="btn btn-secondary" aria-label="Mốc trước" title="Mốc trước"
                disabled={current.id === 0} onClick={() => move(current.id - 1)}><ArrowLeft size={17} /></button>
              <button type="button" className="btn btn-secondary" aria-label="Mốc tiếp theo" title="Mốc tiếp theo"
                disabled={current.id === entries.length - 1} onClick={() => move(current.id + 1)}><ArrowRight size={17} /></button>
            </div>}
          </div>
          <div className="story-objective">
            <h3><Flag size={17} aria-hidden="true" /> Cần làm gì</h3>
            {instructions?.length ? instructions.map((text, index) => <p key={index}>{text}</p>)
              : <p className="muted">Nhật ký chưa có hướng dẫn.</p>}
          </div>
          <details className="story-expander" key={kind + ':' + current.id}>
            <summary><MessageSquare size={16} aria-hidden="true" /> Sửa tên và hướng dẫn nhiệm vụ</summary>
            <JournalEditor entry={current} mods={mods} onSave={saveFile} />
          </details>
          <div className={'story-route' + (current.starts.length === 1 && current.next.length === 1 ? ' story-route-pair' : '')}
            key={'route:' + kind + ':' + current.id}>
            {current.starts.map((reference) => <StoryEventCard key={'start:' + reference.location.key + ':' + reference.event.id}
              reference={reference} label={kind === 'main' ? 'Bắt đầu mốc' : 'Nơi nhận nhiệm vụ'}
              story={story} mods={mods} onSave={saveFile} onOpenMap={onOpenMap} />)}
            {current.starts.length > 0 && current.next.length > 0 && <ArrowDown className="story-route-arrow" size={19} aria-hidden="true" />}
            {current.next.map((reference) => <StoryEventCard key={'next:' + reference.location.key + ':' + reference.event.id}
              reference={reference} label={kind === 'main' ? 'Nơi mở mốc tiếp theo' : 'Nơi trả nhiệm vụ'}
              story={story} mods={mods} onSave={saveFile} onOpenMap={onOpenMap} />)}
          </div>
        </> : <p className="muted">Chọn một mốc để xem yêu cầu và bản đồ.</p>}
      </section>
    </div>
  </div>;
}
