import type { CustomPet, SkillArtwork, SkillEffectPlacement, SkillVideoEffect, StudioModState } from '../types/game.ts';
import { MAX_FRAME_MS, MIN_FRAME_MS } from './battleAnimation.ts';

export const SKILL_EFFECT_PLACEMENTS: ReadonlyArray<[SkillEffectPlacement, string]> = [
  ['caster', 'Trên người ra đòn'], ['projectile', 'Bay tới đối thủ'], ['target', 'Tại mục tiêu'],
];

const assetId = (id: unknown) => typeof id === 'string' && id.length > 0;

export function isSkillArtworkCatalog(value: unknown): value is Record<number, SkillArtwork> {
  const isRecord = (entry: unknown): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object' && !Array.isArray(entry));
  return isRecord(value) && Object.entries(value).every(([id, entry]) => {
    if (!/^(0|[1-9]\d*)$/.test(id) || !Number.isSafeInteger(Number(id)) || !isRecord(entry)) return false;
    if (entry.iconAssetId !== undefined && !assetId(entry.iconAssetId)) return false;
    const effect = entry.effect;
    return effect === undefined || (isRecord(effect) && Array.isArray(effect.frames) && effect.frames.length > 0 &&
      effect.frames.every(assetId) && typeof effect.frameMs === 'number' && Number.isInteger(effect.frameMs) &&
      effect.frameMs >= MIN_FRAME_MS && effect.frameMs <= MAX_FRAME_MS &&
      SKILL_EFFECT_PLACEMENTS.some(([placement]) => placement === effect.placement));
  });
}

export function skillArtworkIds(art: SkillArtwork) {
  return [art.iconAssetId, ...(art.effect?.frames ?? [])];
}

export function skillEffectVisualId(skillId: number, caster?: CustomPet, mods?: StudioModState) {
  const id = caster?.skillEffects?.[skillId] ?? skillId;
  return mods?.skillArtwork?.[id]?.effect ? id : mods?.skills?.[id]?.templateId ?? id;
}

export function skillVideoLength(effect: SkillVideoEffect | undefined) {
  return effect ? effect.frames.length * effect.frameMs : 0;
}
