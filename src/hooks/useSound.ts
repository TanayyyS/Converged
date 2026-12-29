import { useCallback } from 'react';
import { sound } from '@/audio/soundEngine';
import { useSession } from '@/store/session';

/**
 * Ambient sound is off by default and only starts from a user gesture
 * (browser autoplay policy). The toggle is purely additive — every flow works
 * silently.
 */
export function useSoundToggle(): { soundOn: boolean; toggleSound: () => void } {
  const soundOn = useSession((s) => s.soundOn);
  const toggleSound = useCallback(() => {
    const next = !useSession.getState().soundOn;
    useSession.getState().toggleSound();
    void sound.setEnabled(next);
    if (next) sound.land(0);
  }, []);
  return { soundOn, toggleSound };
}
