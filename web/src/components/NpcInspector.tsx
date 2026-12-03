import { FormEvent, useState } from 'react';
import { CustomNpc, GameDatabase, StudioModState } from '../types/game';

interface NpcInspectorProps {
  initial: CustomNpc;
  gameDb: GameDatabase;
  mods: StudioModState;
  onSave: (npc: CustomNpc) => void;
  exists: boolean;
}

export function NpcInspector({ initial, gameDb, mods, onSave, exists }: NpcInspectorProps) {
  const [npc, setNpc] = useState(initial);
  const [questTitle, setQuestTitle] = useState(initial.quest?.title ?? '');
  const [questTarget, setQuestTarget] = useState(initial.quest?.targetMapId ??
    gameDb.mapIndex.find((map) => map.id !== initial.mapId)?.id ?? initial.mapId);
  const [questGold, setQuestGold] = useState(initial.quest?.gold ?? 100);
  const [challengePet, setChallengePet] = useState(initial.challenge?.petId);
  const [challengeLevel, setChallengeLevel] = useState(initial.challenge?.level ?? 5);
  const [status, setStatus] = useState('');
  const linkedDialog = npc.dialogIndex === undefined ? undefined
    : mods.editedDialogs[npc.dialogIndex] ?? gameDb.npcDialog[npc.dialogIndex];

  function save(event: FormEvent) {
    event.preventDefault();
    if (questTitle.trim() && questTarget === initial.mapId) {
      setStatus('Chọn bản đồ đích khác với bản đồ của NPC.');
      return;
    }
    onSave({
      ...npc,
      name: npc.name.trim(),
      quest: questTitle.trim() ? { title: questTitle.trim(), targetMapId: questTarget, gold: questGold } : undefined,
      challenge: challengePet === undefined ? undefined : { petId: challengePet, level: challengeLevel },
    });
    setStatus('Đã lưu NPC.');
  }

  return <form className="inspector-form" onSubmit={save}>
    <label>Tên NPC<input required value={npc.name} onChange={(event) => setNpc({ ...npc, name: event.target.value })} /></label>
    <label>Mẫu hội thoại
      <select value={npc.dialogIndex ?? ''} onChange={(event) => setNpc({
        ...npc, dialogIndex: event.target.value === '' ? undefined : Number(event.target.value),
      })}>
        <option value="">Lời thoại riêng</option>
        {gameDb.npcDialog.map((lines, index) => <option key={index} value={index}>#{index} {lines.join(' ').slice(0, 46)}</option>)}
      </select>
    </label>
    {linkedDialog
      ? <div className="dialog-preview"><strong>{npc.name}</strong><p>{linkedDialog.join('\n') || npc.dialog}</p></div>
      : <label>Lời thoại<textarea rows={2} value={npc.dialog} onChange={(event) => setNpc({ ...npc, dialog: event.target.value })} /></label>}
    <label>Tên nhiệm vụ<input value={questTitle} placeholder="Bỏ trống nếu NPC không giao nhiệm vụ"
      onChange={(event) => setQuestTitle(event.target.value)} /></label>
    {questTitle.trim() && <>
      <label>Bản đồ cần đến
        <select value={questTarget} onChange={(event) => setQuestTarget(Number(event.target.value))}>
          {gameDb.mapIndex.filter((map) => map.id !== npc.mapId).map((map) => <option key={map.id} value={map.id}>Map #{map.id}</option>)}
        </select>
      </label>
      <label>Thưởng vàng<input type="number" min={0} value={questGold} onChange={(event) => setQuestGold(Number(event.target.value))} /></label>
    </>}
    <label>Sủng vật đấu tập
      <select value={challengePet ?? ''} onChange={(event) => setChallengePet(event.target.value === '' ? undefined : Number(event.target.value))}>
        <option value="">Không thách đấu</option>
        {mods.pets.filter((pet) => !pet.archived || pet.id === initial.challenge?.petId)
          .map((pet) => <option key={pet.id} value={pet.id}>{pet.name}{pet.archived ? ' (đã ẩn)' : ''}</option>)}
      </select>
    </label>
    {challengePet !== undefined && <label>Cấp sủng vật đấu tập
      <input type="number" min={1} max={50} value={challengeLevel} onChange={(event) => setChallengeLevel(Number(event.target.value))} />
    </label>}
    <button className="btn btn-primary" type="submit" disabled={!npc.name.trim()}>{exists ? 'Lưu NPC' : 'Đặt NPC tại ô này'}</button>
    {status && <p className="muted" role="status">{status}</p>}
  </form>;
}
