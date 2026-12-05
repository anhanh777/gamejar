import { useEffect, useRef, useState } from 'react';
import { CloudDownload, CloudUpload, Download, RotateCcw, Upload } from 'lucide-react';
import { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { fetchModsFromCloud, publishModsToCloud } from '../services/supabaseClient';
import { createStartingSave, createStudioMods, normalizeStudioMods, parseStudioMods, readSaveRecovery, validateStudioMods } from '../services/gameData';
import { readStudioFile, readStudioJson } from '../services/studioJson';
import { STUDIO_EXPORT_FILENAME, writeStudioExport } from '../services/studioExport';
import { replacePetCatalog } from '../services/petCatalog';
import { hasSpriteArtwork } from '../services/spriteRenderer';
import { speciesProfileError } from '../services/petProfile';
import { catalogError, withStudioSkills } from '../services/studioSkills';
import { decodeArtwork, imageSource, referencedArtwork } from '../services/studioArtwork';
import { encounterEditError } from '../services/mapEncounters';
import { loadOriginalData, readOriginalScene, readOriginalTable, sceneDialogueIds } from '../services/originalData';
import { isNativeScene, nativeColumnIsEditable } from '../services/nativeEdits';
import { editableStoryPet, parseStoryPetKey, storyPetLevelLimit } from '../services/nativeStoryPets';

interface DataManagerProps {
  mods: StudioModState;
  gameDb: GameDatabase;
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState) => Promise<boolean>;
}

type LocalSaveWindow = Window & {
  showSaveFilePicker?: (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] })
    => Promise<FileSystemFileHandle>;
};

export function DataManager({ mods, gameDb, playerSave, onUpdateMods }: DataManagerProps) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingImport = useRef<AbortController>();
  const pendingExport = useRef<AbortController>();
  const [exportProgress, setExportProgress] = useState<number>();
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportUrl, setExportUrl] = useState<string>();
  useEffect(() => () => pendingImport.current?.abort(), []);
  useEffect(() => () => pendingExport.current?.abort(), []);
  useEffect(() => () => { if (exportUrl) URL.revokeObjectURL(exportUrl); }, [exportUrl]);
  const recovery = readSaveRecovery();
  const filePicker = (window as LocalSaveWindow).showSaveFilePicker;

  async function checkNativeEdits(next: StudioModState) {
    const files = Object.entries(next.nativeEdits ?? {}).filter(([, edits]) => Object.keys(edits).length);
    if (!files.length) return;
    const source = await loadOriginalData();
    for (const [path, edits] of files) {
      const data = source.read(path);
      const rooms = isNativeScene(path) ? readOriginalScene(data) : undefined;
      const dialogue = rooms?.map((room) => new Set(sceneDialogueIds(room)));
      const tables = dialogue ? undefined : readOriginalTable(path, data);
      for (const key of Object.keys(edits)) {
        const petKey = rooms && parseStoryPetKey(key);
        if (petKey) {
          const room = rooms?.[petKey.room];
          const event = room?.events[petKey.event];
          const pet = room && event && editableStoryPet(path, room, event, petKey.command, petKey.slot);
          if (!pet || (petKey.field === 'id' ? !next.pets.some(({ id }) => id === edits[key])
            : Number(edits[key]) > storyPetLevelLimit(pet.level))) {
            throw new Error('Gói mod thay sủng vật ở vị trí không hợp lệ: ' + path + ' · ' + key);
          }
          continue;
        }
        const [section, row, column] = key.split(':').map(Number);
        const valid = dialogue ? row === 0 && dialogue[section]?.has(column)
          : nativeColumnIsEditable(path, column, tables?.[section]?.[row] ?? []);
        if (!valid) throw new Error('Gói mod sửa trường JAR không hợp lệ: ' + path + ' · ' + key);
      }
    }
  }

  function protectOwnedSkills(db: GameDatabase, next: StudioModState) {
    for (const slot of [...playerSave.party, ...playerSave.storedPets ?? []]) {
      const element = next.pets.find((pet) => pet.id === slot.petId)?.element;
      const ids = new Set([...slot.learnedSkillIds ?? [], ...slot.legacySkillIds ?? [], ...Object.keys(slot.skillUses ?? {}).map(Number)]);
      if ([...ids].some((id) => id >= gameDb.db[1].length && mods.skills?.[id] &&
        (!db.db[1][id] || db.db[1][id][0] !== element))) {
        throw new Error('Gói mod thiếu chiêu tùy chỉnh của sủng vật trong save hiện tại.');
      }
    }
  }

  function download(raw: string, filename: string) {
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportMods(direct: boolean) {
    if (pendingExport.current) return;
    const request = new AbortController();
    pendingExport.current = request;
    setExportProgress(0);
    setExportStatus('');
    setExportError('');
    setExportUrl(undefined);
    let file: FileSystemWritableFileStream | undefined;
    try {
      if (direct && filePicker) {
        const handle = await filePicker.call(window, { suggestedName: STUDIO_EXPORT_FILENAME,
          types: [{ description: 'Gói mod JSON', accept: { 'application/json': ['.json'] } }] });
        request.signal.throwIfAborted();
        file = await handle.createWritable();
      }
      const parts: Blob[] = [];
      await writeStudioExport(mods, (batch) => {
        if (file) return file.write(batch);
        parts.push(batch);
      }, request.signal, setExportProgress);
      if (file) {
        await file.close();
        setExportStatus('Đã lưu gói mod JSON.');
      } else {
        const url = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
        setExportUrl(url);
        setExportStatus('Tệp đã sẵn sàng. Nếu chưa tải xuống, bấm Tải JSON đã tạo.');
        const link = document.createElement('a');
        link.href = url;
        link.download = STUDIO_EXPORT_FILENAME;
        link.click();
      }
    } catch (failure) {
      if (file) await file.abort().catch(() => {});
      if (!request.signal.aborted) {
        if (failure instanceof DOMException && failure.name === 'AbortError') setExportStatus('Đã hủy lưu tệp JSON.');
        else setExportError(failure instanceof Error ? failure.message : 'Không thể xuất gói mod.');
      }
    } finally {
      pendingExport.current = undefined;
      if (!request.signal.aborted) setExportProgress(undefined);
    }
  }

  async function importMods(file: File) {
    const request = new AbortController();
    pendingImport.current = request;
    setBusy(true);
    try {
      const next = normalizeStudioMods(validateStudioMods(await readStudioJson(readStudioFile(file), request.signal)), gameDb);
      await checkNativeEdits(next);
      const issue = catalogError(gameDb, next) ?? encounterEditError(gameDb, next);
      if (issue) throw new Error(issue);
      const importedDb = withStudioSkills(gameDb, next);
      if (Object.keys(next.skillArtwork ?? {}).some((id) => !importedDb.db[1][Number(id)])) {
        throw new Error('Gói mod gán hình ảnh cho mã kỹ năng không tồn tại.');
      }
      const originalCount = gameDb.db[0].length;
      if (next.pets.filter((pet) => pet.id < originalCount).length !== originalCount) {
        throw new Error('Gói mod phải có đủ các loài gốc trong JAR.');
      }
      if (next.pets.some((pet) => Boolean(pet.isCustom) !== (pet.id >= originalCount))) {
        throw new Error('Gói mod có loài gốc hoặc loài tùy chỉnh dùng sai vùng mã.');
      }
      const checked = replacePetCatalog(mods, next, playerSave, originalCount);
      protectOwnedSkills(importedDb, checked);
      const initial = createStartingSave(checked);
      if ('error' in initial) throw new Error('Cấu hình Khi chơi mới. ' + initial.error);
      const current = new Map(mods.pets.map((pet) => [pet.id, pet]));
      const sprites = new Set<number>();
      for (const pet of checked.pets) {
        const error = speciesProfileError(importedDb, checked, pet);
        if (error) throw new Error(pet.name + ' · ' + error);
        const old = current.get(pet.id);
        if (old?.spriteId !== pet.spriteId) sprites.add(pet.spriteId);
        if (pet.portraitSpriteId !== undefined && old?.portraitSpriteId !== pet.portraitSpriteId) sprites.add(pet.portraitSpriteId);
      }
      const spriteIds = [...sprites];
      const artwork = await Promise.all(spriteIds.map(hasSpriteArtwork));
      if (request.signal.aborted) return;
      const missing = spriteIds.filter((_, index) => !artwork[index]);
      if (missing.length) throw new Error(`Không tìm thấy ảnh sprite ${missing.join(', ')}.`);
      const uploaded = referencedArtwork(checked);
      const broken: string[] = [];
      for (let start = 0; start < uploaded.length; start += 8) {
        const batch = uploaded.slice(start, start + 8);
        const decoded = await Promise.all(batch.map((id) => decodeArtwork(imageSource(checked.customAssets, id) ?? '')));
        if (request.signal.aborted) return;
        broken.push(...batch.filter((_, index) => !decoded[index]));
      }
      if (broken.length) throw new Error('Không mở được ảnh trong gói mod: ' + broken.join(', '));
      if (!await onUpdateMods(checked)) return;
      setMessage('Đã nạp và lưu gói mod.');
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : 'Không thể nạp gói mod.');
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  async function restoreMods() {
    try {
      const checked = replacePetCatalog(mods, createStudioMods(gameDb), playerSave, gameDb.db[0].length);
      protectOwnedSkills(gameDb, checked);
      if (!window.confirm('Khôi phục dữ liệu gốc cho tất cả tab Studio?')) return;
      if (!await onUpdateMods(checked)) return;
      setMessage('Đã khôi phục dữ liệu gốc.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể khôi phục gói mod.');
    }
  }

  return <div className="studio-cards">
    <section className="panel studio-card">
      <h2>Nhập và xuất gói mod</h2>
      <p className="muted">Gói JSON lưu cả danh mục hệ, chiêu và cấp học để nạp lại vào Studio. Công cụ đóng gói JAR hiện chỉ nhận các mục đã hỗ trợ trong JAR.</p>
      <div className="sheet-actions">
        <button className="btn btn-primary" disabled={busy || exportProgress !== undefined}
          onClick={() => void exportMods(false)}><Download size={18} /> Xuất JSON</button>
        {filePicker && <button className="btn btn-secondary" disabled={busy || exportProgress !== undefined}
          onClick={() => void exportMods(true)}>Lưu JSON trực tiếp</button>}
        <label className="btn btn-secondary file-button"><Upload size={18} /> Nhập JSON
          <input type="file" accept=".json" aria-label="Nhập gói mod JSON" disabled={busy || exportProgress !== undefined} onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importMods(file);
            event.target.value = '';
          }} />
        </label>
        {exportUrl && <a className="btn btn-secondary" href={exportUrl} download={STUDIO_EXPORT_FILENAME}>Tải JSON đã tạo</a>}
      </div>
      {exportProgress !== undefined && <p role="status">Đang xuất JSON · {(exportProgress / (1024 * 1024)).toFixed(1)} MiB</p>}
      {exportStatus && <p role="status">{exportStatus}</p>}
      {exportError && <p role="alert">Xuất JSON thất bại. {exportError}</p>}
      {message && <p role="status">{message}</p>}
      {recovery !== null && <button className="btn btn-secondary" onClick={() => download(recovery, 'vqsv-save-recovery.json')}>
        <Download size={18} /> Tải bản sao save cần phục hồi
      </button>}
    </section>
    <section className="panel studio-card">
      <h2>Đồng bộ Cloud (Supabase → Android)</h2>
      <p className="muted">Xuất bản dữ liệu Pet, Vật phẩm, Map, NPC từ Web lên Supabase để bản Android Unity tự động tải về.</p>
      <div className="sheet-actions">
        <button className="btn btn-primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            await publishModsToCloud(mods);
            setMessage('Đã xuất bản dữ liệu lên Supabase thành công!');
          } catch (e) {
            setMessage(e instanceof Error ? e.message : 'Lỗi xuất bản lên Supabase.');
          } finally {
            setBusy(false);
          }
        }}><CloudUpload size={18} /> Xuất bản lên Cloud</button>
        <button className="btn btn-secondary" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            const cloud = await fetchModsFromCloud();
            if (!cloud) throw new Error('Chưa có dữ liệu mod nào trên Cloud.');
            const next = normalizeStudioMods(parseStudioMods(JSON.stringify(cloud)), gameDb);
            await checkNativeEdits(next);
            const issue = catalogError(gameDb, next) ?? encounterEditError(gameDb, next);
            if (issue) throw new Error(issue);
            const checked = replacePetCatalog(mods, next, playerSave, gameDb.db[0].length);
            protectOwnedSkills(withStudioSkills(gameDb, next), checked);
            if (!await onUpdateMods(checked)) return;
            setMessage('Đã tải dữ liệu mới nhất từ Supabase!');
          } catch (e) {
            setMessage(e instanceof Error ? e.message : 'Lỗi tải dữ liệu từ Supabase.');
          } finally {
            setBusy(false);
          }
        }}><CloudDownload size={18} /> Tải từ Cloud</button>
      </div>
    </section>
    <section className="panel studio-card">
      <h2>Dữ liệu hiện tại</h2>
      <p>{mods.items.length} vật phẩm · {mods.pets.length} sủng vật · {mods.npcs.length} NPC</p>
      <p className="muted">{Object.keys(mods.editedMaps).length} bản đồ đã chỉnh · {Object.keys(mods.editedEncounters ?? {}).length} phòng gặp hoang dã đã chỉnh · {mods.portals.length} cổng</p>
      <button className="btn btn-danger" disabled={busy} onClick={restoreMods}><RotateCcw size={17} /> Khôi phục dữ liệu mod</button>
    </section>
  </div>;
}
