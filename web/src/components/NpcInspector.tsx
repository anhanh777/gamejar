import { FormEvent, useState } from 'react';
import { CustomNpc, GameDatabase, StudioModState } from '../types/game';
import { ArtworkPicker } from './ArtworkPicker';
import type { ArtworkChoice } from './ArtworkPicker';
import { artworkKey, draftArtwork } from '../services/studioArtwork';
import type { StudioImages } from '../services/studioArtwork';

interface NpcInspectorProps {
  initial: CustomNpc;
  gameDb: GameDatabase;
  mods: StudioModState;
  onSave: (npc: CustomNpc, images: StudioImages) => Promise<boolean>;
  onTest: (npc: CustomNpc, images: StudioImages) => Promise<void>;
  exists: boolean;
  questMaps?: { id: number; name: string }[];
}

export function NpcInspector({ initial, gameDb, mods, onSave, onTest, exists, questMaps }: NpcInspectorProps) {
  const [npc, setNpc] = useState(initial);
  const [images, setImages] = useState<StudioImages>({});
  const [questTitle, setQuestTitle] = useState(initial.quest?.title ?? '');
  const [questTarget, setQuestTarget] = useState(initial.quest?.targetMapId ??
    (questMaps ?? gameDb.mapIndex).find((map) => map.id !== initial.mapId)?.id ?? initial.mapId);
  const [questGold, setQuestGold] = useState(initial.quest?.gold ?? 100);
  const [challengePet, setChallengePet] = useState(initial.challenge?.petId);
  const [challengeLevel, setChallengeLevel] = useState(initial.challenge?.level ?? 5);
  const [status, setStatus] = useState('');
  const [testing, setTesting] = useState(false);
  const [artworkBusy, setArtworkBusy] = useState(false);
  const linkedDialog = npc.dialogIndex === undefined ? undefined
    : mods.editedDialogs[npc.dialogIndex] ?? gameDb.npcDialog[npc.dialogIndex];
  const spriteNames = new Map(mods.npcs.map((entry) => [entry.spriteId, entry.name]));

  function chooseArtwork(choice: ArtworkChoice) {
    if (choice && 'fileName' in choice) {
      const assetId = artworkKey(choice.fileName, { ...mods.customAssets, ...images });
      setImages((current) => ({ ...current, [assetId]: choice.data }));
      setNpc((current) => ({ ...current, assetId }));
    } else if (choice && 'assetId' in choice) {
      const { assetId } = choice;
      setNpc((current) => ({ ...current, assetId }));
    } else {
      setNpc((current) => ({ ...current, assetId: undefined, spriteId: choice?.spriteId ?? current.spriteId }));
    }
  }

  async function apply(practice: boolean) {
    if (artworkBusy) return;
    if (questTitle.trim() && (questTarget === initial.mapId || questMaps && !questMaps.some(({ id }) => id === questTarget))) {
      setStatus('Chọn một bản đồ đích có trong danh sách và khác bản đồ của NPC.');
      return;
    }
    if (questTitle.trim() && (!Number.isInteger(questGold) || questGold < 0 || questGold > 32767)) {
      setStatus('Nhập vàng thưởng từ 0 đến 32.767.');
      return;
    }
    const next = {
      ...npc,
      name: npc.name.trim() || 'NPC mới',
      quest: questTitle.trim() ? { title: questTitle.trim(), targetMapId: questTarget, gold: questGold } : undefined,
      challenge: challengePet === undefined ? undefined : { petId: challengePet, level: challengeLevel },
    };
    try {
      const selectedImages = draftArtwork(images, [next.assetId]);
      if (practice) {
        setTesting(true);
        await onTest(next, selectedImages);
      }
      else {
        if (!await onSave(next, selectedImages)) return;
        setImages({});
        setStatus('Đã lưu NPC.');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Không thể áp dụng thay đổi cho NPC.');
    } finally {
      if (practice) setTesting(false);
    }
  }

  return <form className="inspector-form" onSubmit={(event: FormEvent) => { event.preventDefault(); void apply(false); }}>
    <label>Tên NPC<input required value={npc.name} onChange={(event) => setNpc({ ...npc, name: event.target.value })} /></label>
    <ArtworkPicker label="Hình NPC" spriteId={npc.spriteId} assetId={npc.assetId} images={{ ...mods.customAssets, ...images }}
      names={spriteNames} resetLabel="Dùng sprite JAR" onChange={chooseArtwork} onPendingChange={setArtworkBusy} />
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
          {questMaps
            ? questMaps.filter((map) => map.id !== npc.mapId).map(({ id, name }) => <option key={id} value={id}>{name} · Map #{id}</option>)
            : gameDb.mapIndex.filter((map) => map.id !== npc.mapId).map((map) => <option key={map.id} value={map.id}>Map #{map.id}</option>)}
        </select>
      </label>
      <label>Thưởng vàng<input type="number" min={0} max={32767} value={questGold} onChange={(event) => setQuestGold(Number(event.target.value))} /></label>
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
    <div className="sheet-actions">
      <button className="btn btn-primary" type="submit" disabled={!npc.name.trim() || artworkBusy}>{exists ? 'Lưu NPC' : 'Đặt NPC tại ô này'}</button>
      <button className="btn btn-secondary" type="button" disabled={testing || artworkBusy} onClick={() => void apply(true)}>Chơi thử NPC</button>
    </div>
    {status && <p className="muted" role="status">{status}</p>}
  </form>;
}
