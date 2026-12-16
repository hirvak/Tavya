import { useCallback, useEffect, useState } from 'react';
import {
  isSoundFeedbackEnabled,
  playSoundFeedback,
  setSoundFeedbackEnabled,
  SOUND_CHANGE_EVENT,
} from '../lib/soundFeedback';

/**
 * Shared opt-in sound feedback preference hook (disabled by default).
 */
export function useSoundFeedback() {
  const [soundEnabled, setSoundEnabledState] = useState(isSoundFeedbackEnabled);

  useEffect(() => {
    const sync = () => setSoundEnabledState(isSoundFeedbackEnabled());

    const handleStorage = (event) => {
      if (event.key === 'voicenote_sound_feedback') {
        sync();
      }
    };

    window.addEventListener(SOUND_CHANGE_EVENT, sync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SOUND_CHANGE_EVENT, sync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const setSoundEnabled = useCallback((next) => {
    const applied = setSoundFeedbackEnabled(next);
    setSoundEnabledState(applied);
    if (applied) {
      playSoundFeedback('tap');
    }
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled(!isSoundFeedbackEnabled());
  }, [setSoundEnabled]);

  return {
    soundEnabled,
    setSoundEnabled,
    toggleSound,
    playSound: playSoundFeedback,
  };
}
