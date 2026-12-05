import apiClient from './client';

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
 */
export async function uploadRecording(file, { signal, onUploadProgress } = {}) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiClient.post('/recordings/upload', formData, {
    signal,
    onUploadProgress,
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
