import apiClient from './client';

export const UPLOAD_TIMEOUT_MS = 120000;
const ALLOWED_RECORDING_SOURCES = new Set(['uploaded', 'recorded']);

/**
 * Fetches all audio recordings belonging to the authenticated user.
 * Trailing slash is required by the FastAPI router.
 */
export async function fetchRecordings({ signal } = {}) {
  const response = await apiClient.get('/recordings/', { signal });
  return Array.isArray(response.data) ? response.data : [];
}

/**
 * Uploads an audio file (.mp3, .wav, .m4a, .webm) for the authenticated user.
 * Optionally accepts `title` and `source` ('uploaded' | 'recorded') metadata.
 */
export async function uploadRecording(
  file,
  { title, source, signal, onUploadProgress, timeout = UPLOAD_TIMEOUT_MS } = {}
) {
  const formData = new FormData();
  formData.append('file', file);

  if (typeof title === 'string') {
    const trimmedTitle = title.trim();
    if (trimmedTitle) {
      formData.append('title', trimmedTitle);
    }
  }

  if (source !== undefined && source !== null && source !== '') {
    if (!ALLOWED_RECORDING_SOURCES.has(source)) {
      throw new Error('Recording source must be "uploaded" or "recorded".');
    }
    formData.append('source', source);
  }

  const response = await apiClient.post('/recordings/upload', formData, {
    signal,
    onUploadProgress,
    timeout,
  });
  return response.data;
}

/**
 * Fetches the authenticated audio binary as a Blob for local playback.
 */
export async function fetchRecordingAudioBlob(recordingId, { signal } = {}) {
  const response = await apiClient.get(`/recordings/${recordingId}/audio`, {
    responseType: 'blob',
    signal,
  });
  return response.data;
}

/**
 * Renames an existing recording belonging to the authenticated user.
 */
export async function renameRecording(recordingId, title) {
  const response = await apiClient.patch(`/recordings/${recordingId}`, {
    title: title.trim(),
  });
  return response.data;
}

/**
 * Permanently deletes a recording and its stored audio file.
 */
export async function deleteRecording(recordingId) {
  const response = await apiClient.delete(`/recordings/${recordingId}`);
  return response.data;
}
