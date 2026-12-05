import { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { nativeNumberBounds, nativeValueIsValid } from '../services/nativeEdits';

interface Props {
  path: string;
  values: (number | string)[];
  edited: Record<string, number | string>;
  keyFor: (index: number) => string;
  labelFor: (index: number) => string;
  canChange?: (index: number) => boolean;
  onSave: (edits: Record<string, number | string>) => Promise<boolean>;
}

export function NativeRecordEditor({ path, values, edited, keyFor, labelFor, canChange = () => true, onSave }: Props) {
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const isEdited = values.some((_, index) => edited[keyFor(index)] !== undefined);
  const [min, max] = nativeNumberBounds(path);

  async function save(restore = false) {
    const next = { ...edited };
    for (const [index, original] of values.entries()) {
      if (!canChange(index)) continue;
      const key = keyFor(index);
      const raw = draft[index];
      if (restore) delete next[key];
      else if (raw !== undefined) {
        const value = typeof original === 'number' ? (raw.trim() ? Number(raw) : NaN) : raw;
        if (!nativeValueIsValid(path, value)) {
          setMessage('Giá trị không hợp lệ tại ' + labelFor(index) + '.');
          return;
        }
        if (value === original) delete next[key];
        else next[key] = value;
      }
    }
    setBusy(true);
    try {
      if (await onSave(next)) {
        setDraft({});
        setMessage(restore ? 'Đã khôi phục bản ghi gốc.' : 'Đã lưu vào gói mod.');
      }
    } finally {
      setBusy(false);
    }
  }

  return <div className="native-record">
    {values.map((original, index) => {
      const current = edited[keyFor(index)] ?? original;
      const value = draft[index] ?? String(current);
      const update = (value: string) => { setDraft((previous) => ({ ...previous, [index]: value })); setMessage(''); };
      return <label className="settings-field" key={keyFor(index)}>
        {labelFor(index)} {current !== original && <small className="muted">· Đã sửa</small>}
        {typeof original === 'string'
          ? <textarea rows={2} maxLength={32767} value={value} disabled={busy} readOnly={!canChange(index)} onChange={(event) => update(event.target.value)} />
          : <input type="number" value={value} min={min} max={max} step={1} disabled={busy} readOnly={!canChange(index)}
            onChange={(event) => update(event.target.value)} />}
      </label>;
    })}
    <div className="sheet-actions">
      <button type="button" className="btn btn-primary" disabled={busy || !Object.keys(draft).length} onClick={() => void save()}>
        <Save size={16} /> Lưu bản ghi
      </button>
      <button type="button" className="btn btn-secondary" disabled={busy || !isEdited} onClick={() => void save(true)}>
        <RotateCcw size={16} /> Khôi phục gốc
      </button>
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}
