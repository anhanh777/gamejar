import { useEffect, useRef, useState } from 'react';
import type { CustomPet, GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { encounterMaxHp } from '../services/gameplay';
import { GamePlayer } from './GamePlayer';

export const PRACTICE_LEVEL = 25;

export type SkillPracticeMatch = {
  caster: CustomPet;
  opponent: CustomPet;
  casterLevel?: number;
  opponentLevel?: number;
};

type Practice = {
  id: number;
  skillId: number;
  save: PlayerSaveState;
  mods: StudioModState;
  encounter: { petId: number; level: number };
};

export function useSkillPractice(playerSave: PlayerSaveState) {
  const [practice, setPractice] = useState<Practice>();
  const runNumber = useRef(0);

  function start(skillId: number, match: SkillPracticeMatch, mods: StudioModState) {
    const { caster, opponent, casterLevel = PRACTICE_LEVEL, opponentLevel = PRACTICE_LEVEL } = match;
    const skillEffects = { ...caster.skillEffects };
    delete skillEffects[skillId];
    const id = ++runNumber.current;
    const hp = encounterMaxHp(caster.hp, casterLevel);
    setPractice({
      id, skillId,
      mods: { ...mods, pets: mods.pets.map((pet) => pet.id === caster.id ? { ...pet, skillEffects } : pet) },
      encounter: { petId: opponent.id, level: opponentLevel },
      save: { ...structuredClone(playerSave), party: [{ instanceId: 'skill-test-' + id,
        petId: caster.id, level: casterLevel, hp, maxHp: hp, exp: 0, learnedSkillIds: [skillId] }] },
    });
  }

  function updateSave(id: number, save: PlayerSaveState) {
    setPractice((current) => current?.id === id ? { ...current, save } : current);
  }

  return { practice, start, updateSave, close: () => setPractice(undefined) };
}

export function SkillPracticeArena({ gameDb, session }: {
  gameDb: GameDatabase;
  session: ReturnType<typeof useSkillPractice>;
}) {
  const arena = useRef<HTMLElement>(null);
  const { practice, updateSave, close } = session;
  useEffect(() => {
    if (!practice) return;
    arena.current?.scrollIntoView({ block: 'start' });
    arena.current?.querySelector<HTMLElement>('.studio-inline-game')?.focus({ preventScroll: true });
  }, [practice?.id]);
  if (!practice) return null;

  return <section className="panel studio-pet-playtest" ref={arena} aria-label="Trận thử kỹ năng">
    <header className="studio-toolbar"><h2>Trận thử kỹ năng</h2>
      <button type="button" className="btn btn-secondary" onClick={close}>Đóng trận thử</button>
    </header>
    <GamePlayer key={practice.id} gameDb={gameDb} mods={practice.mods} testing embeddedTest
      studioEncounter={practice.encounter} studioSkillId={practice.skillId} playerSave={practice.save}
      onUpdateSave={(save) => { updateSave(practice.id, save); return false; }} />
  </section>;
}
