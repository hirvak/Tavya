export const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.webm'];
export const BACKEND_SUPPORTED_EXTENSIONS = ['mp3', 'wav', 'm4a', 'webm'];

export const MAX_RECORDING_SIZE_MB = 50;
export const MAX_RECORDING_SIZE_BYTES = MAX_RECORDING_SIZE_MB * 1024 * 1024;

export const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
];

const MIME_EXTENSION_MAP = {
  'audio/webm': 'webm',
  'video/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
  'audio/vnd.wave': 'wav',
  'audio/ogg': 'ogg',
  'application/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/aac': 'aac',
  'audio/x-aac': 'aac',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/3gpp': '3gp',
  'audio/amr': 'amr',
};

export function normalizeMimeType(mimeType = '') {
  if (typeof mimeType !== 'string') return '';
  return mimeType.split(';')[0].trim().toLowerCase();
}

export function isAudioRecordingSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.MediaRecorder !== 'undefined'
  );
}

/**
 * Selects the best backend-compatible MediaRecorder MIME type for the current browser,
 * or returns an empty string to let the browser choose its default format.
 */
export function getSupportedAudioMimeType() {
  if (
    typeof window === 'undefined' ||
    typeof window.MediaRecorder === 'undefined' ||
    typeof window.MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }

  for (const mimeType of PREFERRED_AUDIO_MIME_TYPES) {
    try {
      if (window.MediaRecorder.isTypeSupported(mimeType)) {
        return mimeType;
      }
    } catch {
      // Ignore browser-specific errors from isTypeSupported
    }
  }

  return '';
}

/**
 * Determines the actual file extension (without leading dot) for a MIME type.
 * Returns '' for unknown or empty MIME types instead of guessing a fallback.
 */
export function getFileExtensionForMime(mimeType = '') {
  const baseMime = normalizeMimeType(mimeType);
  if (!baseMime) return '';
  return MIME_EXTENSION_MAP[baseMime] || '';
}

/**
 * Returns true if the given file extension (with or without leading dot) is accepted by the backend.
 */
export function isSupportedRecordingExtension(extension = '') {
  if (typeof extension !== 'string') return false;
  const normalized = extension.trim().toLowerCase().replace(/^\./, '');
  return BACKEND_SUPPORTED_EXTENSIONS.includes(normalized);
}

/**
 * Validates that a recorded MIME type maps to a backend-supported extension.
 * Returns `{ valid, extension, mimeType, error }`.
 */
export function validateRecordingFormat(mimeType = '') {
  const normalizedMime = normalizeMimeType(mimeType);
  const extension = getFileExtensionForMime(normalizedMime);

  if (!normalizedMime) {
    return {
      valid: false,
      extension: '',
      mimeType: '',
      error:
        'Could not determine the recorded audio format. Supported formats are MP3, WAV, M4A, and WebM.',
    };
  }

  if (!extension) {
    return {
      valid: false,
      extension: '',
      mimeType: normalizedMime,
      error: `Unsupported recorded audio format (${normalizedMime}). Supported formats are MP3, WAV, M4A, and WebM.`,
    };
  }

  if (!isSupportedRecordingExtension(extension)) {
    return {
      valid: false,
      extension,
      mimeType: normalizedMime,
      error: `This browser recorded audio as .${extension} (${normalizedMime}), which cannot be uploaded. Supported formats are MP3, WAV, M4A, and WebM.`,
    };
  }

  return {
    valid: true,
    extension,
    mimeType: normalizedMime,
    error: '',
  };
}

export function getFormatLabel(mimeType = '') {
  const extension = getFileExtensionForMime(mimeType);
  if (extension) return extension.toUpperCase();
  return 'AUDIO';
}

export function getRecordingSourceMeta(source = 'uploaded') {
  if (source === 'tts') {
    return { label: 'Text to Speech', variant: 'accent' };
  }
  if (source === 'recorded') {
    return { label: 'Recorded', variant: 'neutral' };
  }
  return { label: 'Uploaded', variant: 'neutral' };
}

const TRANSCRIPT_LANGUAGE_LABELS = {
  en: 'English',
  hi: 'Hindi',
  gu: 'Gujarati',
  'hi-en': 'Hindi-English',
  'en-hi': 'Hindi-English',
  'gu-en': 'Gujarati-English',
  'en-gu': 'Gujarati-English',
};

export const TRANSCRIPTION_LANGUAGE_OPTIONS = [
  { value: '', label: 'Auto-detect' },
  { value: 'en-IN', label: 'English (India)' },
  { value: 'hi-IN', label: 'Hindi (India)' },
  { value: 'gu-IN', label: 'Gujarati (India)' },
  { value: 'hi-en', label: 'Hindi-English' },
  { value: 'gu-en', label: 'Gujarati-English' },
];

export const TRANSLATION_TARGET_LANGUAGES = [
  { value: 'en', label: 'English', nativeLabel: 'EN' },
  { value: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { value: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
];

export function formatTranscriptLanguageLabel(code) {
  if (!code || typeof code !== 'string') return 'Unknown';
  const normalized = code.trim();
  if (!normalized) return 'Unknown';
  const lowered = normalized.toLowerCase();
  if (TRANSCRIPT_LANGUAGE_LABELS[lowered]) {
    return TRANSCRIPT_LANGUAGE_LABELS[lowered];
  }
  const base = lowered.split('-')[0];
  return TRANSCRIPT_LANGUAGE_LABELS[base] || normalized;
}

export function formatDurationMs(ms = 0) {
  const safeSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatFileSize(bytes = 0) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function mapMicrophoneError(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      permission: 'denied',
      message:
        'Microphone access was denied. Enable microphone permissions in your browser settings and try again.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      permission: 'unavailable',
      message:
        'No microphone was detected on this device. Connect a microphone and try again.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      permission: 'error',
      message:
        'Could not access the microphone because it may be in use by another application.',
    };
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      permission: 'unavailable',
      message:
        'The selected microphone is unavailable or does not match audio settings. Switching back to the default microphone may help.',
    };
  }
  if (name === 'AbortError') {
    return {
      permission: 'error',
      message: 'Microphone initialization was interrupted. Please try again.',
    };
  }
  if (name === 'SecurityError') {
    return {
      permission: 'denied',
      message:
        'Microphone recording requires a secure context (HTTPS or localhost).',
    };
  }
  return {
    permission: 'error',
    message:
      error?.message ||
      'Unable to start audio recording in this browser.',
  };
}
