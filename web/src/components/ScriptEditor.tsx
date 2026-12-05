import { useState } from 'react';
import { BookOpen, Database, Flag, MessageSquare, Route, Search } from 'lucide-react';
import { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { OriginalDataBrowser } from './OriginalDataBrowser';
import { StoryQuestEditor } from './StoryQuestEditor';
import { StoryTimeline } from './StoryTimeline';
import type { StudioImages } from '../services/studioArtwork';

interface ScriptEditorProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  onUpdateMods: (next: StudioModState, autosave?: boolean) => Promise<boolean>;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
  onOpenMap: (id: number) => void;
}

export function ScriptEditor({ gameDb, mods, onUpdateMods, onTestNpc, onOpenMap }: ScriptEditorProps) {
  const [view, setView] = useState<'main' | 'side' | 'custom' | 'dialog' | 'original'>('main');
  const [search, setSearch] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const query = search.trim().toLocaleLowerCase('vi');
  const dialogs = gameDb.npcDialog.map((row, idx) => ({ idx, lines: mods.editedDialogs[idx] ?? row }));
  const filtered = dialogs.filter((dialog) => dialog.lines.some((line) => line.toLocaleLowerCase('vi').includes(query)));
  const current = filtered.find((dialog) => dialog.idx === selectedIdx) ?? filtered[0];
  const linkedNpcs = current ? mods.npcs.filter((entry) => entry.dialogIndex === current.idx) : [];

  return <div className="script-editor">
    <nav className="mode-switch sheet-tabs story-tabs" aria-label="Nội dung cốt truyện">
      <button type="button" className="mode-button" aria-pressed={view === 'main'} onClick={() => setView('main')}><Route size={16} /> Lộ trình chính</button>
      <button type="button" className="mode-button" aria-pressed={view === 'side'} onClick={() => setView('side')}><BookOpen size={16} /> Nhiệm vụ phụ</button>
      <button type="button" className="mode-button" aria-pressed={view === 'custom'} onClick={() => setView('custom')}><Flag size={16} /> Nhiệm vụ tự tạo</button>
      <button type="button" className="mode-button" aria-pressed={view === 'dialog'} onClick={() => { setView('dialog'); setSearch(''); }}><MessageSquare size={16} /> Kho hội thoại</button>
      <button type="button" className="mode-button" aria-pressed={view === 'original'} onClick={() => setView('original')}><Database size={16} /> Dữ liệu gốc</button>
    </nav>
    {(view === 'main' || view === 'side') && <StoryTimeline key={view} kind={view} mods={mods} onSave={onUpdateMods} onOpenMap={onOpenMap} />}
    {view === 'custom' && <StoryQuestEditor gameDb={gameDb} mods={mods} onSave={onUpdateMods} onTestNpc={onTestNpc} />}
    {view === 'original' && <OriginalDataBrowser edits={mods.nativeEdits} />}
    {view === 'dialog' && <div className="editor-layout">
      <aside className="studio-card panel editor-browser">
        <label className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Tìm hội thoại"
            placeholder="Tìm nội dung hội thoại" value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="editor-results">
          {filtered.map((dialog) => <button className="editor-row" key={dialog.idx} aria-pressed={current?.idx === dialog.idx}
            onClick={() => setSelectedIdx(dialog.idx)}><strong>Hội thoại #{dialog.idx}</strong><small>{dialog.lines[0] || '(Trống)'}</small></button>)}
          {!filtered.length && <p className="muted">Không tìm thấy kết quả.</p>}
        </div>
      </aside>
      <section className="studio-card panel">
        {current ? <>
          <h2>Hội thoại #{current.idx}</h2>
          {current.lines.map((line, index) => <label className="settings-field" key={index}>Dòng {index + 1}
            <textarea rows={2} value={line} onChange={(event) => {
              const lines = current.lines.map((text, lineIndex) => lineIndex === index ? event.target.value : text);
              onUpdateMods({ ...mods, editedDialogs: { ...mods.editedDialogs, [current.idx]: lines } }, true);
            }} />
          </label>)}
          <h3>Hiển thị trong game</h3>
          <div className="dialog-preview"><strong>{linkedNpcs.map((entry) => entry.name).join(', ') || 'NPC'}</strong><p>{current.lines.join('\n') || '(Trống)'}</p></div>
        </> : <p className="muted">Chọn một hội thoại để chỉnh sửa.</p>}
      </section>
    </div>}
  </div>;
}
