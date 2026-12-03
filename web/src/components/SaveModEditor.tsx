import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Coins, Gamepad2, Medal, Package, PawPrint, Plus, Save, Undo2 } from 'lucide-react';
import type { GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { LEVEL_LIMIT, STORAGE_LIMIT } from '../services/gameplay';
import { PET_ELEMENTS } from '../services/petCatalog';
import { applySaveModChanges, isHatchingEgg, modItemQuantity } from '../services/studioSaveMod';
import type { ModCurrency, SaveModChange } from '../services/studioSaveMod';
import { petPortraitSource } from '../services/studioArtwork';
import { GamePlayer } from './GamePlayer';
import { ItemIcon } from './ItemIcon';
import { resolveItemIconProps } from './ItemEditor';
import { SpritePreview } from './SpritePreview';

interface Props {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onSave: (save: PlayerSaveState) => void;
}

const CURRENCY_LABELS: Record<ModCurrency, string> = { gold: 'Vàng', medal: 'Huy chương' };
const formatAmount = (value: number | undefined) => (value ?? 0).toLocaleString('vi-VN');

export function SaveModEditor({ gameDb, mods, playerSave, onSave }: Props) {
  const [tab, setTab] = useState<'item' | 'pet' | 'currency'>('item');
  const [itemId, setItemId] = useState(mods.items[0]?.id);
  const [petId, setPetId] = useState(mods.pets.find((pet) => !pet.archived)?.id);
  const [itemMode, setItemMode] = useState<'add' | 'set'>('add');
  const [quantity, setQuantity] = useState('5');
  const [currency, setCurrency] = useState<ModCurrency>('gold');
  const [currencyMode, setCurrencyMode] = useState<'add' | 'set'>('add');
  const [currencyAmount, setCurrencyAmount] = useState('1000');
  const [level, setLevel] = useState('5');
  const [query, setQuery] = useState('');
  const [changes, setChanges] = useState<SaveModChange[]>([]);
  const [message, setMessage] = useState('');
  const [practice, setPractice] = useState<{ id: number; save: PlayerSaveState }>();
  const runNumber = useRef(0);
  const preview = useRef<HTMLElement>(null);
  useEffect(() => { if (practice) preview.current?.scrollIntoView({ block: 'nearest' }); }, [practice?.id]);

  const draft = useMemo(() => applySaveModChanges(playerSave, mods, changes), [playerSave, mods, changes]);
  const staged = 'save' in draft ? draft.save : playerSave;
  const search = query.trim().toLocaleLowerCase('vi');
  const matches = (entry: { name: string; id: number }) => (entry.name + ' #' + entry.id).toLocaleLowerCase('vi').includes(search);
  const items = mods.items.filter(matches);
  const pets = mods.pets.filter((pet) => !pet.archived && matches(pet));
  const item = items.find((entry) => entry.id === itemId) ?? items[0];
  const pet = pets.find((entry) => entry.id === petId) ?? pets[0];
  const bankSize = staged.storedPets?.length ?? 0;
  const CurrencyIcon = currency === 'gold' ? Coins : Medal;

  function add(change: SaveModChange) {
    const next = [...changes, change];
    const result = applySaveModChanges(playerSave, mods, next);
    if ('error' in result) return setMessage(result.error);
    setChanges(next);
    setMessage(change.category === 'pet' ? 'Đã gửi sủng vật vào ngân hàng của bản nháp.' : 'Đã cập nhật số lượng trong bản nháp.');
  }

  function commit() {
    if (!changes.length || 'error' in draft) return;
    try {
      onSave(draft.save);
      setChanges([]);
      setPractice(undefined);
      setMessage('Đã lưu thay đổi vào tiến trình của ' + playerSave.playerName + '.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được tiến trình.');
    }
  }

  return <div className="save-mod-layout">
    <section className="panel studio-card save-mod-controls">
      <nav className="sheet-tabs" aria-label="Danh mục mod">
        <button type="button" className={'btn ' + (tab === 'item' ? 'btn-primary' : 'btn-secondary')}
          aria-pressed={tab === 'item'} onClick={() => { setTab('item'); setQuery(''); }}><Package size={16} /> Mod vật phẩm</button>
        <button type="button" className={'btn ' + (tab === 'pet' ? 'btn-primary' : 'btn-secondary')}
          aria-pressed={tab === 'pet'} onClick={() => { setTab('pet'); setQuery(''); }}><PawPrint size={16} /> Mod sủng vật</button>
        <button type="button" className={'btn ' + (tab === 'currency' ? 'btn-primary' : 'btn-secondary')}
          aria-pressed={tab === 'currency'} onClick={() => setTab('currency')}><Coins size={16} /> Vàng &amp; Huy chương</button>
      </nav>
      {tab !== 'currency' && <label>Tìm theo tên hoặc mã<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
      {tab === 'item' ? <form className="save-mod-form" onSubmit={(event) => {
        event.preventDefault();
        if (item && quantity.trim()) add({ category: 'item', itemId: item.id, quantity: Number(quantity), mode: itemMode });
      }} noValidate>
        <label>Vật phẩm<select value={item?.id ?? ''} onChange={(event) => setItemId(Number(event.target.value))}>
          {!items.length && <option value="">Không tìm thấy vật phẩm</option>}
          {items.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} #{entry.id}</option>)}
        </select></label>
        {item && <>
          <div className="save-mod-selection">
            <ItemIcon {...resolveItemIconProps(item, mods)} size={48} />
            <div><strong>{item.name}</strong><p className="muted">{isHatchingEgg(item) ? 'Trong bộ ấp trứng' : 'Trong túi'} {modItemQuantity(playerSave, item)}
              {' · '} Bản nháp {modItemQuantity(staged, item)}</p></div>
          </div>
          <div className="editor-fields">
            <label>Cách đổi số lượng<select value={itemMode} onChange={(event) => setItemMode(event.target.value === 'set' ? 'set' : 'add')}>
              <option value="add">Cộng thêm</option><option value="set">Đặt số lượng chính xác</option>
            </select></label>
            <label>Số lượng<input type="number" min={itemMode === 'add' ? 1 : 0} step={1}
              value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
          </div>
          <button type="submit" className="btn btn-primary" disabled={!quantity.trim()}><Plus size={16} /> Thêm thay đổi vật phẩm</button>
        </>}
      </form> : tab === 'pet' ? <form className="save-mod-form" onSubmit={(event) => {
        event.preventDefault();
        if (pet && level.trim()) add({ category: 'pet', petId: pet.id, level: Number(level) });
      }} noValidate>
        <label>Loài sủng vật<select value={pet?.id ?? ''} onChange={(event) => setPetId(Number(event.target.value))}>
          {!pets.length && <option value="">Không tìm thấy sủng vật</option>}
          {pets.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} #{entry.id}</option>)}
        </select></label>
        {pet && <>
          <div className="save-mod-selection">
            <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId} imageUrl={petPortraitSource(mods.customAssets, pet)} size={54} />
            <div><strong>{pet.name}</strong><p className="muted">{PET_ELEMENTS[pet.element]} · {pet.hp} HP cơ bản</p></div>
          </div>
          <label>Cấp sủng vật<input type="number" min={1} max={LEVEL_LIMIT} step={1} value={level}
            onChange={(event) => setLevel(event.target.value)} /></label>
          <button type="submit" className="btn btn-primary" disabled={!level.trim() || bankSize >= STORAGE_LIMIT}>
            <Box size={16} /> Gửi vào ngân hàng bản nháp
          </button>
          {bankSize >= STORAGE_LIMIT && <p className="muted">Ngân hàng sủng vật đã đầy.</p>}
        </>}
      </form> : <form className="save-mod-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        if (currencyAmount.trim()) add({ category: 'currency', currency, mode: currencyMode, quantity: Number(currencyAmount) });
      }}>
        <label>Loại tiền<select value={currency} onChange={(event) => setCurrency(event.target.value === 'medal' ? 'medal' : 'gold')}>
          <option value="gold">Vàng</option><option value="medal">Huy chương</option>
        </select></label>
        <div className="save-mod-selection"><CurrencyIcon size={30} aria-hidden="true" />
          <div><strong>{CURRENCY_LABELS[currency]}</strong><p className="muted">Hiện có {formatAmount(playerSave[currency])} · Bản nháp {formatAmount(staged[currency])}</p></div>
        </div>
        <div className="editor-fields">
          <label>Cách đổi số dư<select value={currencyMode} onChange={(event) => setCurrencyMode(event.target.value === 'set' ? 'set' : 'add')}>
            <option value="add">Cộng thêm</option><option value="set">Đặt số dư chính xác</option>
          </select></label>
          <label>Số tiền<input type="number" min={currencyMode === 'add' ? 1 : 0} step={1} value={currencyAmount}
            onChange={(event) => setCurrencyAmount(event.target.value)} /></label>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!currencyAmount.trim()}><Plus size={16} /> Thêm thay đổi số dư</button>
      </form>}
    </section>
    <section className="panel studio-card save-mod-review">
      <header><h2>Bản nháp của {playerSave.playerName}</h2><p className="muted">Ngân hàng {bankSize}/{STORAGE_LIMIT} · Đội hình {staged.party.length}</p>
        {tab === 'currency' && <p className="muted">{formatAmount(staged.gold)} vàng · {formatAmount(staged.medal)} huy chương</p>}</header>
      {!changes.length ? <p className="muted">Chưa có thay đổi.</p> : <ol className="save-mod-changes">{changes.map((change, index) =>
        <li key={index}>{change.category === 'pet'
          ? (mods.pets.find((entry) => entry.id === change.petId)?.name ?? '#' + change.petId) + ' cấp ' + change.level + ' → Ngân hàng'
          : (change.mode === 'add' ? '+' : 'Đặt ') + change.quantity.toLocaleString('vi-VN') + ' ' + (change.category === 'currency'
            ? CURRENCY_LABELS[change.currency].toLocaleLowerCase('vi')
            : mods.items.find((entry) => entry.id === change.itemId)?.name ?? '#' + change.itemId)}</li>)}</ol>}
      {'error' in draft && <p role="alert">{draft.error}</p>}
      {message && <p role="status">{message}</p>}
      <div className="sheet-actions">
        <button type="button" className="btn btn-secondary" disabled={!changes.length} onClick={() => {
          setChanges((current) => current.slice(0, -1)); setMessage(''); setPractice(undefined);
        }}><Undo2 size={16} /> Hoàn tác mục cuối</button>
        <button type="button" className="btn btn-secondary" disabled={!changes.length || 'error' in draft}
          onClick={() => setPractice({ id: ++runNumber.current, save: structuredClone(staged) })}><Gamepad2 size={16} /> Chơi thử bản nháp</button>
        <button type="button" className="btn btn-primary" disabled={!changes.length || 'error' in draft} onClick={commit}>
          <Save size={16} /> Lưu vào tiến trình
        </button>
      </div>
    </section>
    {practice && <section className="panel studio-pet-playtest" ref={preview} aria-label="Chơi thử mod">
      <header className="studio-toolbar"><h2>Chơi thử mod</h2>
        <button type="button" className="btn btn-secondary" onClick={() => setPractice(undefined)}>Đóng bản thử</button>
      </header>
      <GamePlayer key={practice.id} gameDb={gameDb} mods={mods} testing embeddedTest playerSave={practice.save}
        onUpdateSave={(save) => setPractice((current) => current?.id === practice.id ? { ...current, save } : current)} />
    </section>}
  </div>;
}
