import apiClient from './client';

export const DEFAULT_SEARCH_PAGE_SIZE = 20;
export const MAX_SEARCH_QUERY_LENGTH = 200;
export const DEFAULT_SEMANTIC_LIMIT = 20;
export const MIN_SEMANTIC_LIMIT = 1;
export const MAX_SEMANTIC_LIMIT = 50;
export const MAX_SEMANTIC_QUERY_LENGTH = 500;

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

/**
 * Searches notes and completed transcript chunks by semantic meaning.
 * Connects to `GET /search/semantic?q=...&limit=...`.
 */
export async function semanticSearch({
  q,
  limit = DEFAULT_SEMANTIC_LIMIT,
  signal,
} = {}) {
  const trimmed = typeof q === 'string' ? q.trim() : '';
  if (!trimmed) {
    return {
      query: '',
      items: [],
      total: 0,
    };
  }

  const safeLimit = Math.min(
    MAX_SEMANTIC_LIMIT,
    Math.max(MIN_SEMANTIC_LIMIT, Number(limit) || DEFAULT_SEMANTIC_LIMIT)
  );

  const response = await apiClient.get('/search/semantic', {
    params: {
      q: trimmed.slice(0, MAX_SEMANTIC_QUERY_LENGTH),
      limit: safeLimit,
    },
    signal,
  });

  return response.data;
}
