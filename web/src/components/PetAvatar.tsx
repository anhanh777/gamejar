import { useEffect, useRef, useState } from 'react';
import { PawPrint } from 'lucide-react';
import type { CustomPet, StudioModState } from '../types/game';
import { petPortraitSource } from '../services/studioArtwork';
import { SpritePreview } from './SpritePreview';

export function PetAvatar({ pet, assets, selected, onSelect, className = 'map-pet-avatar', size = 46 }: {
  pet: CustomPet;
  assets: StudioModState['customAssets'];
  selected: boolean;
  onSelect: () => void;
  className?: string;
  size?: number;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  const name = pet.name + ' · #' + pet.id;

  useEffect(() => {
    if (!button.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(button.current);
    return () => observer.disconnect();
  }, []);

  return <button ref={button} type="button" className={className} title={name} aria-label={name}
    aria-pressed={selected} onClick={onSelect}>
    {visible ? <SpritePreview spriteId={pet.portraitSpriteId ?? pet.spriteId} imageUrl={petPortraitSource(assets, pet)}
      size={size} fitArtwork /> : <PawPrint size={18} aria-hidden="true" />}
  </button>;
}
