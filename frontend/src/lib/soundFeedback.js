const SOUND_STORAGE_KEY = 'voicenote_sound_feedback';
export const SOUND_CHANGE_EVENT = 'voicenote-sound-change';

const TONE_PRESETS = {
  start: [
    { freq: 523.25, duration: 0.045, delay: 0, gain: 0.035, type: 'sine' },
    { freq: 659.25, duration: 0.055, delay: 0.04, gain: 0.035, type: 'sine' },
  ],
  stop: [
    { freq: 587.33, duration: 0.045, delay: 0, gain: 0.03, type: 'sine' },
    { freq: 440, duration: 0.06, delay: 0.04, gain: 0.03, type: 'sine' },
  ],
  success: [
    { freq: 587.33, duration: 0.04, delay: 0, gain: 0.03, type: 'triangle' },
    { freq: 783.99, duration: 0.055, delay: 0.035, gain: 0.03, type: 'triangle' },
  ],
  tap: [
    { freq: 480, duration: 0.03, delay: 0, gain: 0.025, type: 'sine' },
  ],
};

let sharedAudioCtx = null;

export function isSoundFeedbackEnabled() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSoundFeedbackEnabled(enabled) {
  const next = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // Ignore storage write failures in restricted contexts
    }
    window.dispatchEvent(
      new CustomEvent(SOUND_CHANGE_EVENT, { detail: { enabled: next } })
    );
  }
  return next;
}

/**
 * Plays subtle synthesized Web Audio feedback only when explicitly enabled by the user.
 * Fails gracefully if AudioContext is unavailable or blocked by autoplay policy.
 */
export function playSoundFeedback(preset = 'tap') {
  if (typeof window === 'undefined' || !isSoundFeedbackEnabled()) return;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  const notes = TONE_PRESETS[preset] || TONE_PRESETS.tap;

  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }

    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const baseTime = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, baseTime + note.delay);

      gainNode.gain.setValueAtTime(0.0001, baseTime + note.delay);
      gainNode.gain.exponentialRampToValueAtTime(
        note.gain,
        baseTime + note.delay + 0.008
      );
      gainNode.gain.exponentialRampToValueAtTime(
        0.0001,
        baseTime + note.delay + note.duration
      );

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(baseTime + note.delay);
      osc.stop(baseTime + note.delay + note.duration + 0.01);
    }
  } catch {
    // Gracefully ignore blocked or unsupported AudioContext errors
  }
}
