import React, { useState } from 'react';
import { Search, MessageSquare } from 'lucide-react';
import { GameDatabase, StudioModState } from '../types/game';

interface ScriptEditorProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  onUpdateMods: (next: StudioModState) => void;
}

export const ScriptEditor: React.FC<ScriptEditorProps> = ({
  gameDb,
  mods,
  onUpdateMods,
}) => {
  const [search, setSearch] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const dialogs = gameDb.npcDialog.map((row, idx) => ({
    idx,
    lines: mods.editedDialogs[idx] ?? row,
  }));

  const filtered = dialogs.filter((d) =>
    d.lines.some((line) => line.toLowerCase().includes(search.toLowerCase()))
  );

  const current = dialogs[selectedIdx] ?? filtered[0];

  const handleLineChange = (lineIdx: number, val: string) => {
    if (!current) return;
    const nextLines = [...current.lines];
    nextLines[lineIdx] = val;
    onUpdateMods({
      ...mods,
      editedDialogs: {
        ...mods.editedDialogs,
        [current.idx]: nextLines,
      },
    });
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: 20 }}>
      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxHeight: '75vh',
        }}
      >
        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }}
          />
          <input
            placeholder="Tìm lời thoại / cốt truyện..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: '100%', paddingLeft: 32 }}
          />
        </div>

        <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
          {filtered.map((d) => (
            <button
              key={d.idx}
              onClick={() => setSelectedIdx(d.idx)}
              style={{
                textAlign: 'left',
                padding: '10px 12px',
                borderRadius: 8,
                background: current?.idx === d.idx ? 'rgba(249,115,22,0.18)' : 'var(--bg-card)',
                border: current?.idx === d.idx ? '1px solid var(--accent)' : '1px solid transparent',
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <MessageSquare size={13} color="var(--info)" /> Hội thoại #{d.idx}
                {mods.editedDialogs[d.idx] && <span className="badge">Đã sửa</span>}
              </div>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  marginTop: 4,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {d.lines[0] || '(Trống)'}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div
        style={{
          background: 'var(--bg-panel)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 24,
        }}
      >
        {current && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>
              Chỉnh sửa Hội thoại #{current.idx}
            </h2>
            {current.lines.map((line, lIdx) => (
              <label key={lIdx} style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                Dòng #{lIdx + 1}
                <textarea
                  rows={2}
                  value={line}
                  onChange={(e) => handleLineChange(lIdx, e.target.value)}
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
