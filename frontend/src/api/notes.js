import apiClient from './client';

/**
 * Fetches notes belonging to the authenticated user.
 * Supports backend `q` (title/content search) and `favourite` (boolean) filters.
 */
export async function fetchNotes({ q, favourite, signal } = {}) {
  const params = {};
  if (typeof q === 'string' && q.trim()) {
    params.q = q.trim();
  }
  if (typeof favourite === 'boolean') {
    params.favourite = favourite;
  }

  const response = await apiClient.get('/notes/', {
    params,
    signal,
  });
  return Array.isArray(response.data) ? response.data : [];
}

/**
 * Fetches a single note by ID (returns 404 if missing or owned by another user).
 */
export async function fetchNoteById(noteId, { signal } = {}) {
  const response = await apiClient.get(`/notes/${noteId}`, { signal });
  return response.data;
}

/**
 * Creates a new note (`POST /notes/`).
 */
export async function createNote({
  title,
  content = '',
  recording_id = null,
  content_type = 'normal',
  structured_content = null,
}) {
  const payload = {
    title: title.trim(),
    content,
    content_type,
  };
  if (recording_id !== null && recording_id !== undefined) {
    payload.recording_id = recording_id;
  }
  if (structured_content !== null && structured_content !== undefined) {
    payload.structured_content = structured_content;
  }

  const response = await apiClient.post('/notes/', payload);
  return response.data;
}

/**
 * Partially updates a note (`PATCH /notes/{note_id}`) with only changed fields.
 */
export async function updateNote(noteId, updates) {
  const response = await apiClient.patch(`/notes/${noteId}`, updates);
  return response.data;
}

/**
 * Replaces all tags assigned to a note (`PUT /notes/{note_id}/tags`).
 */
export async function updateNoteTags(noteId, tagIds) {
  const response = await apiClient.put(`/notes/${noteId}/tags`, {
    tag_ids: Array.isArray(tagIds) ? tagIds : [],
  });
  return response.data;
}

/**
 * Permanently deletes a note (`DELETE /notes/{note_id}`).
 */
export async function deleteNote(noteId) {
  const response = await apiClient.delete(`/notes/${noteId}`);
  return response.data;
}
