import { useCallback, useEffect, useState } from 'react';
import { extractTagApiError, fetchTags } from '../api/tags';

function sortTags(list) {
  return [...list].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

/**
 * Shared hook to load and keep the authenticated user's tag catalog in sync.
 */
export function useTagsCatalog({ enabled = true } = {}) {
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(Boolean(enabled));
  const [error, setError] = useState('');

  const reload = useCallback(async (signal) => {
    setLoading(true);
    setError('');

    try {
      const list = await fetchTags({ signal });
      if (!signal?.aborted) {
        setTags(list);
      }
    } catch (err) {
      if (signal?.aborted) return;
      if (err?.response?.status === 401) return;
      setError(extractTagApiError(err, 'Unable to load tags right now.'));
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [enabled, reload]);

  const addCreatedTag = useCallback((created) => {
    setTags((prev) => {
      if (prev.some((t) => t.id === created.id)) return prev;
      return sortTags([...prev, created]);
    });
  }, []);

  const replaceTags = useCallback((nextTags) => {
    setTags(sortTags(Array.isArray(nextTags) ? nextTags : []));
  }, []);

  return {
    tags,
    loading,
    error,
    reload,
    addCreatedTag,
    replaceTags,
  };
}
