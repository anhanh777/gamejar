import { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Backpack, Box, Flame, FlaskConical, Heart, Shield, Star, Swords, Zap } from 'lucide-react';
import type { GameDatabase, PartyPetSlot, PlayerSaveState, StudioModState } from '../types/game';
import { getPetCombatant } from '../services/battleRules';
import { applyPetConsumable, availableEquipment, experienceToNextLevel, LEVEL_LIMIT, PARTY_LIMIT,
  reorderParty, setPetEquipment, STORAGE_LIMIT, storePartyPet, withdrawStoredPet } from '../services/gameplay';
import { ItemIcon } from './ItemIcon';
import { resolveItemIconProps } from './ItemEditor';
import { PetUpgradeOverlay } from './PetUpgradeOverlay';
import { PetSkillbook } from './PetSkillbook';
import { SpritePreview } from './SpritePreview';
import { petPortraitSource } from '../services/studioArtwork';

const ELEMENTS = ['Hỏa', 'Mộc', 'Thổ', 'Thủy', 'Điện', 'Quỷ', 'Phong'];

export function PetRoster({ gameDb, mods, playerSave, onUpdateSave, onToast }: {
  gameDb: GameDatabase;
  mods: StudioModState;
  playerSave: PlayerSaveState;
  onUpdateSave: (next: PlayerSaveState) => void;
  onToast: (message: string) => void;
}) {
  const [tab, setTab] = useState<'party' | 'bank'>('party');
  const [selectedId, setSelectedId] = useState<string | undefined>(playerSave.party[0]?.instanceId);
  const [mobileProfile, setMobileProfile] = useState(false);
  const [showCare, setShowCare] = useState(false);
  const [search, setSearch] = useState('');
  const [element, setElement] = useState('all');
  const bank = playerSave.storedPets ?? [];
  const inParty = tab === 'party';
  const species = (pet: PartyPetSlot) => mods.pets.find((entry) => entry.id === pet.petId);
  const name = (pet: PartyPetSlot) => species(pet)?.name ?? `Sủng vật #${pet.petId}`;
  const list = inParty ? playerSave.party : bank.filter((pet) => {
    const info = species(pet);
    return (element === 'all' || Number(element) === info?.element) &&
      name(pet).toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'));
  });
  const selected = list.find((pet) => pet.instanceId === selectedId) ?? list[0];
  const pet = selected && species(selected);
  const portrait = pet && petPortraitSource(mods.customAssets, pet);
  const position = selected ? playerSave.party.findIndex((entry) => entry.instanceId === selected.instanceId) : -1;
  const equipped = selected && mods.items.find((item) => item.id === selected.equippedItemId);
  const stats = selected && getPetCombatant(gameDb, mods, selected);
  const canStore = selected && inParty && bank.length < STORAGE_LIMIT &&
    playerSave.party.some((entry) => entry.instanceId !== selected.instanceId && entry.hp > 0);

  const showTab = (next: typeof tab) => {
    setTab(next);
    setSelectedId(undefined);
    setMobileProfile(false);
    setShowCare(false);
    if (next === 'bank') {
      setSearch('');
      setElement('all');
    }
  };

  return <div className="pet-roster" data-detail={mobileProfile}>
    <div className="pet-roster-tabs" role="group" aria-label="Nơi quản lý sủng vật">
      <button className="btn btn-secondary" type="button" aria-pressed={inParty} onClick={() => showTab('party')}>
        <Backpack size={16} aria-hidden="true" /> Đội hình <small>{playerSave.party.length}/{PARTY_LIMIT}</small>
      </button>
      <button className="btn btn-secondary" type="button" aria-pressed={!inParty} onClick={() => showTab('bank')}>
        <Box size={16} aria-hidden="true" /> Ngân hàng <small>{bank.length}/{STORAGE_LIMIT}</small>
      </button>
    </div>
    <div className="pet-roster-layout">
      <div className="pet-roster-list">
        {!inParty && <div className="pet-roster-filters">
          <input type="search" placeholder="Tìm tên sủng vật" aria-label="Tìm tên sủng vật" value={search}
            onChange={(event) => setSearch(event.target.value)} />
          <select aria-label="Lọc theo hệ" value={element} onChange={(event) => setElement(event.target.value)}>
            <option value="all">Tất cả hệ</option>
            {ELEMENTS.map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select>
        </div>}
        <div className="pet-slot-list" role="group" aria-label={inParty ? 'Sủng vật trong đội' : 'Sủng vật trong ngân hàng'}>
          {list.map((entry, index) => {
            const info = species(entry);
            const imageUrl = info && petPortraitSource(mods.customAssets, info);
            const entryName = name(entry);
            const place = inParty ? `Vị trí ${index + 1}` : `Mã ${entry.instanceId}`;
            return <button key={entry.instanceId} type="button" className="pet-slot"
              data-custom-art={Boolean(imageUrl)}
              aria-label={`${entryName}, cấp ${entry.level}, ${place}`} aria-pressed={selected?.instanceId === entry.instanceId}
              onClick={() => {
                setSelectedId(entry.instanceId);
                setShowCare(false);
                setMobileProfile(true);
              }}>
              {info ? <SpritePreview spriteId={info.portraitSpriteId ?? info.spriteId} imageUrl={imageUrl}
                size={imageUrl ? 48 : 41} fitArtwork /> : <Flame size={22} aria-hidden="true" />}
              <span className="pet-slot-copy"><strong>{entryName}</strong>
                <small>Cấp {entry.level}{info && ` · ${ELEMENTS[info.element] ?? 'Hệ tùy chỉnh'}`}</small>
                <progress aria-label={`HP ${entryName}`} max={entry.maxHp} value={entry.hp} />
              </span>
              {inParty && index === 0 ? <Star className="pet-slot-lead" size={16} aria-label="Dẫn đầu" /> :
                entry.equippedItemId !== undefined && <Shield size={15} aria-label="Đang trang bị" />}
            </button>;
          })}
          {!list.length && <p className="muted">{bank.length ? 'Không tìm thấy sủng vật phù hợp.' : 'Ngân hàng đang trống.'}</p>}
        </div>
      </div>

      {selected && stats && <section className="pet-profile" aria-label="Hồ sơ sủng vật">
        <button className="btn btn-quiet pet-profile-back" type="button" onClick={() => setMobileProfile(false)}>
          <ArrowLeft size={16} aria-hidden="true" /> Danh sách
        </button>
        <div className="pet-profile-heading">
          {pet && <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId} imageUrl={portrait}
            size={portrait ? 72 : 62} fitArtwork />}
          <div><h3>{name(selected)}</h3><p>Cấp {selected.level}{pet && ` · Hệ ${ELEMENTS[pet.element] ?? 'tùy chỉnh'}`}</p>
            <small>{position === 0 ? 'Dẫn đầu · ' : position > 0 ? `Vị trí ${position + 1} · ` : ''}{selected.instanceId}</small>
          </div>
        </div>
        <div className="pet-profile-meters">
          <label><span><Heart size={15} aria-hidden="true" /> HP <b>{selected.hp}/{selected.maxHp}</b></span>
            <progress max={selected.maxHp} value={selected.hp} /></label>
          <label><span><Star size={15} aria-hidden="true" /> EXP <b>{selected.level >= LEVEL_LIMIT ? 'Cấp tối đa' : `${selected.exp}/${experienceToNextLevel(selected.level)}`}</b></span>
            {selected.level < LEVEL_LIMIT && <progress max={experienceToNextLevel(selected.level)} value={selected.exp} />}</label>
        </div>
        <dl className="pet-profile-stats">
          <div><dt><Swords size={15} aria-hidden="true" /> Công</dt><dd>{stats.attack}</dd></div>
          <div><dt><Shield size={15} aria-hidden="true" /> Thủ</dt><dd>{stats.defense}</dd></div>
          <div><dt><Zap size={15} aria-hidden="true" /> Nhanh nhẹn</dt><dd>{stats.agility}</dd></div>
        </dl>
        <div className="pet-profile-actions">
          {inParty ? <>
            <button className="btn btn-primary" type="button" disabled={!position || !selected.hp} onClick={() => {
              const next = reorderParty(playerSave, selected.instanceId, 0);
              if (next) onUpdateSave(next);
            }}><Star size={16} aria-hidden="true" /> Đặt dẫn đầu</button>
            <button className="btn btn-secondary" type="button" aria-label="Đưa lên một vị trí"
              disabled={!reorderParty(playerSave, selected.instanceId, position - 1)} onClick={() => {
                const next = reorderParty(playerSave, selected.instanceId, position - 1);
                if (next) onUpdateSave(next);
              }}><ArrowUp size={17} aria-hidden="true" /></button>
            <button className="btn btn-secondary" type="button" aria-label="Đưa xuống một vị trí"
              disabled={!reorderParty(playerSave, selected.instanceId, position + 1)} onClick={() => {
                const next = reorderParty(playerSave, selected.instanceId, position + 1);
                if (next) onUpdateSave(next);
              }}><ArrowDown size={17} aria-hidden="true" /></button>
            <button className="btn btn-secondary" type="button" disabled={!canStore}
              onClick={() => {
                const next = storePartyPet(playerSave, selected.instanceId);
                if (!next) return;
                onUpdateSave(next);
                setSelectedId(undefined);
                setShowCare(false);
                setMobileProfile(false);
                onToast(equipped ? `Đã gửi ${name(selected)}. ${equipped.name} đã về túi.` : `Đã gửi ${name(selected)} vào ngân hàng.`);
              }}><Box size={16} aria-hidden="true" /> Gửi kho</button>
          </> : <button className="btn btn-primary" type="button" disabled={playerSave.party.length >= PARTY_LIMIT} onClick={() => {
            const next = withdrawStoredPet(playerSave, selected.instanceId);
            if (!next) return;
            onUpdateSave(next);
            setTab('party');
            setSelectedId(selected.instanceId);
            onToast(`Đã rút ${name(selected)} vào đội hình.`);
          }}><Backpack size={16} aria-hidden="true" /> Rút vào đội</button>}
        </div>
        {inParty && !canStore && <small>{bank.length >= STORAGE_LIMIT ? 'Ngân hàng đã đầy.' : 'Cần giữ một sủng vật còn HP trong đội.'}</small>}
        {!inParty && playerSave.party.length >= PARTY_LIMIT && <small>Đội hình đã đủ chỗ.</small>}

        <details className="pet-profile-section" key={`${selected.instanceId}-equipment`}>
          <summary><Shield size={16} aria-hidden="true" /> {equipped?.name ?? 'Trang bị'}</summary>
          {equipped && <p className="muted">{equipped.description}</p>}
          {inParty && <div className="pet-item-grid">
            {mods.items.filter((item) => item.category === 'equipment' &&
              (item.id === selected.equippedItemId || playerSave.inventory.some((entry) => entry.itemId === item.id)))
              .map((item) => {
                const worn = item.id === selected.equippedItemId;
                const available = availableEquipment(playerSave, item.id);
                return <button key={item.id} type="button" className="btn btn-secondary" disabled={!worn && !available}
                  onClick={() => {
                    const next = setPetEquipment(playerSave, selected.instanceId, worn ? undefined : item);
                    if (next) onUpdateSave(next);
                  }}>
                  <ItemIcon {...resolveItemIconProps(item, mods)} size={26} />
                  <span>{worn ? 'Tháo' : 'Gắn'} {item.name}<small>{worn ? 'Đang mang' : `Còn trống: ${available}`}</small></span>
                </button>;
              })}
          </div>}
        </details>
        <details className="pet-profile-section" key={`${selected.instanceId}-skills`}>
          <summary><Zap size={16} aria-hidden="true" /> Kỹ năng</summary>
          <PetSkillbook gameDb={gameDb} mods={mods} pet={pet} slot={selected} editable={inParty} onChange={(next) => {
            onUpdateSave({ ...playerSave, party: playerSave.party.map((entry) => entry.instanceId === next.instanceId ? next : entry) });
          }} />
        </details>
        {inParty && <details className="pet-profile-section" key={`${selected.instanceId}-items`}>
          <summary><FlaskConical size={16} aria-hidden="true" /> Dùng thuốc</summary>
          <div className="pet-item-grid">{playerSave.inventory.flatMap((entry) => {
            const item = mods.items.find((candidate) => candidate.id === entry.itemId);
            if (!item || item.category !== 'consumable' || ['repel', 'hatch', 'support'].includes(item.effect ?? 'heal')) return [];
            const next = applyPetConsumable(playerSave, selected.instanceId, item, gameDb.db[1]);
            return [<button type="button" key={item.id} className="btn btn-secondary" disabled={!next}
              onClick={() => {
                if (!next) return;
                onUpdateSave(next);
                onToast(`Đã dùng ${item.name} cho ${name(selected)}.`);
              }}><ItemIcon {...resolveItemIconProps(item, mods)} size={26} /> {item.name} ×{entry.qty}</button>];
          })}</div>
        </details>}
        {inParty && pet && <>
          <button className="btn btn-quiet pet-care-toggle" type="button" aria-expanded={showCare}
            onClick={() => setShowCare(!showCare)}><Flame size={16} aria-hidden="true" /> Cường hóa, tiến hóa và ấp trứng</button>
          {showCare && <PetUpgradeOverlay gameDb={gameDb} mods={mods} playerSave={playerSave} petInstanceId={selected.instanceId}
            onUpdateSave={onUpdateSave} onToast={onToast} />}
        </>}
      </section>}
    </div>
  </div>;
}
