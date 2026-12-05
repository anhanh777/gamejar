import { useEffect, useRef, useState } from 'react';
import { PawPrint, Play, Plus, Trash2, X } from 'lucide-react';
import type { CustomPet, EncounterConfig, EncounterRoll, EncounterTerrain, GameDatabase, GameMap, StudioModState } from '../types/game';
import { encounterPool, encounterQualityFactors, encounterTerrains, isEncounterConfig, isEncounterTerrain,
  rollEncounter, roomEncounters } from '../services/mapEncounters';
import { petPortraitSource } from '../services/studioArtwork';
import { SpritePreview } from './SpritePreview';

type Quality = Pick<EncounterConfig['species'][number], 'minQuality' | 'maxQuality'>;
const DEFAULT_QUALITY: Quality = { minQuality: 1, maxQuality: 2 };

function QualityFields({ quality, onChange }: { quality: Quality; onChange: (quality: Quality) => void }) {
  return <div className="editor-fields map-encounter-quality">
    <label>Phẩm chất từ<select value={quality.minQuality} onChange={(event) => {
      const minQuality = Number(event.target.value);
      onChange({ minQuality, maxQuality: Math.max(minQuality, quality.maxQuality) });
    }}>
      {encounterQualityFactors.map((factor, rank) => <option key={factor} value={rank + 1}>{rank + 1} · {factor}%</option>)}
    </select></label>
    <label>Đến<select value={quality.maxQuality} onChange={(event) => {
      const maxQuality = Number(event.target.value);
      onChange({ maxQuality, minQuality: Math.min(maxQuality, quality.minQuality) });
    }}>
      {encounterQualityFactors.map((factor, rank) => <option key={factor} value={rank + 1}>{rank + 1} · {factor}%</option>)}
    </select></label>
  </div>;
}

function Portrait({ pet, assets, size = 42 }: {
  pet: CustomPet;
  assets: StudioModState['customAssets'];
  size?: number;
}) {
  return <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId}
    imageUrl={petPortraitSource(assets, pet)} size={size} fitArtwork />;
}

function PetAvatar({ pet, assets, selected, onSelect }: {
  pet: CustomPet;
  assets: StudioModState['customAssets'];
  selected: boolean;
  onSelect: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  const name = pet.name + ' · #' + pet.id;

  useEffect(() => {
    if (!button.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, []);

  return <button ref={button} type="button" className="map-pet-avatar" title={name} aria-label={name}
    aria-pressed={selected} onClick={onSelect}>
    {visible ? <Portrait pet={pet} assets={assets} size={46} /> : <PawPrint size={18} aria-hidden="true" />}
  </button>;
}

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
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const [petToAdd, setPetToAdd] = useState<number>();
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const [editingIndex, setEditingIndex] = useState<number>();
  const [status, setStatus] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setTerrain(undefined); }, [selectedTile]);
  const rooms = gameDb.encounterRooms?.filter((room) => room.mapId === map.id) ?? [];
  const room = rooms.find((entry) => entry.id === selectedRoomId) ?? rooms[0];
  const tileTerrain = selectedTile && map.layers[0]?.grid?.[selectedTile.y]?.[selectedTile.x];
  const group = terrain ?? (isEncounterTerrain(tileTerrain) ? tileTerrain : 0);
  useEffect(() => {
    setEditingIndex(undefined);
    setPicking(false);
    setPetToAdd(undefined);
    setQuery('');
  }, [room?.id, group]);

  if (!room) return <p className="muted">Map này chưa có phòng trong bảng gặp hoang dã của JAR.</p>;

  const saved = roomEncounters(room, mods);
  const draft = drafts[room.id];
  const config = draft ?? saved;
  const pool = encounterPool(config, mods, group);
  const assignedIds = new Set(config.species.filter((entry) => entry.terrain === group).map((entry) => entry.petId));
  const candidates = mods.pets.filter((pet) => !pet.archived && !assignedIds.has(pet.id));
  const selectedPet = candidates.find((pet) => pet.id === petToAdd);
  const term = query.toLocaleLowerCase('vi').trim();
  const filtered = candidates.filter((pet) => pet.name.toLocaleLowerCase('vi').includes(term) || ('#' + pet.id).includes(term));
  const editing = editingIndex === undefined ? undefined : config.species[editingIndex];
  const editingPet = editing && mods.pets.find((pet) => pet.id === editing.petId);
  const valid = isEncounterConfig(config);

  function update(change: Partial<EncounterConfig>) {
    setDrafts((current) => ({ ...current, [room.id]: { ...config, ...change } }));
    setStatus('');
  }

  function discard() {
    setEditingIndex(undefined);
    setDrafts((current) => {
      const next = { ...current };
      delete next[room.id];
      return next;
    });
  }

  async function save(restore = false) {
    if (saving || (!restore && !valid)) return;
    const editedEncounters = { ...mods.editedEncounters };
    if (restore) delete editedEncounters[room.id];
    else editedEncounters[room.id] = config;
    setSaving(true);
    try {
      if (!await onSave({ ...mods, editedEncounters })) return;
      discard();
      setStatus(restore ? 'Đã dùng lại cấu hình gốc của phòng.' : 'Đã lưu cấu hình phòng.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không lưu được cấu hình.');
    } finally {
      setSaving(false);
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

  return <fieldset className="map-encounter-editor" aria-label="Cấu hình gặp hoang dã" disabled={saving}>
    <div className="editor-fields map-encounter-location">
      <label>Phòng<select value={room.id} onChange={(event) => { setSelectedRoomId(Number(event.target.value)); setStatus(''); }}>
        {rooms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.scene}/{entry.room}</option>)}
      </select></label>
      <label>Nhóm địa hình<select value={terrain ?? ''} onChange={(event) =>
        setTerrain(event.target.value === '' ? undefined : Number(event.target.value) as EncounterTerrain)}>
        <option value="">Theo ô trên map · {encounterTerrains.find(({ id }) => id === group)?.name}</option>
        {encounterTerrains.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
    </div>
    <div className="editor-fields">
      <label>Cấp thấp nhất<input type="number" min={1} max={50} value={config.minLevel}
        onChange={(event) => update({ minLevel: Number(event.target.value) })} /></label>
      <label>Cấp cao nhất<input type="number" min={1} max={50} value={config.maxLevel}
        onChange={(event) => update({ maxLevel: Number(event.target.value) })} /></label>
    </div>
    <label className="map-encounter-toggle"><input type="checkbox" checked={config.enabled}
      onChange={(event) => update({ enabled: event.target.checked })} /> Cho gặp hoang dã</label>
    <div className="studio-toolbar">
      <strong>Pet trong nhóm <small>({assignedIds.size})</small></strong>
      <button type="button" className="btn btn-secondary" aria-expanded={picking} onClick={() => {
        setPicking(!picking);
        setEditingIndex(undefined);
        setPetToAdd(undefined);
        setQuery('');
      }}>{picking ? <X size={15} /> : <Plus size={15} />}{picking ? 'Đóng kho' : 'Thêm pet'}</button>
    </div>
    {assignedIds.size ? <div className="map-wild-grid">
      {config.species.map((entry, index) => {
        if (entry.terrain !== group) return null;
        const pet = mods.pets.find((candidate) => candidate.id === entry.petId);
        return <button key={entry.petId + ':' + index} type="button" className="map-wild-card"
          aria-expanded={editingIndex === index} onClick={() => {
            setEditingIndex(editingIndex === index ? undefined : index);
            setPicking(false);
          }}>
          {pet && <Portrait pet={pet} assets={mods.customAssets} />}
          <span><strong>{pet?.name ?? 'Pet #' + entry.petId}</strong>
            <small>{pet && !pet.archived
              ? (100 / pool.length).toLocaleString('vi', { maximumFractionDigits: 1 }) + '% · PC ' + entry.minQuality + '–' + entry.maxQuality
              : 'Đã ẩn hoặc thiếu hồ sơ'}</small></span>
        </button>;
      })}
    </div> : <p className="muted">Nhóm này chưa có sủng vật.</p>}
    {editing && editing.terrain === group && <section className="map-pet-settings" aria-label="Cấu hình pet đã gán">
      <div className="studio-toolbar">
        <h3>{editingPet?.name ?? 'Pet #' + editing.petId}</h3>
        <button type="button" className="btn btn-icon" aria-label="Đóng cấu hình pet" onClick={() => setEditingIndex(undefined)}><X size={16} /></button>
      </div>
      <QualityFields quality={editing} onChange={(next) => update({
        species: config.species.map((entry, index) => index === editingIndex ? { ...entry, ...next } : entry),
      })} />
      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" disabled={testing || !valid || !editingPet || editingPet.archived}
          onClick={() => void test(editing.petId)}><Play size={15} /> Thử pet</button>
        <button type="button" className="btn btn-danger" onClick={() => {
          update({ species: config.species.filter((_, index) => index !== editingIndex) });
          setEditingIndex(undefined);
        }}><Trash2 size={15} /> Gỡ khỏi nhóm</button>
      </div>
    </section>}
    {picking && <section className="map-pet-settings" aria-label="Kho pet cho bản đồ">
      <input type="search" aria-label="Tìm pet trong kho" placeholder="Tìm theo tên hoặc mã pet"
        value={query} onChange={(event) => setQuery(event.target.value)} />
      {filtered.length ? <div className="map-pet-avatar-grid">
        {filtered.map((pet) => <PetAvatar key={pet.id} pet={pet} assets={mods.customAssets} selected={selectedPet?.id === pet.id}
          onSelect={() => { setPetToAdd(pet.id); setQuality(DEFAULT_QUALITY); }} />)}
      </div> : <p className="muted">{candidates.length ? 'Không tìm thấy pet phù hợp.' : 'Mọi pet khả dụng đã có trong nhóm.'}</p>}
      {selectedPet && <>
        <div className="map-selected-pet"><Portrait pet={selectedPet} assets={mods.customAssets} />
          <strong>{selectedPet.name}</strong></div>
        <QualityFields quality={quality} onChange={setQuality} />
        <button type="button" className="btn btn-secondary" onClick={() => {
          update({ species: [...config.species, { petId: selectedPet.id, terrain: group, ...quality }] });
          setPetToAdd(undefined);
          setEditingIndex(config.species.length);
          setPicking(false);
          setStatus('Đã thêm vào bản nháp. Bấm Lưu phòng để áp dụng.');
        }}><Plus size={15} /> Thêm vào nhóm</button>
      </>}
    </section>}
    {!valid && <small role="status">Kiểm tra khoảng cấp, phẩm chất và danh sách pet khi bật gặp hoang dã.</small>}
    <div className="sheet-actions map-encounter-actions">
      <button type="button" className="btn btn-primary" disabled={!draft || !valid} onClick={() => void save()}>Lưu phòng</button>
      <button type="button" className="btn btn-secondary" disabled={testing || !valid || !config.enabled || !pool.length}
        onClick={() => void test()}><Play size={15} /> Thử gặp</button>
      {draft && <button type="button" className="btn btn-quiet" onClick={() => { discard(); setStatus(''); }}>Hủy bản nháp</button>}
      {mods.editedEncounters?.[room.id] && <button type="button" className="btn btn-quiet" onClick={() => void save(true)}>Khôi phục gốc</button>}
    </div>
    {status && <small role="status">{status}</small>}
  </fieldset>;
}
