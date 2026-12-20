import apiClient from './client';

export const AI_TEST_TIMEOUT_MS = 35000;
export const AI_REINDEX_TIMEOUT_MS = 120000;

/**
 * Extracts a safe user-facing error message from BYOK settings API errors.
 */
export function extractAiConfigError(
  err,
  fallback = 'Unable to update AI credentials. Please try again.'
) {
  if (!err?.response) {
    if (err?.code === 'ECONNABORTED') {
      return 'The request timed out while communicating with Azure OpenAI.';
    }
    return "Can't reach the server, please try again.";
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
 * Fetches the authenticated user's masked BYOK settings and embedding compatibility status.
 */
export async function fetchAiSettings({ signal } = {}) {
  const response = await apiClient.get('/settings/ai', { signal });
  return response.data;
}

/**
 * Saves or updates the user's encrypted BYOK Azure OpenAI configuration.
 * Only sends `azure_openai_api_key` when a new non-empty value is supplied.
 */
export async function saveAiSettings({
  useCustomOpenai = true,
  azureOpenaiEndpoint,
  azureOpenaiApiKey,
  chatDeployment,
  embeddingDeployment,
}) {
  const payload = {
    use_custom_openai: Boolean(useCustomOpenai),
    azure_openai_endpoint: (azureOpenaiEndpoint || '').trim(),
    chat_deployment: (chatDeployment || '').trim(),
    embedding_deployment: (embeddingDeployment || '').trim(),
  };

  const trimmedKey = typeof azureOpenaiApiKey === 'string' ? azureOpenaiApiKey.trim() : '';
  if (trimmedKey) {
    payload.azure_openai_api_key = trimmedKey;
  }

  const response = await apiClient.put('/settings/ai', payload);
  return response.data;
}

/**
 * Switches the user's active AI mode between Tavya default (`'default'`) and BYOK (`'custom'`).
 */
export async function switchAiMode(modeOrFlag) {
  const payload =
    typeof modeOrFlag === 'string'
      ? { mode: modeOrFlag }
      : { use_custom_openai: Boolean(modeOrFlag) };
  const response = await apiClient.patch('/settings/ai/mode', payload);
  return response.data;
}

/**
 * Returns true when an API error indicates AI Workspace/endpoint access is locked (403).
 */
export function isAiLockedError(err) {
  return (
    err?.response?.status === 403 &&
    err?.response?.data?.detail !== 'Account is deactivated'
  );
}

/**
 * Tests custom Azure OpenAI credentials (Responses API structured output + 3,072-dim embeddings).
 * Omits `azure_openai_api_key` when blank so the backend tests the saved encrypted key.
 */
export async function testAiConnection({
  azureOpenaiEndpoint,
  azureOpenaiApiKey,
  chatDeployment,
  embeddingDeployment,
}) {
  const payload = {};

  const trimmedEndpoint =
    typeof azureOpenaiEndpoint === 'string' ? azureOpenaiEndpoint.trim() : '';
  if (trimmedEndpoint) {
    payload.azure_openai_endpoint = trimmedEndpoint;
  }

  const trimmedKey =
    typeof azureOpenaiApiKey === 'string' ? azureOpenaiApiKey.trim() : '';
  if (trimmedKey) {
    payload.azure_openai_api_key = trimmedKey;
  }

  const trimmedChat =
    typeof chatDeployment === 'string' ? chatDeployment.trim() : '';
  if (trimmedChat) {
    payload.chat_deployment = trimmedChat;
  }

  const trimmedEmbed =
    typeof embeddingDeployment === 'string' ? embeddingDeployment.trim() : '';
  if (trimmedEmbed) {
    payload.embedding_deployment = trimmedEmbed;
  }

  const response = await apiClient.post('/settings/ai/test', payload, {
    timeout: AI_TEST_TIMEOUT_MS,
  });
  return response.data;
}

/**
 * Deletes the user's saved BYOK credentials and reverts to Tavya default mode.
 */
export async function deleteAiSettings() {
  const response = await apiClient.delete('/settings/ai');
  return response.data;
}

/**
 * Enqueues a background knowledge re-index job under the user's active embedding profile.
 */
export async function startKnowledgeReindex({ force = false } = {}) {
  const response = await apiClient.post(
    '/settings/ai/reindex',
    { force: Boolean(force) },
    { timeout: AI_REINDEX_TIMEOUT_MS }
  );
  return response.data;
}

export const reindexUserKnowledge = startKnowledgeReindex;

/**
 * Fetches the latest background knowledge re-index job status for the current user.
 */
export async function fetchReindexJobStatus({ signal } = {}) {
  const response = await apiClient.get('/settings/ai/reindex/status', { signal });
  return response.data;
}
