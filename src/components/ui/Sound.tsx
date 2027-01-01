import { Volume2, VolumeX } from 'lucide-react';
import { useSoundToggle } from '@/hooks/useSound';
export function Sound() {
  const { soundOn, toggleSound } = useSoundToggle();
  return (
    <button
      className="icon"
      title={soundOn ? 'Mute sound' : 'Enable sound'}
      aria-label={soundOn ? 'Mute sound' : 'Enable sound'}
      aria-pressed={soundOn}
      onClick={toggleSound}
    >
      {soundOn ? <Volume2 /> : <VolumeX />}
    </button>
  );
}
