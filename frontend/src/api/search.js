import apiClient from './client';

export const DEFAULT_SEARCH_PAGE_SIZE = 20;
export const MAX_SEARCH_QUERY_LENGTH = 200;

/**
 * Searches completed transcript segments belonging to the authenticated user.
 * Connects to `GET /search/segments?q=...&page=...&page_size=...`.
 */
export async function searchTranscriptSegments({
  q,
  page = 1,
  pageSize = DEFAULT_SEARCH_PAGE_SIZE,
  signal,
} = {}) {
  const trimmed = typeof q === 'string' ? q.trim() : '';
  if (!trimmed) {
    return {
      items: [],
      total: 0,
      page: 1,
      page_size: pageSize,
    };
  }

  const response = await apiClient.get('/search/segments', {
    params: {
      q: trimmed.slice(0, MAX_SEARCH_QUERY_LENGTH),
      page,
      page_size: pageSize,
    },
    signal,
  });

  return response.data;
}
