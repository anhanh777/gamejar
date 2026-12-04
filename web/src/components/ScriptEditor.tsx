import { useState } from 'react';
import { BookOpen, Database, MessageSquare, Search } from 'lucide-react';
import { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { NpcInspector } from './NpcInspector';
import { withNpcDraft } from '../services/studioNpc';
import { addStudioQuestExample } from '../services/gameData';
import { OriginalDataBrowser } from './OriginalDataBrowser';
import type { StudioImages } from '../services/studioArtwork';

interface ScriptEditorProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  onUpdateMods: (next: StudioModState, autosave?: boolean) => Promise<boolean>;
  onTestNpc: (npc: CustomNpc, images: StudioImages) => Promise<void>;
}

export function ScriptEditor({ gameDb, mods, onUpdateMods, onTestNpc }: ScriptEditorProps) {
  const [view, setView] = useState<'original' | 'quest' | 'dialog'>('quest');
  const [search, setSearch] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [selectedNpc, setSelectedNpc] = useState(mods.npcs[0]?.id);
  const query = search.trim().toLocaleLowerCase('vi');
  const dialogs = gameDb.npcDialog.map((row, idx) => ({ idx, lines: mods.editedDialogs[idx] ?? row }));
  const filtered = dialogs.filter((dialog) => dialog.lines.some((line) => line.toLocaleLowerCase('vi').includes(query)));
  const current = filtered.find((dialog) => dialog.idx === selectedIdx) ?? filtered[0];
  const npcList = mods.npcs.filter((npc) => [npc.name, npc.quest?.title ?? ''].some((text) => text.toLocaleLowerCase('vi').includes(query)));
  const npc = npcList.find((entry) => entry.id === selectedNpc) ?? npcList[0];
  const linkedNpcs = current ? mods.npcs.filter((entry) => entry.dialogIndex === current.idx) : [];

  return <div className="script-editor">
    <nav className="mode-switch sheet-tabs" aria-label="Nội dung">
      <button className="mode-button" aria-pressed={view === 'original'} onClick={() => setView('original')}><Database size={16} /> Dữ liệu gốc</button>
      <button className="mode-button" aria-pressed={view === 'quest'} onClick={() => { setView('quest'); setSearch(''); }}><BookOpen size={16} /> Nhiệm vụ</button>
      <button className="mode-button" aria-pressed={view === 'dialog'} onClick={() => { setView('dialog'); setSearch(''); }}><MessageSquare size={16} /> Hội thoại</button>
    </nav>
    {view === 'original' ? <OriginalDataBrowser /> : <div className="editor-layout">
      <aside className="studio-card panel editor-browser">
        <label className="search-field"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label={view === 'quest' ? 'Tìm NPC hoặc nhiệm vụ' : 'Tìm hội thoại'}
            placeholder={view === 'quest' ? 'Tìm NPC hoặc nhiệm vụ' : 'Tìm nội dung hội thoại'} value={search}
            onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="editor-results">
          {view === 'quest' ? npcList.map((entry) => <button className="editor-row" key={entry.id} aria-pressed={npc?.id === entry.id}
            onClick={() => setSelectedNpc(entry.id)}><strong>{entry.name}</strong><small>{entry.quest?.title ?? 'Chưa có nhiệm vụ'} · Map #{entry.mapId}</small></button>)
            : filtered.map((dialog) => <button className="editor-row" key={dialog.idx} aria-pressed={current?.idx === dialog.idx}
              onClick={() => setSelectedIdx(dialog.idx)}><strong>Hội thoại #{dialog.idx}</strong><small>{dialog.lines[0] || '(Trống)'}</small></button>)}
          {((view === 'quest' && !npcList.length) || (view === 'dialog' && !filtered.length)) && <p className="muted">Không tìm thấy kết quả.</p>}
        </div>
      </aside>
      <section className="studio-card panel">
        {view === 'quest' ? npc ? <>
          <h2>{npc.name} · Map #{npc.mapId}</h2>
          <NpcInspector key={npc.id} initial={npc} exists gameDb={gameDb} mods={mods}
            onSave={(next, images) => onUpdateMods(withNpcDraft(mods, next, images))} onTest={onTestNpc} />
        </> : <>
          <p className="muted">Đặt NPC trong mục Bản đồ và NPC để tạo nhiệm vụ.</p>
          {!mods.npcs.length && <button className="btn btn-secondary" onClick={() => onUpdateMods(addStudioQuestExample(mods))}>
            Thêm nhiệm vụ mẫu của Studio
          </button>}
        </> : current ? <>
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
