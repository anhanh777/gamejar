import { useEffect, useMemo, useRef, useState } from 'react';
import { EyeOff, MapPin, RotateCcw, Save } from 'lucide-react';
import type { GameDatabase, GameMap, StudioModState, TileDef } from '../types/game';
import { loadMap, loadModTiles } from '../services/gameData';
import { loadTilesetImages, renderMapToCanvas } from '../services/mapRenderer';
import { editableNpcAppearance, fallbackNpcDialogId, nativeNpcDependencies, nativeNpcPositionError, nativeNpcSprites,
  npcEventLines, npcFieldKey, npcLineKey, npcTalkKey, type NpcField } from '../services/nativeNpcs';
import { storyTitle, type StoryPath, type StoryRoom } from '../services/storyPath';
import { SpritePreview } from './SpritePreview';

type Actor = StoryRoom['room']['actors'][number];
type Edits = Record<string, string | number>;

export function OriginalNpcEditor({ location, actor, story, gameDb, mods, onSave }: {
  location: StoryRoom;
  actor: Actor & { name: string };
  story: StoryPath;
  gameDb: GameDatabase;
  mods: StudioModState;
  onSave: (mods: StudioModState) => Promise<boolean>;
}) {
  const { room, path } = location;
  const saved = mods.nativeEdits?.[path] ?? {};
  const field = (field: NpcField) => npcFieldKey(room.id, actor.id, field);
  const baselines: Edits = { [field('sprite')]: actor.spriteId, [field('x')]: actor.x,
    [field('y')]: actor.y, [field('hidden')]: 0 };
  const lines = npcEventLines(location, actor.id).map((line) =>
    ({ ...line, key: npcLineKey(room.id, actor.id, line.event, line.command) }));
  for (const line of lines) baselines[line.key] = saved[room.id + ':0:' + line.textId] ?? room.strings[line.textId];
  const talkId = fallbackNpcDialogId(actor);
  const talkKey = npcTalkKey(room.id, actor.id);
  if (talkId !== undefined && gameDb.npcDialog[talkId]?.length) {
    baselines[talkKey] = mods.editedDialogs[talkId]?.[0] ?? mods.nativeEdits?.['data/script/npcDialog.mid']?.['0:' + talkId + ':0']
      ?? gameDb.npcDialog[talkId][0];
  }
  const [draft, setDraft] = useState<Edits>({});
  const [preview, setPreview] = useState<{ map: GameMap; tiles: TileDef[]; images: HTMLImageElement[] }>();
  const [mapError, setMapError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const editedMap = mods.editedMaps[room.mapId];
  const dependencies = useMemo(() => nativeNpcDependencies(story, location, actor), [story, location, actor.id]);
  const sprites = useMemo(() => [...nativeNpcSprites(story)].sort(([a], [b]) => a - b), [story]);
  const editableSprite = editableNpcAppearance(actor);
  const value = (key: string) => draft[key] ?? saved[key] ?? baselines[key];
  const x = Number(value(field('x'))), y = Number(value(field('y')));
  const sprite = Number(value(field('sprite')));
  const hidden = value(field('hidden')) === 1;
  const positionChanged = x !== actor.x || y !== actor.y;
  const dirty = Object.keys(draft).some((key) => draft[key] !== (saved[key] ?? baselines[key]));
  const size = preview?.map.tileSize || 16;

  useEffect(() => {
    let active = true;
    async function load() {
      const map = editedMap ?? await loadMap(room.mapId);
      const [tiles, images] = await Promise.all([
        loadModTiles(map.tilesetId), loadTilesetImages(gameDb.modInfo[map.tilesetId] ?? []),
      ]);
      if (active) setPreview({ map, tiles, images });
    }
    void load().catch(() => { if (active) setMapError(true); });
    return () => { active = false; };
  }, [room.mapId, editedMap, gameDb.modInfo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !preview) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.width = preview.map.width * size;
    canvas.height = preview.map.height * size;
    renderMapToCanvas(context, preview.map, preview.tiles, preview.images, 0, 0, canvas.width, canvas.height, { showGrid: true });
    context.strokeStyle = '#ffe6a8';
    context.lineWidth = 2;
    context.strokeRect(Math.floor(x / size) * size + 1, Math.floor(y / size) * size + 1, size - 2, size - 2);
  }, [preview, x, y, size]);

  const occupied = [
    ...room.actors.filter(({ id }) => id !== actor.id).map((entry) => ({
      x: Number(saved[npcFieldKey(room.id, entry.id, 'x')] ?? entry.x),
      y: Number(saved[npcFieldKey(room.id, entry.id, 'y')] ?? entry.y),
    })),
    ...mods.npcs.filter(({ mapId }) => mapId === room.mapId).map(({ x, y }) => ({ x: x * size, y: y * size })),
    ...mods.portals.flatMap((portal) => [
      ...(portal.fromMapId === room.mapId ? [{ x: portal.x * size, y: portal.y * size }] : []),
      ...(portal.toMapId === room.mapId ? [{ x: portal.toX * size, y: portal.toY * size }] : []),
    ]),
  ];
  const positionError = positionChanged && (!preview ? 'Cần tải bản đồ để kiểm tra tọa độ.'
    : nativeNpcPositionError(preview.map, x, y, occupied));
  const hasChanges = Object.keys(baselines).some((key) => saved[key] !== undefined);
  const update = (patch: Edits) => { setDraft((previous) => ({ ...previous, ...patch })); setStatus(''); };

  async function save() {
    if (!dirty || positionError || saving) return;
    const next = { ...saved };
    for (const [key, changed] of Object.entries(draft)) {
      if (changed === baselines[key]) delete next[key];
      else next[key] = changed;
    }
    const nativeEdits = { ...mods.nativeEdits };
    if (Object.keys(next).length) nativeEdits[path] = next;
    else delete nativeEdits[path];
    setSaving(true);
    try {
      if (await onSave({ ...mods, nativeEdits: Object.keys(nativeEdits).length ? nativeEdits : undefined })) {
        setDraft({});
        setStatus('Đã lưu hồ sơ NPC gốc vào gói mod.');
      }
    } finally {
      setSaving(false);
    }
  }

  return <section className="studio-card panel native-npc-profile" aria-label="Hồ sơ NPC gốc">
    <div className="studio-toolbar">
      <div className="native-npc-heading"><SpritePreview spriteId={sprite} size={56} />
        <div><h2 ref={heading} tabIndex={-1}>{actor.name}</h2><small>NPC #{actor.id} · Cảnh {location.scene}, phòng {room.id}{hidden ? ' · Đã ẩn' : ''}</small></div></div>
    </div>
    <fieldset className="native-npc-fields" disabled={saving}>
      <label className="settings-field">Hình NPC<select value={sprite} disabled={!editableSprite}
        onChange={(event) => update({ [field('sprite')]: Number(event.target.value) })}>
        {!sprites.some(([id]) => id === sprite) && <option value={sprite}>Sprite #{sprite}</option>}
        {sprites.map(([id, name]) => <option key={id} value={id}>#{id}{name ? ' · ' + name : ''}</option>)}
      </select></label>
      {!editableSprite && <small>Nhân vật này dùng sprite hoặc chế độ riêng của JAR.</small>}
      <div className="native-npc-subheading"><MapPin size={16} aria-hidden="true" /><h3>Vị trí trên Map #{room.mapId}</h3></div>
      {preview ? <div className="map-link-preview">
        <canvas ref={canvasRef} className="pixel-canvas" aria-label="Bản đồ vị trí NPC"
          onClick={(event) => {
            if (dependencies.protectedPosition || saving) return;
            const box = event.currentTarget.getBoundingClientRect();
            const col = Math.floor((event.clientX - box.left) * preview.map.width / box.width);
            const row = Math.floor((event.clientY - box.top) * preview.map.height / box.height);
            update({ [field('x')]: col * size + Math.floor(size / 2), [field('y')]: row * size + Math.floor(size / 2) });
          }} />
      </div> : <small>{mapError ? 'Không tải được hình bản đồ.' : 'Đang tải bản đồ…'}</small>}
      <div className="editor-fields">
        <label className="settings-field">X (px)<input type="number" min={0} step={1} max={32767} disabled={dependencies.protectedPosition}
          value={Number.isFinite(x) ? x : ''} onChange={(event) => update({ [field('x')]: event.target.valueAsNumber })} /></label>
        <label className="settings-field">Y (px)<input type="number" min={0} step={1} max={32767} disabled={dependencies.protectedPosition}
          value={Number.isFinite(y) ? y : ''} onChange={(event) => update({ [field('y')]: event.target.valueAsNumber })} /></label>
      </div>
      {positionError && <small role="status">{positionError}</small>}
      <label className="mount-toggle"><input type="checkbox" checked={hidden} disabled={dependencies.protectedPosition}
        onChange={(event) => update({ [field('hidden')]: event.target.checked ? 1 : 0 })} />
        <EyeOff size={16} aria-hidden="true" /> Ẩn NPC trong JAR</label>
      <div className="native-npc-dependencies">
        <h3>Nhiệm vụ và sự kiện liên quan</h3>
        <small>{dependencies.protectedPosition
          ? 'Vị trí và trạng thái hiển thị được khóa theo vai trò hoặc liên kết gốc của NPC.'
          : 'Có thể di chuyển hoặc ẩn NPC này.'}</small>
        {dependencies.quests.length > 0 && <ul>{dependencies.quests.map((quest) =>
          <li key={quest.journal + ':' + quest.id}>{storyTitle(quest, mods.nativeEdits)}</li>)}</ul>}
        {dependencies.events.length > 0 && <small>{dependencies.events.map(({ owner, event }) =>
          'Cảnh ' + owner.scene + '/' + owner.room.id + ' · #' + event.id).join(' · ')}</small>}
        {dependencies.arrival && <small>Được dùng làm điểm đến của một cổng hoặc sự kiện chuyển cảnh.</small>}
      </div>
      <h3>Hội thoại của NPC</h3>
      {baselines[talkKey] !== undefined && <label className="settings-field">Lời thoại thường
        <textarea rows={2} maxLength={32767} value={String(value(talkKey))}
          onChange={(event) => update({ [talkKey]: event.target.value })} />
      </label>}
      {lines.map((line) => <label className="settings-field" key={line.key}>
        Sự kiện #{line.event} · Lời thoại {line.command + 1}
        <textarea rows={2} maxLength={32767} value={String(value(line.key))}
          onChange={(event) => update({ [line.key]: event.target.value })} />
      </label>)}
      {!lines.length && baselines[talkKey] === undefined && <small>Không tìm thấy lời thoại trực tiếp cho NPC này.</small>}
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" disabled={!dirty || Boolean(positionError)} onClick={() => void save()}>
          <Save size={16} /> Lưu NPC gốc
        </button>
        {hasChanges && <button type="button" className="btn btn-secondary" onClick={() => update(baselines)}>
          <RotateCcw size={16} /> Dùng lại hồ sơ gốc
        </button>}
        {dirty && <button type="button" className="btn btn-quiet" onClick={() => { setDraft({}); setStatus(''); }}>Hủy bản nháp</button>}
      </div>
    </fieldset>
    {status && <small role="status">{status}</small>}
  </section>;
}
