import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { StudioModState } from '../types/game';
import { eventNpc, storyEventPets, storyText, type StoryEvent, type StoryPath } from '../services/storyPath';
import { storyPetKey } from '../services/nativeStoryPets';

export function storyEventName(reference: StoryEvent) {
  const { location, event } = reference;
  const speaker = event.commands.find(({ opcode }) => opcode === 4)?.textIds[0];
  const name = speaker === undefined ? '' : storyText(location.room.strings[speaker] ?? '');
  return eventNpc(reference) || (name.length <= 44 ? name : '') || location.room.name;
}

export function StoryNpcPetIndex({ story, mods, onSelect }: {
  story: StoryPath; mods: StudioModState; onSelect: (key: string) => void;
}) {
  const [query, setQuery] = useState('');
  const entries = useMemo(() => [...story.rooms.values()].flatMap((location) => location.room.events.flatMap((event) => {
    const reference = { location, event };
    const pets = storyEventPets(reference);
    if (!pets.length) return [];
    const name = storyEventName(reference);
    const labels = pets.map(({ petId, command, slot }) => {
      const key = storyPetKey(location.room.id, event.id, command, slot, 'id');
      const id = Number(mods.nativeEdits?.[location.path]?.[key] ?? petId);
      return mods.pets.find((pet) => pet.id === id)?.name ?? 'Pet #' + id;
    });
    return [{ name, key: 'event:' + location.key + ':' + event.id,
      subtitle: location.room.name + ' · ' + [...new Set(labels)].join(', ') }];
  })), [story, mods.nativeEdits, mods.pets]);
  const term = query.trim().toLocaleLowerCase('vi');
  const matches = (name: string) => name.toLocaleLowerCase('vi').includes(term);
  const npcEntries = mods.npcs.filter((npc) => matches(npc.name + ' ' + (npc.quest?.title ?? '')));
  const originalEntries = entries.filter(({ name, subtitle }) => matches(name + ' ' + subtitle));

  return <div className="story-inspector-content">
    <label className="search-field"><Search size={16} aria-hidden="true" />
      <input type="search" aria-label="Tìm NPC hoặc pet" placeholder="Tìm theo tên NPC, pet hoặc bản đồ"
        value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>
    {!!npcEntries.length && <><h3>NPC tự tạo</h3>
      {npcEntries.map((npc) => <button className="editor-row" type="button" key={npc.id} onClick={() => onSelect('custom-' + npc.id)}>
        <strong>{npc.name}</strong><small>{npc.quest?.title ?? 'Map #' + npc.mapId}</small>
      </button>)}</>}
    {!!originalEntries.length && <><h3>Sự kiện gốc có sủng vật</h3>
      {originalEntries.map(({ key, name, subtitle }) => <button className="editor-row" type="button" key={key}
        data-story-event={key} onClick={() => onSelect(key)}>
        <strong>{name}</strong><small>{subtitle}</small>
      </button>)}</>}
    {!npcEntries.length && !originalEntries.length && <p className="muted">Không tìm thấy NPC hoặc pet.</p>}
  </div>;
}
