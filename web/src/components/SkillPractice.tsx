import { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomPet, GameDatabase, PlayerSaveState, StudioModState } from '../types/game';
import { encounterMaxHp } from '../services/gameplay';
import { GamePlayer } from './GamePlayer';
import { SkillPracticePicker, type SkillPracticeSettings } from './SkillPracticePicker';
import { PracticeHitList, type PracticeEntry } from './SkillPracticeReport';

export const PRACTICE_LEVEL = 25;

type CompletedReport = { matchup: string; entries: PracticeEntry[] };

type Practice = {
  id: number;
  skillId: number;
  save: PlayerSaveState;
  mods: StudioModState;
  encounter: { petId: number; level: number };
  settings: SkillPracticeSettings;
  readMods: () => StudioModState;
  matchup: string;
  entries?: PracticeEntry[];
  previous?: CompletedReport;
};

export function useSkillPractice(playerSave: PlayerSaveState) {
  const [practice, setPractice] = useState<Practice>();
  const runNumber = useRef(0);

  function start(skillId: number, settings: SkillPracticeSettings, readMods: () => StudioModState, previous?: CompletedReport) {
    const mods = readMods();
    const { casterId, opponentId, casterLevel, opponentLevel } = settings;
    const caster = mods.pets.find((pet) => pet.id === casterId && !pet.archived);
    const opponent = mods.pets.find((pet) => pet.id === opponentId && !pet.archived);
    if (!caster || !opponent) return false;
    const skillEffects = { ...caster.skillEffects };
    delete skillEffects[skillId];
    const id = ++runNumber.current;
    const hp = encounterMaxHp(caster.hp, casterLevel);
    setPractice({
      id, skillId, settings, readMods, previous,
      matchup: `${caster.name} (cấp ${casterLevel}) gặp ${opponent.name} (cấp ${opponentLevel})`,
      mods: { ...mods, pets: mods.pets.map((pet) => pet.id === caster.id ? { ...pet, skillEffects } : pet) },
      encounter: { petId: opponent.id, level: opponentLevel },
      save: { ...structuredClone(playerSave), party: [{ instanceId: 'skill-test-' + id,
        petId: caster.id, level: casterLevel, hp, maxHp: hp, exp: 0, learnedSkillIds: [skillId] }] },
    });
    return true;
  }

  function restart(settings: SkillPracticeSettings) {
    if (!practice) return false;
    const previous = practice.entries?.length ? { matchup: practice.matchup, entries: practice.entries } : practice.previous;
    return start(practice.skillId, settings, practice.readMods, previous);
  }

  function updateSave(id: number, save: PlayerSaveState) {
    setPractice((current) => current?.id === id ? { ...current, save } : current);
  }

  const updateReport = useCallback((id: number, entries: PracticeEntry[]) => {
    setPractice((current) => current?.id === id && current.entries !== entries ? { ...current, entries } : current);
  }, []);

  return { practice, start, restart, updateSave, updateReport, close: () => setPractice(undefined) };
}

export function SkillPracticeArena({ gameDb, session, pets }: {
  gameDb: GameDatabase;
  session: ReturnType<typeof useSkillPractice>;
  pets: CustomPet[];
}) {
  const arena = useRef<HTMLElement>(null);
  const [settings, setSettings] = useState<SkillPracticeSettings>();
  const [message, setMessage] = useState('');
  const { practice, restart, updateSave, updateReport, close } = session;
  const practiceId = practice?.id;
  const report = useCallback((entries: PracticeEntry[]) => {
    if (practiceId !== undefined) updateReport(practiceId, entries);
  }, [practiceId, updateReport]);

  useEffect(() => {
    setSettings(undefined);
    setMessage('');
    if (practiceId === undefined) return;
    arena.current?.scrollIntoView({ block: 'start' });
    arena.current?.querySelector<HTMLElement>('.studio-inline-game')?.focus({ preventScroll: true });
  }, [practiceId]);
  if (!practice) return null;

  function playAgain(next: SkillPracticeSettings) {
    if (!restart(next)) {
      setMessage('Hãy chọn hai sủng vật có trong danh mục để đánh lại.');
    }
  }

  return <section className="panel studio-pet-playtest" ref={arena} aria-label="Trận thử kỹ năng">
    <header className="studio-toolbar">
      <div><h2>Trận thử kỹ năng</h2><p className="muted">{practice.matchup}</p></div>
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={() => playAgain(practice.settings)}>Đánh lại</button>
        <button type="button" className="btn btn-secondary" aria-expanded={Boolean(settings)}
          onClick={() => setSettings(settings ? undefined : practice.settings)}>Đổi cấu hình</button>
        <button type="button" className="btn btn-secondary" onClick={close}>Đóng trận thử</button>
      </div>
    </header>
    {settings && <div className="pet-frame-editor skill-practice-rematch" aria-label="Cấu hình trận đánh lại">
      <SkillPracticePicker pets={pets} settings={settings} onChange={setSettings} />
      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" onClick={() => playAgain(settings)}>Đánh lại với cấu hình mới</button>
        <button type="button" className="btn btn-secondary" onClick={() => setSettings(undefined)}>Hủy</button>
      </div>
    </div>}
    {message && <p role="status">{message}</p>}
    <GamePlayer key={practice.id} gameDb={gameDb} mods={practice.mods} testing embeddedTest
      studioEncounter={practice.encounter} studioSkillId={practice.skillId} playerSave={practice.save}
      onPracticeReport={report}
      onUpdateSave={(save) => { updateSave(practice.id, save); return false; }} />
    {practice.previous && <details className="panel skill-practice-report skill-practice-previous" key={`previous-${practice.id}`}>
      <summary>Kết quả trận trước</summary>
      <p className="muted">{practice.previous.matchup}</p>
      <PracticeHitList entries={practice.previous.entries} />
    </details>}
  </section>;
}
