import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import type { CustomPet, GameDatabase, PetEvolution, StudioModState } from '../types/game';
import { speciesEvolutions } from '../services/petProfile';
import { elementName } from '../services/studioSkills';
import { SpritePreview } from './SpritePreview';
import { petPortraitSource } from '../services/studioArtwork';

interface PetEvolutionProfileProps {
  gameDb: GameDatabase;
  mods: StudioModState;
  pet: CustomPet;
  editing: boolean;
  onChange: (branches: PetEvolution[]) => void;
  onSelect: (id: number) => void;
  onTest: (id: number) => void;
}

export function PetEvolutionProfile({ gameDb, mods, pet, editing, onChange, onSelect, onTest }: PetEvolutionProfileProps) {
  const branches = speciesEvolutions(gameDb, pet);
  const sources = mods.pets.filter((entry) => entry.id !== pet.id && speciesEvolutions(gameDb, entry)
    .some((branch) => branch.targetId === pet.id));
  const choices = mods.pets.filter((entry) => entry.id !== pet.id && !entry.archived);
  const newTarget = choices.find((entry) => !branches.some((branch) => branch.targetId === entry.id));
  const canEdit = editing && pet.isCustom;
  const editBranch = (index: number, change: Partial<PetEvolution>) =>
    onChange(branches.map((branch, row) => row === index ? { ...branch, ...change } : branch));

  return <div className="pet-profile-stack">
    <div className="pet-evolution-flow">
      {sources.map((source) => <button className="btn btn-secondary" type="button" disabled={editing} key={source.id}
        onClick={() => onSelect(source.id)}>{source.name}</button>)}
      {sources.length > 0 && <ArrowRight size={17} aria-hidden="true" />}
      <strong>{pet.name}</strong>
    </div>
    {!branches.length && <p className="muted">Chưa có dạng tiến hóa hoặc dị hóa.</p>}
    {!pet.isCustom && <p className="muted">Sơ đồ và điều kiện của loài gốc lấy từ JAR.</p>}
    {branches.map((branch, index) => {
      const target = mods.pets.find((entry) => entry.id === branch.targetId);
      const item = mods.items.find((entry) => entry.id === branch.itemId);
      return <article className="pet-evolution-option" key={index}>
        <div className="pet-evolution-flow">
          {target && <SpritePreview spriteId={target.portraitSpriteId ?? target.spriteId} imageUrl={petPortraitSource(mods.customAssets, target)} size={42} />}
          <button type="button" className="btn btn-secondary" disabled={editing || !target}
            onClick={() => onSelect(branch.targetId)}>{target?.name ?? '#' + branch.targetId}</button>
          <span>{branch.kind === 'mutation' ? 'Dị hóa' : 'Tiến hóa'} · Cấp {branch.level}
            {branch.quantity > 0 && ' · ' + (item?.name ?? '#' + branch.itemId) + ' ×' + branch.quantity}</span>
          {target && <button type="button" className="btn btn-secondary" onClick={() => onTest(branch.targetId)}>Thử dạng đích</button>}
        </div>
        {target && <p className="muted">{elementName(mods, pet.element)} → {elementName(mods, target.element)} · HP cơ bản {pet.hp} → {target.hp}
          {' · '} {pet.element === target.element ? 'Giữ bộ chiêu đang dùng' : 'Đổi bộ chiêu theo hệ đích, giữ lịch sử và số lượt đã dùng'}</p>}
        {canEdit && <div className="editor-fields">
          <label>Dạng đích<select value={branch.targetId} onChange={(event) => editBranch(index, { targetId: Number(event.target.value) })}>
            {mods.pets.filter((entry) => (entry.id === branch.targetId || choices.includes(entry)) &&
              !branches.some((other, row) => row !== index && other.targetId === entry.id)).map((entry) =>
                <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>
          <label>Loại<select value={branch.kind} onChange={(event) => editBranch(index, { kind: event.target.value as PetEvolution['kind'] })}>
            <option value="evolution">Tiến hóa</option><option value="mutation">Dị hóa</option>
          </select></label>
          <label>Cấp yêu cầu<input type="number" min={1} max={50} value={branch.level}
            onChange={(event) => editBranch(index, { level: Number(event.target.value) })} /></label>
          <label>Nguyên liệu<select value={branch.itemId ?? ''} onChange={(event) => editBranch(index, event.target.value === ''
            ? { itemId: undefined, quantity: 0 } : { itemId: Number(event.target.value), quantity: Math.max(1, branch.quantity) })}>
            <option value="">Không cần vật phẩm</option>
            {mods.items.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>
          {branch.itemId !== undefined && <label>Số lượng<input type="number" min={1} value={branch.quantity}
            onChange={(event) => editBranch(index, { quantity: Number(event.target.value) })} /></label>}
          <button type="button" className="btn btn-danger" onClick={() => onChange(branches.filter((_, row) => row !== index))}>
            <Trash2 size={15} /> Bỏ nhánh
          </button>
        </div>}
      </article>;
    })}
    {canEdit && newTarget && <button className="btn btn-secondary" type="button" onClick={() =>
      onChange([...branches, { targetId: newTarget.id, kind: 'evolution', level: 12, quantity: 0 }])}>
      <Plus size={16} /> Thêm nhánh
    </button>}
  </div>;
}
