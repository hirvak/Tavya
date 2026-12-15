import apiClient from './client';

/**
 * Queues a transcription job for a recording (`202 Accepted`).
 * Supports `startTranscription(id, language)` and `startTranscription(id, { language, enableDiarization })`.
 * Pass `null` for automatic language detection, or a supported locale / code-mixed pair
 * ('en-IN', 'hi-IN', 'gu-IN', 'hi-en', 'gu-en').
 */
export async function startTranscription(
  recordingId,
  languageOrOptions = null
) {
  let language = null;
  let enableDiarization = false;

  if (
    languageOrOptions &&
    typeof languageOrOptions === 'object' &&
    !Array.isArray(languageOrOptions)
  ) {
    language = languageOrOptions.language || null;
    enableDiarization = Boolean(languageOrOptions.enableDiarization);
  } else {
    language = languageOrOptions || null;
  }

  const response = await apiClient.post(
    `/recordings/${recordingId}/transcribe`,
    {
      language,
      enable_diarization: enableDiarization,
    }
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
 * Exports the latest completed transcript (or translated transcript) as TXT, SRT, or VTT Blob.
 */
export async function exportTranscription(
  recordingId,
  { format = 'txt', targetLanguage = null } = {}
) {
  const params = { format };
  if (targetLanguage) {
    params.target_language = targetLanguage;
  }

  const response = await apiClient.get(
    `/recordings/${recordingId}/transcription/export`,
    {
      params,
      responseType: 'blob',
    }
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
 * Backward-compatible alias for exporting original TXT transcripts.
 */
export async function exportTranscriptionText(recordingId) {
  return exportTranscription(recordingId, { format: 'txt' });
}

/**
 * Translates all non-empty transcript segments while preserving segment IDs and timestamps.
 * `POST /recordings/{id}/transcription/translate`
 */
export async function translateTranscriptionSegments(
  recordingId,
  { targetLanguage, sourceLanguage = null, forceRefresh = false, signal } = {}
) {
  const payload = {
    target_language: targetLanguage,
    force_refresh: Boolean(forceRefresh),
  };
  if (sourceLanguage) {
    payload.source_language = sourceLanguage;
  }

  const response = await apiClient.post(
    `/recordings/${recordingId}/transcription/translate`,
    payload,
    {
      signal,
      timeout: 90000,
    }
  );
  return response.data;
}

/**
 * Fetches cached segment-aligned translations for a recording and target language.
 * `GET /recordings/{id}/transcription/translations?target_language={en|hi|gu}`
 */
export async function fetchTranscriptionTranslations(
  recordingId,
  targetLanguage,
  { signal } = {}
) {
  const response = await apiClient.get(
    `/recordings/${recordingId}/transcription/translations`,
    {
      params: { target_language: targetLanguage },
      signal,
    }
  );
  return response.data;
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
