import apiClient from './client';

export const TTS_SYNTHESIS_TIMEOUT_MS = 120000;
export const MAX_TTS_TEXT_LENGTH = 5000;

export const SOURCE_LANGUAGE_OPTIONS = [
  { value: '', label: 'Auto-detect', codeLabel: 'Auto' },
  { value: 'en', label: 'English', codeLabel: 'en' },
  { value: 'hi', label: 'Hindi', codeLabel: 'hi' },
  { value: 'gu', label: 'Gujarati', codeLabel: 'gu' },
];

const LANGUAGE_LABELS = {
  en: 'English',
  hi: 'Hindi',
  gu: 'Gujarati',
};

/**
 * Formats an ISO/locale language code (e.g. 'en', 'gu', 'en-IN') into a readable label.
 */
export function formatTTSLanguage(code, fallback = 'Unknown') {
  if (!code || typeof code !== 'string') return fallback;
  const base = code.trim().split('-')[0].toLowerCase();
  if (!base) return fallback;
  return LANGUAGE_LABELS[base] || code.trim();
}

/**
 * Fetches available Azure Neural TTS voices for the authenticated user.
 */
export async function fetchTTSVoices({ signal } = {}) {
  const response = await apiClient.get('/tts/voices', { signal });
  return Array.isArray(response.data) ? response.data : [];
}

/**
 * Translates text (if needed), generates neural TTS speech on the backend,
 * and saves it as a Recording (`source: "tts"`).
 */
export async function synthesizeSpeech(
  { text, sourceLanguage = null, voiceName, title },
  { signal, timeout = TTS_SYNTHESIS_TIMEOUT_MS } = {}
) {
  const payload = {
    text: typeof text === 'string' ? text.trim() : '',
    source_language: sourceLanguage || null,
    voice_name: voiceName,
  };

  if (typeof title === 'string') {
    const trimmedTitle = title.trim();
    if (trimmedTitle) {
      payload.title = trimmedTitle;
    }
  }

  const response = await apiClient.post('/tts/synthesize', payload, {
    signal,
    timeout,
  });
  return response.data;
}
