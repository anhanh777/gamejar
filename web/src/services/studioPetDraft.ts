import type { BattlePose, CustomPet } from '../types/game.ts';
import type { StudioImages } from './studioArtwork.ts';

export type NumericPetField = 'hp' | 'atk' | 'def' | 'spd' | 'spriteId';

export type PetDraft = {
  base: CustomPet;
  name: string;
  element: number;
  wild: boolean;
  numbers: Record<NumericPetField, string>;
  creating: boolean;
  images: StudioImages;
  deletedImages: string[];
  lastPose?: BattlePose;
};
