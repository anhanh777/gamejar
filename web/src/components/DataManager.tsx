import { useEffect, useRef, useState } from 'react';
import { CloudDownload, CloudUpload, Download, RotateCcw, Upload } from 'lucide-react';
import { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { fetchModsFromCloud, publishModsToCloud } from '../services/supabaseClient';
import { createStartingSave, createStudioMods, normalizeStudioMods, parseStudioMods, readSaveRecovery } from '../services/gameData';
import { replacePetCatalog } from '../services/petCatalog';
import { hasSpriteArtwork } from '../services/spriteRenderer';
import { speciesProfileError } from '../services/petProfile';
import { decodeArtwork, imageSource, referencedArtwork } from '../services/studioArtwork';

interface DataManagerProps {
  mods: StudioModState;
  gameDb: GameDatabase;
  playerSave: PlayerSaveState;
  onUpdateMods: (next: StudioModState) => void;
}

export function DataManager({ mods, gameDb, playerSave, onUpdateMods }: DataManagerProps) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingImport = useRef<AbortController>();
  useEffect(() => () => pendingImport.current?.abort(), []);
  const recovery = readSaveRecovery();

  function download(raw: string, filename: string) {
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importMods(file: File) {
    const request = new AbortController();
    pendingImport.current = request;
    setBusy(true);
    try {
      const next = normalizeStudioMods(parseStudioMods(await file.text()), gameDb);
      if (Object.keys(next.skillArtwork ?? {}).some((id) => !gameDb.db[1][Number(id)])) {
        throw new Error('Gói mod gán hình ảnh cho mã kỹ năng không có trong JAR.');
      }
      const originalCount = gameDb.db[0].length;
      if (next.pets.filter((pet) => pet.id < originalCount).length !== originalCount) {
        throw new Error('Gói mod phải có đủ các loài gốc trong JAR.');
      }
      if (next.pets.some((pet) => Boolean(pet.isCustom) !== (pet.id >= originalCount))) {
        throw new Error('Gói mod có loài gốc hoặc loài tùy chỉnh dùng sai vùng mã.');
      }
      const checked = replacePetCatalog(mods, next, playerSave, originalCount);
      const initial = createStartingSave(checked);
      if ('error' in initial) throw new Error('Cấu hình Khi chơi mới. ' + initial.error);
      const current = new Map(mods.pets.map((pet) => [pet.id, pet]));
      const sprites = new Set<number>();
      for (const pet of checked.pets) {
        const error = speciesProfileError(gameDb, checked, pet);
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
      const decoded = await Promise.all(uploaded.map((id) => decodeArtwork(imageSource(checked.customAssets, id) ?? '')));
      if (request.signal.aborted) return;
      const broken = uploaded.filter((_, index) => !decoded[index]);
      if (broken.length) throw new Error('Không mở được ảnh trong gói mod: ' + broken.join(', '));
      onUpdateMods(checked);
      setMessage('Đã nạp và lưu gói mod.');
    } catch (error) {
      if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : 'Không thể nạp gói mod.');
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  function restoreMods() {
    try {
      const checked = replacePetCatalog(mods, createStudioMods(gameDb), playerSave, gameDb.db[0].length);
      if (!window.confirm('Khôi phục dữ liệu gốc cho tất cả tab Studio?')) return;
      onUpdateMods(checked);
      setMessage('Đã khôi phục dữ liệu gốc.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể khôi phục gói mod.');
    }
  }

  return <div className="studio-cards">
    <section className="panel studio-card">
      <h2>Nhập và xuất gói mod</h2>
      <p className="muted">Xuất bản đồ, NPC, hội thoại, sủng vật, vật phẩm, kỹ năng và ảnh đã chỉnh vào gói JSON. Bạn có thể nạp lại gói vào Studio hoặc đưa cho công cụ đóng gói JAR.</p>
      <div className="sheet-actions">
        <button className="btn btn-primary" onClick={() => download(JSON.stringify(mods, null, 2), 'vqsv-studio-mods.json')}><Download size={18} /> Xuất JSON</button>
        <label className="btn btn-secondary file-button"><Upload size={18} /> Nhập JSON
          <input type="file" accept=".json" aria-label="Nhập gói mod JSON" disabled={busy} onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importMods(file);
            event.target.value = '';
          }} />
        </label>
      </div>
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
            const next = normalizeStudioMods(cloud, gameDb);
            const checked = replacePetCatalog(mods, next, playerSave, gameDb.db[0].length);
            onUpdateMods(checked);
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
      <p className="muted">{Object.keys(mods.editedMaps).length} bản đồ đã chỉnh · {mods.portals.length} cổng</p>
      <button className="btn btn-danger" disabled={busy} onClick={restoreMods}><RotateCcw size={17} /> Khôi phục dữ liệu mod</button>
    </section>
  </div>;
}
