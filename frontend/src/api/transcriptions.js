import apiClient from './client';

/**
 * Queues a transcription job for a recording (`202 Accepted`).
 * Pass `null` for automatic language detection, or a supported locale (e.g. 'en-IN', 'hi-IN', 'gu-IN').
 */
export async function startTranscription(recordingId, language = null) {
  const response = await apiClient.post(
    `/recordings/${recordingId}/transcribe`,
    { language: language || null }
  );
  return response.data;
}

/**
 * Fetches the transcription status, text, and timestamped segments for a recording.
 */
export async function fetchTranscription(recordingId, { signal } = {}) {
  const response = await apiClient.get(
    `/recordings/${recordingId}/transcription`,
    { signal }
  );
  return response.data;
}

/**
 * Retries a failed transcription job (`202 Accepted`, up to MAX_RETRIES = 3).
 */
export async function retryTranscription(recordingId) {
  const response = await apiClient.post(
    `/recordings/${recordingId}/transcription/retry`
  );
  return response.data;
}

/**
 * Creates a note from either the full transcript or selected segment IDs.
 */
export async function createNoteFromTranscript(
  recordingId,
  { mode, title, segmentIds }
) {
  const payload = { mode };
  const trimmedTitle = typeof title === 'string' ? title.trim() : '';
  if (trimmedTitle) {
    payload.title = trimmedTitle;
  }
  if (mode === 'selected') {
    payload.segment_ids = segmentIds;
  }

  const response = await apiClient.post(
    `/recordings/${recordingId}/notes`,
    payload
  );
  return response.data;
}

/**
 * Updates a single transcript segment's text (`PATCH /recordings/{id}/transcription/segments/{segment_id}`).
 */
export async function updateTranscriptSegment(recordingId, segmentId, text) {
  const response = await apiClient.patch(
    `/recordings/${recordingId}/transcription/segments/${segmentId}`,
    { text: text.trim() }
  );
  return response.data;
}

function parseContentDispositionFilename(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return null;

  const utf8Match = headerValue.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // Fallback to standard filename parsing
    }
  }

  const asciiMatch = headerValue.match(/filename="?([^";]+)"?/i);
  return asciiMatch?.[1]?.trim() || null;
}

/**
 * Exports the latest completed transcript as a UTF-8 TXT Blob.
 */
export async function exportTranscriptionText(recordingId) {
  const response = await apiClient.get(
    `/recordings/${recordingId}/transcription/export`,
    { responseType: 'blob' }
  );

  const disposition =
    response.headers?.['content-disposition'] ||
    response.headers?.get?.('content-disposition');
  const filename = parseContentDispositionFilename(disposition);

  return {
    blob: response.data,
    filename,
  };
}

/**
 * Generates structured AI notes from a completed transcription (`POST /recordings/{id}/transcription/ai-notes`).
 * Does not persist the draft automatically; returns `{ title, content, note_type, language }`.
 */
export async function generateAiNotes(
  recordingId,
  { noteType = 'detailed', language = 'en', title = '', signal } = {}
) {
  const payload = {
    note_type: noteType,
    language,
  };

  const trimmedTitle = typeof title === 'string' ? title.trim() : '';
  if (trimmedTitle) {
    payload.title = trimmedTitle;
  }

  const response = await apiClient.post(
    `/recordings/${recordingId}/transcription/ai-notes`,
    payload,
    {
      signal,
      timeout: 90000,
    }
  );
  return response.data;
}

/**
 * Generates a structured AI summary from a completed transcription
 * (`POST /recordings/{id}/transcription/summary`).
 * Returns `{ summary, key_points, action_items, language }`.
 */
export async function generateAiSummary(
  recordingId,
  { language = 'en', signal } = {}
) {
  const response = await apiClient.post(
    `/recordings/${recordingId}/transcription/summary`,
    { language },
    {
      signal,
      timeout: 90000,
    }
  );
  return response.data;
}
