export const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
];

export function isAudioRecordingSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.MediaRecorder !== 'undefined'
  );
}

/**
 * Selects the best supported MediaRecorder MIME type for the current browser,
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

export function getFileExtensionForMime(mimeType = '') {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('ogg')) return 'ogg';
  if (normalized.includes('mp4') || normalized.includes('m4a')) return 'm4a';
  if (normalized.includes('aac')) return 'aac';
  if (normalized.includes('wav')) return 'wav';
  if (normalized.includes('mpeg') || normalized.includes('mp3')) return 'mp3';
  return 'webm';
}

export function getFormatLabel(mimeType = '') {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('ogg')) return 'OGG';
  if (normalized.includes('mp4') || normalized.includes('m4a')) return 'M4A';
  if (normalized.includes('aac')) return 'AAC';
  if (normalized.includes('wav')) return 'WAV';
  if (normalized.includes('webm')) return 'WEBM';
  return 'AUDIO';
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
