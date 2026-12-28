import { readVaultPreferences, writeVaultPreferences, type MotionChoice } from '@/lib/preferences';
import { useState, useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function getReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

function subscribe(listener: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

export function useAmbientMotion(alwaysPlay = false) {
  const reduced = useSyncExternalStore(subscribe, getReducedMotion, () => false);
  const [savedMotion, setMotion] = useState<MotionChoice>(() => readVaultPreferences().motion);
  const motion: MotionChoice = alwaysPlay ? 'play' : savedMotion;
  const systemStill = motion === 'system' && reduced;
  const still = motion === 'paused' || systemStill;
  const label = systemStill ? 'Play ambient motion' : still ? 'Resume ambient motion' : 'Pause ambient motion';
  const title = systemStill
    ? 'Motion is off by your system preference. Play in VaultFlow only.'
    : still ? 'Ambient motion is paused. Resume it.' : 'Ambient motion is playing. Pause it.';
  const choose = (choice: MotionChoice) => {
    setMotion(choice);
    writeVaultPreferences({ motion: choice });
  };
  return {
    motion, still, label, title, systemStill,
    toggle: () => choose(still ? 'play' : 'paused'),
    followDevice: () => choose('system'),
  };
}
