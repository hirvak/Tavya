import { AI_REQUEST_TIMEOUT_MS } from './aiWorkspace';
import apiClient from './client';

export const MAX_ACTION_ITEM_TEXT_LENGTH = 15000;

export const ACTION_ITEM_PRIORITIES = ['high', 'medium', 'low'];
export const ACTION_ITEM_STATUSES = ['pending', 'completed'];

function normalizeOptionalString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * Extracts action items from pasted text (`POST /action-items/extract`).
 * Returns `{ action_items: ExtractedActionItem[], total: number }`.
 */
export async function extractActionItemsFromText(text, { signal } = {}) {
  const cleanedText = typeof text === 'string' ? text.trim() : '';
  const response = await apiClient.post(
    '/action-items/extract',
    { text: cleanedText },
    { signal, timeout: AI_REQUEST_TIMEOUT_MS }
  );
  return response.data;
}

/**
 * Extracts action items from a saved note (`POST /action-items/extract/note/{note_id}`).
 * Returns `{ action_items: SavedContentActionItem[], total: number }`.
 */
export async function extractActionItemsFromNote(noteId, { signal } = {}) {
  const response = await apiClient.post(
    `/action-items/extract/note/${noteId}`,
    null,
    { signal, timeout: AI_REQUEST_TIMEOUT_MS }
  );
  return response.data;
}

/**
 * Extracts action items from a completed recording transcription
 * (`POST /action-items/extract/recording/{recording_id}`).
 * Returns `{ action_items: SavedContentActionItem[], total: number }`.
 */
export async function extractActionItemsFromRecording(
  recordingId,
  { signal } = {}
) {
  const response = await apiClient.post(
    `/action-items/extract/recording/${recordingId}`,
    null,
    { signal, timeout: AI_REQUEST_TIMEOUT_MS }
  );
  return response.data;
}

/**
 * Persists an extracted action item (`POST /action-items/save`).
 * Backend requires exactly one of `note_id` or `recording_id`.
 */
export async function saveActionItem(item) {
  const hasNote = item?.note_id !== null && item?.note_id !== undefined;
  const hasRecording =
    item?.recording_id !== null && item?.recording_id !== undefined;

  if (hasNote === hasRecording) {
    throw new Error('Select either a note or a recording to link this action item.');
  }

  const payload = {
    task: String(item.task || '').trim(),
    assignee: normalizeOptionalString(item.assignee),
    deadline: normalizeOptionalString(item.deadline),
    priority: ACTION_ITEM_PRIORITIES.includes(item.priority)
      ? item.priority
      : 'medium',
    source_quote: normalizeOptionalString(item.source_quote),
  };

  if (hasNote) {
    payload.note_id = Number(item.note_id);
  } else {
    payload.recording_id = Number(item.recording_id);
    if (typeof item.start_sec === 'number' && Number.isFinite(item.start_sec)) {
      payload.start_sec = item.start_sec;
    }
    if (typeof item.end_sec === 'number' && Number.isFinite(item.end_sec)) {
      payload.end_sec = item.end_sec;
    }
  }

  const response = await apiClient.post('/action-items/save', payload);
  return response.data;
}

/**
 * Fetches all saved action items belonging to the authenticated user (`GET /action-items`).
 */
export async function fetchActionItems({ signal } = {}) {
  const response = await apiClient.get('/action-items', { signal });
  return Array.isArray(response.data) ? response.data : [];
}

/**
 * Updates a saved action item's status (`PATCH /action-items/{action_item_id}`).
 */
export async function updateActionItemStatus(actionItemId, status) {
  const response = await apiClient.patch(`/action-items/${actionItemId}`, {
    status,
  });
  return response.data;
}

/**
 * Permanently deletes a saved action item (`DELETE /action-items/{action_item_id}`).
 */
export async function deleteActionItem(actionItemId) {
  await apiClient.delete(`/action-items/${actionItemId}`);
}
