import apiClient from './client';

/**
 * Fetches all tags belonging to the authenticated user.
 */
export async function fetchTags({ signal } = {}) {
  const response = await apiClient.get('/tags/', { signal });
  return Array.isArray(response.data) ? response.data : [];
}

/**
 * Creates a new tag (`POST /tags/`).
 */
export async function createTag(name) {
  const response = await apiClient.post('/tags/', {
    name: typeof name === 'string' ? name.trim() : '',
  });
  return response.data;
}

/**
 * Renames an existing tag (`PATCH /tags/{tag_id}`).
 */
export async function renameTag(tagId, name) {
  const response = await apiClient.patch(`/tags/${tagId}`, {
    name: typeof name === 'string' ? name.trim() : '',
  });
  return response.data;
}

export const MAX_TAG_NAME_LENGTH = 100;

/**
 * Extracts a clear user-facing error message from tag API errors.
 */
export function extractTagApiError(err, fallback = 'Unable to update tags right now.') {
  if (!err?.response) {
    return "Can't reach the server, try again.";
  }
  const detail = err.response.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return detail[0].msg;
  }
  return fallback;
}

/**
 * Permanently deletes a tag (`DELETE /tags/{tag_id}`).
 */
export async function deleteTag(tagId) {
  const response = await apiClient.delete(`/tags/${tagId}`);
  return response.data;
}
