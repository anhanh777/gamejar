import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, Flag, MapPin, MessageSquare, PanelTop, PawPrint, Plus, Search, X } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import type { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { buildStoryTree, eventNpc, eventRequirements, flattenStoryBranches, loadStoryPath, sceneEventDialogue, storyEventPets, storyText, storyTitle,
  type StoryEntry, type StoryEvent, type StoryPath } from '../services/storyPath';
import type { StudioImages } from '../services/studioArtwork';
import { NativeRecordEditor } from './NativeRecordEditor';
import { StoryQuestEditor } from './StoryQuestEditor';
import { branchTitle, StoryTreeDiagram } from './StoryTreeDiagram';
import { OriginalStoryPetEditor } from './OriginalStoryPetEditor';
import { StoryNpcPetIndex, storyEventName } from './StoryNpcPetIndex';

interface Props {
  gameDb: GameDatabase;
  mods: StudioModState;
  onSave: (next: StudioModState) => Promise<boolean>;
  onOpenMap: (id: number) => void;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
}

type SaveFile = (path: string, edits: Record<string, string | number>) => Promise<boolean>;

function StoryEventCard({ reference, label, story, mods, onSave, onOpenMap }: {
  reference: StoryEvent; label: string; story: StoryPath; mods: StudioModState;
  onSave: SaveFile; onOpenMap: Props['onOpenMap'];
}) {
  const { location } = reference;
  const { room, path } = location;
  const dialogue = sceneEventDialogue(reference);
  const requirements = eventRequirements(reference, story.rooms);
  const npc = eventNpc(reference);
  const pets = storyEventPets(reference);
  const edits = mods.nativeEdits?.[path] ?? {};
  return <article className="story-place">
    <span className="story-place-label"><MapPin size={16} aria-hidden="true" /> {label}</span>
    <h3>{room.name}</h3>
    <p className="muted">Map #{room.mapId}{npc ? ' · ' + npc : ''}</p>
    {!!requirements.length && <ul>{requirements.map((text) => <li key={text}>{text}</li>)}</ul>}
    {!!pets.length && <OriginalStoryPetEditor reference={reference} mods={mods} onSave={(changes) => onSave(path, changes)} />}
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

function StoryInspector({ title, onClose, dialogRef, children }: {
  title: string; onClose: () => void; dialogRef: RefObject<HTMLDialogElement>; children: ReactNode;
}) {
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const narrow = window.matchMedia('(max-width: 960px)');
    const sync = () => {
      if (dialog.open) dialog.close();
      if (narrow.matches) dialog.showModal();
      else dialog.show();
    };
    sync();
    narrow.addEventListener('change', sync);
    return () => {
      narrow.removeEventListener('change', sync);
      if (dialog.open) dialog.close();
    };
  }, [dialogRef]);

  return <dialog ref={dialogRef} className="panel story-inspector" aria-labelledby="story-inspector-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header className="story-inspector-heading">
      <h2 id="story-inspector-title">{title}</h2>
      <button type="button" className="btn btn-secondary" aria-label="Đóng chi tiết" onClick={onClose}><X size={17} aria-hidden="true" /></button>
    </header>
    <div className="story-inspector-body">{children}</div>
  </dialog>;
}

export function StoryTimeline({ gameDb, mods, onSave, onOpenMap, onTestNpc }: Props) {
  const [story, setStory] = useState<StoryPath>();
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState('');
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [startMap, setStartMap] = useState<number>();
  const graphRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pendingJump = useRef('');
  const query = search.trim().toLocaleLowerCase('vi');
  useEffect(() => {
    let active = true;
    loadStoryPath().then((data) => { if (active) setStory(data); }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const key = pendingJump.current;
    if (!key) return;
    const graph = graphRef.current;
    const node = [...graph?.querySelectorAll<HTMLElement>('[data-story-node]') ?? []].find((item) => item.dataset.storyNode === key);
    if (!node || !graph) return;
    for (let group = node.closest('details'); group; group = group.parentElement?.closest('details') ?? null) {
      group.open = true;
    }
    graph.scrollTop += node.getBoundingClientRect().top - graph.getBoundingClientRect().top - 26;
    pendingJump.current = '';
  }, [selected, collapsed, mods.npcs]);

  if (error) return <p role="alert">Không đọc được lộ trình từ dữ liệu JAR.</p>;
  if (!story) return <p role="status">Đang đọc nhật ký và các mốc trong JAR…</p>;

  const tree = buildStoryTree(story, mods.npcs);
  const branches = flattenStoryBranches([...tree.chapters.flatMap(({ nodes }) => nodes.flatMap((node) => node.branches)), ...tree.independent]);
  const currentBranch = branches.find(({ key }) => key === selected);
  const current = currentBranch?.kind === 'side' ? currentBranch.entry : story.main.find(({ id }) => 'main-' + id === selected);
  const editingNpc = currentBranch?.kind === 'custom' ? currentBranch.npc : undefined;
  const [kind, sceneId, roomId, eventId] = selected.split(':');
  const originalRoom = kind === 'event' ? story.rooms.get(sceneId + ':' + roomId) : undefined;
  const event = originalRoom?.room.events[Number(eventId)];
  const originalEvent = originalRoom && event ? { location: originalRoom, event } : undefined;
  const inspectorOpen = selected === 'new' || selected === 'npc-pets' || Boolean(current || editingNpc || originalEvent);
  const title = selected === 'npc-pets' ? 'NPC & sủng vật' : selected === 'new' ? 'Thêm nhiệm vụ'
    : originalEvent ? storyEventName(originalEvent)
      : current ? storyTitle(current, mods.nativeEdits) : editingNpc?.quest?.title || editingNpc?.name || '';
  const questInstructions = (entry: StoryEntry) => entry.instructions.map((text, index) => storyText(String(
    mods.nativeEdits?.[entry.journal]?.['0:' + entry.instructionRow + ':' + index] ?? text))).filter(Boolean);
  const terms = (entry: StoryEntry) => [storyTitle(entry, mods.nativeEdits), ...questInstructions(entry),
    ...[...entry.starts, ...entry.next].map(({ location }) => location.room.name)];
  const entries = [...tree.chapters.flatMap(({ nodes }) => nodes.flatMap(({ entry, branches }) => [
    { key: 'main-' + entry.id, label: storyTitle(entry, mods.nativeEdits), terms: terms(entry) },
    ...flattenStoryBranches(branches).map(branchEntry),
  ])), ...flattenStoryBranches(tree.independent).map(branchEntry)];
  function branchEntry(branch: typeof branches[number]) {
    const label = branchTitle(branch, mods.nativeEdits);
    const locationNames = branch.kind === 'custom' ? [...story!.rooms.values()]
      .filter(({ room }) => room.mapId === branch.npc.mapId || room.mapId === branch.npc.quest?.targetMapId)
      .map(({ room }) => room.name) : [];
    return { key: branch.key, label, terms: branch.kind === 'side' ? terms(branch.entry) : [label, branch.npc.name, ...locationNames] };
  }
  const results = query ? entries.filter((entry) => entry.terms.some((text) => text.toLocaleLowerCase('vi').includes(query))) : [];
  const matches = new Set(results.map(({ key }) => key));
  function toggleChapter(id: number) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const jumpTo = (key: string) => {
    pendingJump.current = key;
    const chapter = tree.chapters.find(({ nodes }) =>
      nodes.some(({ entry, branches }) => 'main-' + entry.id === key || flattenStoryBranches(branches).some((branch) => branch.key === key)));
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (chapter) next.delete(chapter.id);
      return next;
    });
    setSelected(key);
  };
  const close = () => {
    if (dialogRef.current?.open) dialogRef.current.close();
    setSelected('');
  };
  const saveFile: SaveFile = (path, edits) => {
    const next = { ...mods.nativeEdits };
    if (Object.keys(edits).length) next[path] = edits;
    else delete next[path];
    return onSave({ ...mods, nativeEdits: Object.keys(next).length ? next : undefined });
  };
  const instructions = current ? questInstructions(current) : [];

  return <div className="story-workspace">
    <section className="panel story-controls" aria-label="Điều hướng sơ đồ">
      <form className="story-search" onSubmit={(event) => { event.preventDefault(); if (results[0]) jumpTo(results[0].key); }}>
        <label className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Tìm mốc hoặc nhiệm vụ" placeholder="Tìm mốc, nhiệm vụ, bản đồ" value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
      </form>
      <select aria-label="Đến chặng" value="" onChange={(event) => {
        const id = Number(event.target.value);
        if (!event.target.value) return;
        const graph = graphRef.current;
        const target = graph?.querySelector<HTMLElement>('[data-story-chapter="' + id + '"]');
        if (graph && target) graph.scrollTop += target.getBoundingClientRect().top - graph.getBoundingClientRect().top - 10;
      }}>
        <option value="">Đến chặng</option>
        {tree.chapters.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
      <button type="button" className="btn btn-secondary"
        onClick={() => setCollapsed(collapsed.size === tree.chapters.length ? new Set() : new Set(tree.chapters.map(({ id }) => id)))}>
        <PanelTop size={16} aria-hidden="true" /> {collapsed.size === tree.chapters.length ? 'Mở các chặng' : 'Thu các chặng'}
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => setSelected('npc-pets')}>
        <PawPrint size={16} aria-hidden="true" /> NPC &amp; sủng vật
      </button>
      <button type="button" className="btn btn-primary" onClick={() => {
        setStartMap(editingNpc?.mapId ?? current?.starts[0]?.location.room.mapId);
        setSelected('new');
      }}><Plus size={17} aria-hidden="true" /> Thêm nhiệm vụ</button>
      {query && (results.length > 0
        ? <select className="story-search-results" aria-label="Kết quả tìm kiếm" value="" onChange={(event) => {
          if (event.target.value) jumpTo(event.target.value);
        }}><option value="">{results.length} kết quả</option>
          {results.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
        </select>
        : <small className="story-search-results" role="status">Không tìm thấy mốc hoặc nhiệm vụ.</small>)}
    </section>
    <div className={'story-diagram-layout' + (inspectorOpen ? ' has-inspector' : '')}>
      <div className="panel story-tree-scroll" ref={graphRef} tabIndex={0} role="region" aria-label="Sơ đồ có thể cuộn">
        <StoryTreeDiagram tree={tree} edits={mods.nativeEdits} matches={matches} selected={selected}
          collapsed={collapsed} onToggle={toggleChapter} onSelect={(key) => {
            if (!inspectorOpen && window.matchMedia('(min-width: 961px)').matches) pendingJump.current = key;
            setSelected(key);
          }} />
      </div>
      {inspectorOpen && <StoryInspector title={title} dialogRef={dialogRef} onClose={close}>
        {selected === 'npc-pets' ? <StoryNpcPetIndex story={story} mods={mods} onSelect={setSelected} />
          : originalEvent ? <div className="story-inspector-content" key={selected}>
            <button type="button" className="btn btn-secondary" onClick={() => setSelected('npc-pets')}>Về danh sách NPC &amp; sủng vật</button>
            <StoryEventCard reference={originalEvent} label="Sự kiện gốc" story={story} mods={mods} onSave={saveFile} onOpenMap={onOpenMap} />
          </div>
          : current ? <div className="story-inspector-content" key={selected}>
          <p className="muted">{currentBranch?.kind === 'side' ? 'Nhiệm vụ bảng tin' : 'Tuyến chính · Mốc ' + (current.id + 1)}</p>
          <div className="story-objective">
            <h3><Flag size={17} aria-hidden="true" /> Cần làm gì</h3>
            {instructions.length ? instructions.map((text, index) => <p key={index}>{text}</p>)
              : <p className="muted">Nhật ký chưa có hướng dẫn.</p>}
          </div>
          <details className="story-expander">
            <summary><MessageSquare size={16} aria-hidden="true" /> Sửa tên và hướng dẫn nhiệm vụ</summary>
            <JournalEditor entry={current} mods={mods} onSave={saveFile} />
          </details>
          <div className="story-route">
            {current.starts.map((reference) => <StoryEventCard key={'start:' + reference.location.key + ':' + reference.event.id}
              reference={reference} label={currentBranch?.kind === 'side' ? 'Nơi nhận nhiệm vụ' : 'Bắt đầu mốc'}
              story={story} mods={mods} onSave={saveFile} onOpenMap={onOpenMap} />)}
            {current.starts.length > 0 && current.next.length > 0 && <ArrowDown className="story-route-arrow" size={19} aria-hidden="true" />}
            {current.next.map((reference) => <StoryEventCard key={'next:' + reference.location.key + ':' + reference.event.id}
              reference={reference} label={currentBranch?.kind === 'side' ? 'Nơi trả nhiệm vụ' : 'Nơi mở mốc tiếp theo'}
              story={story} mods={mods} onSave={saveFile} onOpenMap={onOpenMap} />)}
          </div>
        </div> : <StoryQuestEditor key={selected} gameDb={gameDb} mods={mods} story={story} npc={editingNpc}
          initialMap={startMap} onSave={onSave} onTestNpc={async (npc, images) => { await onTestNpc(npc, images); close(); }}
          onCreated={(id) => { pendingJump.current = 'custom-' + id; setSelected('custom-' + id); setCollapsed(new Set()); }} />}
      </StoryInspector>}
    </div>
  </div>;
}
