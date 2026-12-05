import { useEffect, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { EncounterConfig, EncounterRoll, EncounterTerrain, GameDatabase, GameMap, StudioModState } from '../types/game';
import { encounterPool, encounterQualityFactors, encounterTerrains, isEncounterConfig, isEncounterTerrain,
  rollEncounter, roomEncounters } from '../services/mapEncounters';
import { petPortraitSource } from '../services/studioArtwork';
import { SpritePreview } from './SpritePreview';

export function MapEncounterEditor({ gameDb, mods, map, selectedTile, onSave, onTest }: {
  gameDb: GameDatabase;
  mods: StudioModState;
  map: GameMap;
  selectedTile?: { x: number; y: number };
  onSave: (next: StudioModState) => Promise<boolean>;
  onTest: (mapId: number, roomId: number, terrain: EncounterTerrain, roll: EncounterRoll,
    tile?: { x: number; y: number }) => Promise<void>;
}) {
  const [selectedRoomId, setSelectedRoomId] = useState<number>();
  const [drafts, setDrafts] = useState<Record<number, EncounterConfig>>({});
  const [terrain, setTerrain] = useState<EncounterTerrain>();
  const [petToAdd, setPetToAdd] = useState('');
  const [status, setStatus] = useState('');
  const [testing, setTesting] = useState(false);
  useEffect(() => { setTerrain(undefined); }, [selectedTile]);
  const rooms = gameDb.encounterRooms?.filter((room) => room.mapId === map.id) ?? [];
  const room = rooms.find((entry) => entry.id === selectedRoomId) ?? rooms[0];
  if (!room) return <p className="muted">Map này chưa có phòng trong bảng gặp hoang dã của JAR.</p>;

  const saved = roomEncounters(room, mods);
  const draft = drafts[room.id];
  const config = draft ?? saved;
  const tileTerrain = selectedTile && map.layers[0]?.grid?.[selectedTile.y]?.[selectedTile.x];
  const group = terrain ?? (isEncounterTerrain(tileTerrain) ? tileTerrain : 0);
  const pool = encounterPool(config, mods, group);
  const activePets = mods.pets.filter((pet) => !pet.archived);
  const selectedPet = activePets.find((pet) => String(pet.id) === petToAdd);
  const canAddPet = selectedPet && !config.species.some((entry) => entry.petId === selectedPet.id && entry.terrain === group);
  const valid = isEncounterConfig(config);

  function update(change: Partial<EncounterConfig>) {
    setDrafts({ ...drafts, [room.id]: { ...config, ...change } });
    setStatus('');
  }

  function discard() {
    const next = { ...drafts };
    delete next[room.id];
    setDrafts(next);
  }

  async function save(restore = false) {
    if (!restore && !valid) return;
    const editedEncounters = { ...mods.editedEncounters };
    if (restore) delete editedEncounters[room.id];
    else editedEncounters[room.id] = config;
    try {
      if (!await onSave({ ...mods, editedEncounters })) return;
      discard();
      setStatus(restore ? 'Đã dùng lại cấu hình gốc của phòng.' : 'Đã lưu cấu hình phòng.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không lưu được cấu hình.');
    }
  }

  async function test(petId?: number) {
    const roll = rollEncounter(config, mods, group, petId);
    if (!roll) return setStatus('Nhóm này chưa có sủng vật khả dụng để thử.');
    setTesting(true);
    try {
      await onTest(map.id, room.id, group, roll, selectedTile);
      setStatus('Đang thử cấp ' + roll.level + ' · Phẩm chất ' + roll.quality + '.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không mở được trận thử.');
    } finally {
      setTesting(false);
    }
  }

  return <div className="pet-profile-stack map-encounter-editor">
    <h2>Sủng vật hoang dã</h2>
    <label>Phòng<select value={room.id} onChange={(event) => { setSelectedRoomId(Number(event.target.value)); setStatus(''); }}>
      {rooms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.scene}/{entry.room}</option>)}
    </select></label>
    <label className="map-encounter-toggle"><input type="checkbox" checked={config.enabled}
      onChange={(event) => update({ enabled: event.target.checked })} /> Cho gặp hoang dã</label>
    <div className="editor-fields">
      <label>Cấp thấp nhất<input type="number" min={1} max={50} value={config.minLevel}
        onChange={(event) => update({ minLevel: Number(event.target.value) })} /></label>
      <label>Cấp cao nhất<input type="number" min={1} max={50} value={config.maxLevel}
        onChange={(event) => update({ maxLevel: Number(event.target.value) })} /></label>
    </div>
    <label>Nhóm địa hình<select value={terrain ?? ''} onChange={(event) =>
      setTerrain(event.target.value === '' ? undefined : Number(event.target.value) as EncounterTerrain)}>
      <option value="">Theo ô trên map · {encounterTerrains.find(({ id }) => id === group)?.name}</option>
      {encounterTerrains.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    {config.species.every((entry) => entry.terrain !== group) && <small>Nhóm này chưa có sủng vật.</small>}
    {config.species.map((entry, index) => {
      if (entry.terrain !== group) return null;
      const pet = mods.pets.find((candidate) => candidate.id === entry.petId);
      const editQuality = (field: 'minQuality' | 'maxQuality', value: number) =>
        update({ species: config.species.map((candidate, position) => position === index ? { ...candidate, [field]: value } : candidate) });
      return <article key={entry.petId + ':' + index} className="pet-frame-editor">
        <div className="skill-catalog-card-title">
          {pet && <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId}
            imageUrl={petPortraitSource(mods.customAssets, pet)} size={40} />}
          <div><strong>{pet?.name ?? 'Pet #' + entry.petId}</strong>
            <small>{pet && !pet.archived ? (100 / pool.length).toLocaleString('vi', { maximumFractionDigits: 1 }) + '% trong nhóm' : 'Đã ẩn hoặc thiếu hồ sơ'}</small></div>
        </div>
        <div className="editor-fields">
          {(['minQuality', 'maxQuality'] as const).map((field) => <label key={field}>
            {field === 'minQuality' ? 'Phẩm chất từ' : 'Đến'}<select value={entry[field]}
              onChange={(event) => editQuality(field, Number(event.target.value))}>
              {encounterQualityFactors.map((factor, rank) => <option key={factor} value={rank + 1}>{rank + 1} · {factor}%</option>)}
            </select>
          </label>)}
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn btn-secondary" disabled={testing || !valid || !pet || pet.archived}
            onClick={() => void test(entry.petId)}><Play size={15} /> Thử pet</button>
          <button type="button" className="btn btn-icon" aria-label={'Gỡ ' + (pet?.name ?? entry.petId)}
            onClick={() => update({ species: config.species.filter((_, position) => position !== index) })}><Trash2 size={15} /></button>
        </div>
      </article>;
    })}
    <label>Thêm sủng vật<select value={petToAdd} onChange={(event) => setPetToAdd(event.target.value)}>
      <option value="">Chọn từ kho</option>
      {activePets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name} · #{pet.id}</option>)}
    </select></label>
    <div className="sheet-actions">
      <button type="button" className="btn btn-secondary" disabled={!canAddPet} onClick={() => {
        if (!canAddPet) return;
        update({ species: [...config.species, { petId: selectedPet.id, terrain: group, minQuality: 1, maxQuality: 2 }] });
        setPetToAdd('');
      }}><Plus size={15} /> Thêm vào nhóm</button>
      <button type="button" className="btn btn-secondary" disabled={testing || !valid || !config.enabled || !pool.length}
        onClick={() => void test()}><Play size={15} /> Thử gặp</button>
    </div>
    {!valid && <small role="status">Kiểm tra khoảng cấp, phẩm chất và danh sách pet khi bật gặp hoang dã.</small>}
    <div className="sheet-actions">
      <button type="button" className="btn btn-primary" disabled={!draft || !valid} onClick={() => save()}>Lưu phòng</button>
      {draft && <button type="button" className="btn btn-secondary" onClick={() => { discard(); setStatus(''); }}>Hủy bản nháp</button>}
      {mods.editedEncounters?.[room.id] && <button type="button" className="btn btn-secondary" onClick={() => save(true)}>Khôi phục gốc</button>}
    </div>
    {status && <small role="status">{status}</small>}
  </div>;
}
