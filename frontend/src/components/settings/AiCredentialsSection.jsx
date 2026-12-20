import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  deleteAiSettings,
  extractAiConfigError,
  fetchAiSettings,
  fetchReindexJobStatus,
  saveAiSettings,
  startKnowledgeReindex,
  switchAiMode,
  testAiConnection,
} from '../../api/aiConfig';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import ConfirmDialog from '../ui/ConfirmDialog';
import Input from '../ui/Input';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/Toast';

const DEFAULT_CHAT_SUGGESTION = 'gpt-4.1-mini';
const DEFAULT_EMBED_SUGGESTION = 'text-embedding-3-large';

function validateEndpointInput(rawEndpoint) {
  const trimmed = (rawEndpoint || '').trim();
  if (!trimmed) {
    return 'Azure OpenAI endpoint is required.';
  }
  if (!/^https:\/\/.+/i.test(trimmed)) {
    return 'Endpoint must begin with https://';
  }
  return '';
}

export default function AiCredentialsSection() {
  const { showToast } = useToast();

  const [config, setConfig] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Form state (never populated with a real saved key; cleared after save)
  const [selectedMode, setSelectedMode] = useState('unset');
  const [endpoint, setEndpoint] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKeyInput, setShowApiKeyInput] = useState(false);
  const [chatDeployment, setChatDeployment] = useState(DEFAULT_CHAT_SUGGESTION);
  const [embeddingDeployment, setEmbeddingDeployment] = useState(DEFAULT_EMBED_SUGGESTION);

  const [fieldErrors, setFieldErrors] = useState({});
  const [actionError, setActionError] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [reindexJob, setReindexJob] = useState(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEnqueuingReindex, setIsEnqueuingReindex] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const applyServerConfig = useCallback((data, { preserveDraft = false } = {}) => {
    setConfig(data);
    const chatDefault =
      data?.default_suggestions?.chat_deployment || DEFAULT_CHAT_SUGGESTION;
    const embedDefault =
      data?.default_suggestions?.embedding_deployment || DEFAULT_EMBED_SUGGESTION;

    const serverMode =
      data?.mode ||
      (data?.selected_provider ?? (data?.use_custom_openai ? 'custom' : 'unset'));
    setSelectedMode(
      serverMode === 'custom'
        ? 'custom'
        : serverMode === 'default'
          ? 'default'
          : 'unset'
    );

    if (!preserveDraft) {
      setEndpoint(data?.azure_openai_endpoint || '');
      setChatDeployment(data?.chat_deployment || chatDefault);
      setEmbeddingDeployment(data?.embedding_deployment || embedDefault);
      setApiKeyInput('');
      setShowApiKeyInput(false);
    }
  }, []);

  const loadSettings = useCallback(
    async ({ signal } = {}) => {
      setIsLoading(true);
      setLoadError('');
      try {
        const [data, latestJob] = await Promise.all([
          fetchAiSettings({ signal }),
          fetchReindexJobStatus({ signal }).catch(() => null),
        ]);
        if (!signal?.aborted) {
          applyServerConfig(data);
          if (latestJob) {
            setReindexJob(latestJob);
          }
        }
      } catch (err) {
        if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return;
        setLoadError(
          extractAiConfigError(err, 'Unable to load AI configuration settings.')
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [applyServerConfig]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSettings({ signal: controller.signal });
    return () => controller.abort();
  }, [loadSettings]);

  const validateForm = ({ requireApiKeyIfUnsaved = true } = {}) => {
    const nextErrors = {};
    const endpointErr = validateEndpointInput(endpoint);
    if (endpointErr) {
      nextErrors.endpoint = endpointErr;
    }

    const hasSavedKey = Boolean(config?.has_saved_api_key);
    if (requireApiKeyIfUnsaved && !hasSavedKey && !apiKeyInput.trim()) {
      nextErrors.apiKey = 'Azure OpenAI API key is required.';
    }

    if (!chatDeployment.trim()) {
      nextErrors.chatDeployment = 'Chat deployment name is required.';
    }
    if (!embeddingDeployment.trim()) {
      nextErrors.embeddingDeployment = 'Embedding deployment name is required.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleModeSelect = async (nextMode) => {
    if (isSwitchingMode || isSaving || isDeleting) return;
    setActionError('');
    setFieldErrors({});

    if (nextMode === 'default') {
      if (config?.mode !== 'default') {
        setIsSwitchingMode(true);
        try {
          const updated = await switchAiMode('default');
          applyServerConfig(updated, { preserveDraft: true });
          showToast({
            title: updated?.ai_access_unlocked
              ? 'Switched to Tavya Default AI'
              : 'Tavya Default AI selected',
            message: updated?.ai_access_unlocked
              ? 'AI Workspace and studio tools are now unlocked using Tavya Default AI.'
              : updated?.ai_lock_reason ||
                'Tavya server default Azure OpenAI credentials are not configured.',
            variant: updated?.ai_access_unlocked ? 'success' : 'warning',
          });
        } catch (err) {
          const msg = extractAiConfigError(err, 'Unable to switch AI mode.');
          setActionError(msg);
          showToast({ title: 'Mode switch failed', message: msg, variant: 'error' });
        } finally {
          setIsSwitchingMode(false);
        }
      } else {
        setSelectedMode('default');
      }
      return;
    }

    // Selecting BYOK mode
    if (config?.has_custom_config && config?.mode !== 'custom') {
      setIsSwitchingMode(true);
      try {
        const updated = await switchAiMode('custom');
        applyServerConfig(updated, { preserveDraft: true });
        showToast({
          title: updated?.ai_access_unlocked
            ? 'Switched to Your Azure OpenAI Key'
            : 'BYOK mode selected',
          message: updated?.ai_access_unlocked
            ? 'AI operations will now use your verified Azure OpenAI configuration.'
            : updated?.ai_lock_reason ||
              'Click Test Connection to verify your saved credentials and unlock AI Workspace.',
          variant: updated?.ai_access_unlocked ? 'success' : 'warning',
        });
      } catch (err) {
        const msg = extractAiConfigError(err, 'Unable to enable BYOK mode.');
        setActionError(msg);
        showToast({ title: 'Mode switch failed', message: msg, variant: 'error' });
      } finally {
        setIsSwitchingMode(false);
      }
    } else {
      setSelectedMode('custom');
    }
  };

  const handleTestConnection = async () => {
    setActionError('');
    setTestResult(null);
    if (!validateForm({ requireApiKeyIfUnsaved: true })) {
      return;
    }

    setIsTesting(true);
    try {
      const result = await testAiConnection({
        azureOpenaiEndpoint: endpoint,
        azureOpenaiApiKey: apiKeyInput,
        chatDeployment,
        embeddingDeployment,
      });
      setTestResult(result);

      // Refresh status badges and unlock state when testing saved credentials
      if (result.tested_source === 'saved') {
        try {
          const refreshed = await fetchAiSettings();
          applyServerConfig(refreshed, { preserveDraft: true });
        } catch {
          // Ignore secondary refresh error
        }
      }

      const inlineNote =
        result.success && result.tested_source !== 'saved'
          ? ' Save Configuration and run Test Connection again to unlock AI Workspace.'
          : '';
      showToast({
        title: result.success
          ? result.tested_source === 'saved'
            ? 'Azure OpenAI connection verified'
            : 'Unsaved credentials verified'
          : 'Connection test reported issues',
        message: `${result.message || ''}${inlineNote}`.trim(),
        variant: result.success ? 'success' : 'warning',
      });
    } catch (err) {
      const msg = extractAiConfigError(err, 'Connection test failed.');
      setActionError(msg);
      showToast({ title: 'Connection test failed', message: msg, variant: 'error' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveConfig = async (event) => {
    event.preventDefault();
    setActionError('');
    setReindexSummary(null);

    if (!validateForm({ requireApiKeyIfUnsaved: true })) {
      return;
    }

    setIsSaving(true);
    try {
      const updated = await saveAiSettings({
        useCustomOpenai: true,
        azureOpenaiEndpoint: endpoint,
        azureOpenaiApiKey: apiKeyInput,
        chatDeployment,
        embeddingDeployment,
      });
      applyServerConfig(updated);
      setApiKeyInput('');
      setShowApiKeyInput(false);
      setTestResult(null);

      showToast({
        title: config?.has_custom_config
          ? 'BYOK configuration updated'
          : 'BYOK configuration saved',
        message: updated?.ai_access_unlocked
          ? 'Your API key is encrypted at rest and verified for AI operations.'
          : 'Your API key is encrypted at rest. Click Test Connection to verify it and unlock AI Workspace.',
        variant: updated?.ai_access_unlocked ? 'success' : 'info',
      });
    } catch (err) {
      const msg = extractAiConfigError(err, 'Unable to save Azure OpenAI configuration.');
      setActionError(msg);
      showToast({ title: 'Save failed', message: msg, variant: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteConfig = async () => {
    setActionError('');
    setIsDeleting(true);
    try {
      const updated = await deleteAiSettings();
      applyServerConfig(updated);
      setApiKeyInput('');
      setShowApiKeyInput(false);
      setTestResult(null);
      setReindexJob(null);
      setDeleteDialogOpen(false);

      showToast({
        title: 'Saved BYOK key removed',
        message:
          updated?.ai_lock_reason ||
          'Select Tavya Default AI or configure a new Azure OpenAI key to unlock AI Workspace.',
        variant: 'info',
      });
    } catch (err) {
      const msg = extractAiConfigError(err, 'Unable to delete saved credentials.');
      setActionError(msg);
      showToast({ title: 'Delete failed', message: msg, variant: 'error' });
    } finally {
      setIsDeleting(false);
    }
  };

  const activeReindexJobId =
    reindexJob && (reindexJob.status === 'pending' || reindexJob.status === 'processing')
      ? reindexJob.id
      : null;

  useEffect(() => {
    if (!activeReindexJobId) return undefined;

    let cancelled = false;
    let timeoutId = null;
    const controller = new AbortController();

    const scheduleNext = () => {
      if (cancelled) return;
      timeoutId = setTimeout(pollStatus, 2000);
    };

    const pollStatus = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        scheduleNext();
        return;
      }

      try {
        const latest = await fetchReindexJobStatus({ signal: controller.signal });
        if (cancelled) return;
        if (!latest) {
          scheduleNext();
          return;
        }
        setReindexJob(latest);

        if (latest.status === 'completed') {
          const refreshed = await fetchAiSettings({ signal: controller.signal });
          if (!cancelled) {
            applyServerConfig(refreshed, { preserveDraft: true });
            showToast({
              title: 'Knowledge re-indexed',
              message: `Re-indexed ${latest.succeeded_items} item${
                latest.succeeded_items === 1 ? '' : 's'
              } (${latest.processed_chunks} chunks).`,
              variant: 'success',
            });
          }
          return;
        }

        if (latest.status === 'failed') {
          const refreshed = await fetchAiSettings({ signal: controller.signal });
          if (!cancelled) {
            applyServerConfig(refreshed, { preserveDraft: true });
            showToast({
              title:
                latest.succeeded_items > 0
                  ? 'Re-indexing finished with errors'
                  : 'Re-indexing failed',
              message:
                latest.error_message ||
                'Some items could not be re-indexed. Earlier compatible embeddings were preserved.',
              variant: latest.succeeded_items > 0 ? 'warning' : 'error',
            });
          }
          return;
        }

        scheduleNext();
      } catch (err) {
        if (cancelled || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
          return;
        }
        scheduleNext();
      }
    };

    timeoutId = setTimeout(pollStatus, 1500);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !cancelled) {
        if (timeoutId) clearTimeout(timeoutId);
        pollStatus();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      controller.abort();
      if (timeoutId) clearTimeout(timeoutId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [activeReindexJobId, applyServerConfig, showToast]);

  const handleReindexKnowledge = async ({ force = false } = {}) => {
    setActionError('');
    setIsEnqueuingReindex(true);
    try {
      const job = await startKnowledgeReindex({ force });
      setReindexJob(job);

      if (job?.status === 'completed') {
        const refreshed = await fetchAiSettings();
        applyServerConfig(refreshed, { preserveDraft: true });
        showToast({
          title: 'Knowledge up to date',
          message: 'All notes and transcripts already match your active embedding profile.',
          variant: 'success',
        });
      } else {
        showToast({
          title: 'Re-indexing started',
          message: `Queued ${job?.total_items || 0} item${
            job?.total_items === 1 ? '' : 's'
          } (${job?.total_chunks || 0} chunks) for background processing.`,
          variant: 'info',
        });
      }
    } catch (err) {
      const msg = extractAiConfigError(err, 'Unable to start knowledge re-indexing.');
      setActionError(msg);
      showToast({ title: 'Re-indexing failed', message: msg, variant: 'error' });
    } finally {
      setIsEnqueuingReindex(false);
    }
  };

  if (isLoading) {
    return (
      <Card as="section" id="settings-ai" padding="lg" className="scroll-mt-24 space-y-4">
        <Skeleton className="h-6 w-52" />
        <Skeleton className="h-4 w-80" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card as="section" id="settings-ai" padding="lg" className="scroll-mt-24 space-y-4">
        <div className="flex items-start gap-3">
          <AlertCircle size={18} strokeWidth={1.75} className="text-danger-ink mt-0.5 shrink-0" />
          <div className="space-y-2">
            <h2 className="type-section-title text-ink">AI &amp; API Key</h2>
            <p className="type-body-sm text-danger-ink">{loadError}</p>
            <Button variant="secondary" size="sm" onClick={() => loadSettings()}>
              Try again
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const serverMode =
    config?.mode ||
    (config?.selected_provider ?? (config?.use_custom_openai ? 'custom' : 'unset'));
  const isByokActive = serverMode === 'custom';
  const isAiUnlocked = Boolean(config?.ai_access_unlocked);
  const showByokForm = selectedMode === 'custom' || Boolean(config?.has_custom_config);
  const embStatus = config?.embedding_status;
  const needsReindex = Boolean(embStatus?.needs_reindex);
  const failedTranscriptsCount = embStatus?.failed_transcripts_count || 0;
  const totalChunks = embStatus?.total_chunks || 0;
  const outdatedChunks = embStatus?.outdated_chunks || 0;
  const isReindexing =
    isEnqueuingReindex ||
    reindexJob?.status === 'pending' ||
    reindexJob?.status === 'processing';
  const isBusy = isSaving || isTesting || isDeleting || isSwitchingMode || isReindexing;

  return (
    <>
      <Card
        as="section"
        id="settings-ai"
        padding="lg"
        className="scroll-mt-24 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="type-section-title text-ink">AI &amp; API Key</h2>
              <Badge
                variant={
                  serverMode === 'custom'
                    ? 'ai'
                    : serverMode === 'default'
                      ? 'accent'
                      : 'neutral'
                }
                dot
              >
                {serverMode === 'custom'
                  ? 'Using Custom Key (BYOK)'
                  : serverMode === 'default'
                    ? 'Using Tavya Default AI'
                    : 'Provider Not Selected'}
              </Badge>
              <Badge variant={isAiUnlocked ? 'success' : 'warning'} dot>
                {isAiUnlocked ? 'AI Workspace Unlocked' : 'AI Workspace Locked'}
              </Badge>
            </div>
            <p className="type-caption text-ink-secondary">
              Choose an AI provider to unlock AI Workspace, Ask My Recordings,
              semantic search, summaries, and action items. BYOK configurations must
              pass Test Connection before unlocking.
            </p>
          </div>

          {config?.last_test_status && isByokActive ? (
            <Badge
              variant={config.last_test_status === 'valid' ? 'success' : 'danger'}
              dot
            >
              {config.last_test_status === 'valid'
                ? 'Saved key verified'
                : 'Last test failed'}
            </Badge>
          ) : null}
        </div>

        {/* Mode Selector */}
        <div
          role="radiogroup"
          aria-label="Azure OpenAI credential mode"
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <button
            type="button"
            role="radio"
            aria-checked={selectedMode === 'default'}
            disabled={isBusy}
            onClick={() => handleModeSelect('default')}
            className={[
              'text-left rounded-2xl border p-4 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer flex items-start gap-3 disabled:opacity-60 disabled:cursor-not-allowed',
              selectedMode === 'default'
                ? 'border-accent bg-accent-soft/60 bg-[image:var(--gradient-selected)] shadow-xs'
                : 'border-border bg-surface hover:bg-sunken/60 hover:border-border-strong',
            ].join(' ')}
          >
            <span className="w-9 h-9 rounded-xl bg-accent-soft border border-accent/25 text-accent-hover flex items-center justify-center shrink-0">
              <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="type-card-title text-ink">Use Tavya Default AI</span>
                {selectedMode === 'default' ? (
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-accent text-on-accent shrink-0">
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                  </span>
                ) : null}
              </div>
              <p className="type-caption text-ink-secondary mt-1">
                {config?.default_available
                  ? 'Ready with Tavya-managed chat and 3,072-dim embedding deployments.'
                  : 'Tavya server default credentials are currently not configured.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={selectedMode === 'custom'}
            disabled={isBusy}
            onClick={() => handleModeSelect('custom')}
            className={[
              'text-left rounded-2xl border p-4 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer flex items-start gap-3 disabled:opacity-60 disabled:cursor-not-allowed',
              selectedMode === 'custom'
                ? 'border-ai bg-ai-soft/50 shadow-xs'
                : 'border-border bg-surface hover:bg-sunken/60 hover:border-border-strong',
            ].join(' ')}
          >
            <span className="w-9 h-9 rounded-xl bg-ai-soft border border-ai/30 text-ai flex items-center justify-center shrink-0">
              <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="type-card-title text-ink">
                  Use My Own Azure OpenAI Key
                </span>
                {selectedMode === 'custom' ? (
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-ai text-on-ai shrink-0">
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                  </span>
                ) : null}
              </div>
              <p className="type-caption text-ink-secondary mt-1">
                Route AI Workspace, RAG, summaries, and your embeddings to your own
                Azure OpenAI resource.
              </p>
            </div>
          </button>
        </div>

        {/* AI Workspace Lock Notice */}
        {!isAiUnlocked ? (
          <div
            role="status"
            className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 flex items-start gap-2.5 text-ink"
          >
            <AlertTriangle
              size={16}
              strokeWidth={1.75}
              className="text-warning-ink mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5 min-w-0">
              <p className="type-label text-ink">AI features are currently locked</p>
              <p className="type-caption text-ink-secondary">
                {config?.ai_lock_reason ||
                  'Select Tavya Default AI or save and test your own Azure OpenAI credentials to unlock AI Workspace.'}
              </p>
            </div>
          </div>
        ) : null}

        {/* Action-level Error Banner */}
        {actionError ? (
          <div
            role="alert"
            className="rounded-xl border border-danger/35 bg-danger/10 px-4 py-3 flex items-start gap-2.5 text-danger-ink"
          >
            <AlertCircle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <p className="type-body-sm">{actionError}</p>
          </div>
        ) : null}

        {/* Saved Masked Key Summary + Form */}
        {showByokForm ? (
          <form onSubmit={handleSaveConfig} className="space-y-4 pt-1">
            {config?.has_saved_api_key ? (
              <div className="rounded-xl border border-border bg-sunken/55 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ShieldCheck
                    size={18}
                    strokeWidth={1.75}
                    className="text-success-ink shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="type-label text-ink">
                      Encrypted API key saved:{' '}
                      <span className="type-mono text-ink-secondary">
                        {config.masked_api_key || '••••••••'}
                      </span>
                    </p>
                    <p className="type-caption text-ink-secondary">
                      Keys are never sent back to the browser after saving. Leave the API
                      key field blank below to keep your saved key when updating
                      deployments.
                    </p>
                  </div>
                </div>
                {!isByokActive && config?.has_custom_config ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleModeSelect('custom')}
                    disabled={isBusy}
                  >
                    Activate saved key
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                id="byok-endpoint"
                label="Azure OpenAI Endpoint"
                type="url"
                value={endpoint}
                onChange={(e) => {
                  setEndpoint(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, endpoint: '' }));
                }}
                placeholder="https://your-resource.openai.azure.com"
                hint="HTTPS Azure OpenAI or AI Services resource base URL."
                error={fieldErrors.endpoint}
                disabled={isBusy}
                autoComplete="off"
                spellCheck={false}
              />

              <Input
                id="byok-api-key"
                label="Azure OpenAI API Key"
                type={showApiKeyInput ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, apiKey: '' }));
                }}
                placeholder={
                  config?.has_saved_api_key
                    ? `${config.masked_api_key || '••••••••'} (leave blank to keep)`
                    : 'Enter your Azure OpenAI API key'
                }
                hint={
                  config?.has_saved_api_key
                    ? 'Enter a new key only if you want to replace the saved one.'
                    : 'Encrypted with AES-256-GCM on the server. Never saved in browser storage.'
                }
                error={fieldErrors.apiKey}
                disabled={isBusy}
                autoComplete="new-password"
                spellCheck={false}
                rightElement={
                  <button
                    type="button"
                    onClick={() => setShowApiKeyInput((prev) => !prev)}
                    aria-label={showApiKeyInput ? 'Hide typed key' : 'Show typed key'}
                    className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-sunken transition-[color,background-color] duration-150 cursor-pointer"
                  >
                    {showApiKeyInput ? (
                      <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                }
              />

              <Input
                id="byok-chat-deployment"
                label="Chat Deployment Name"
                type="text"
                value={chatDeployment}
                onChange={(e) => {
                  setChatDeployment(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, chatDeployment: '' }));
                }}
                placeholder={DEFAULT_CHAT_SUGGESTION}
                hint="Default suggestion: gpt-4.1-mini (must support Azure OpenAI v1 Responses JSON schema)."
                error={fieldErrors.chatDeployment}
                disabled={isBusy}
                autoComplete="off"
                spellCheck={false}
              />

              <Input
                id="byok-embedding-deployment"
                label="Embedding Deployment Name"
                type="text"
                value={embeddingDeployment}
                onChange={(e) => {
                  setEmbeddingDeployment(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, embeddingDeployment: '' }));
                }}
                placeholder={DEFAULT_EMBED_SUGGESTION}
                hint="Default suggestion: text-embedding-3-large (must output 3,072 dimensions)."
                error={fieldErrors.embeddingDeployment}
                disabled={isBusy}
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            {/* Connection Test Diagnostics */}
            {testResult ? (
              <div
                role="status"
                className={[
                  'rounded-xl border px-4 py-3.5 space-y-2.5',
                  testResult.success
                    ? 'border-success/35 bg-success-soft/60'
                    : 'border-warning/40 bg-warning-soft/60',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {testResult.success ? (
                      <CheckCircle2
                        size={17}
                        strokeWidth={1.75}
                        className="text-success-ink shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        size={17}
                        strokeWidth={1.75}
                        className="text-warning-ink shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <p className="type-label text-ink">
                      {testResult.success
                        ? 'Connection test passed'
                        : 'Connection test failed'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        testResult.chat_ok && testResult.structured_output_ok
                          ? 'success'
                          : 'danger'
                      }
                      dot
                    >
                      {testResult.chat_ok && testResult.structured_output_ok
                        ? 'Chat & Structured JSON: OK'
                        : 'Chat / Responses API: Failed'}
                    </Badge>
                    <Badge
                      variant={testResult.embedding_ok ? 'success' : 'danger'}
                      dot
                    >
                      {testResult.embedding_ok
                        ? `Embeddings: OK (${testResult.embedding_dimensions}d)`
                        : `Embeddings: Failed${
                            testResult.embedding_dimensions != null
                              ? ` (${testResult.embedding_dimensions}d)`
                              : ''
                          }`}
                    </Badge>
                  </div>
                </div>

                <p className="type-caption text-ink-secondary">
                  {testResult.message}
                </p>
              </div>
            ) : null}

            {/* Form Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="submit"
                  variant="primary"
                  loading={isSaving}
                  disabled={isBusy}
                >
                  {config?.has_custom_config
                    ? 'Update Configuration'
                    : 'Save Configuration'}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  loading={isTesting}
                  disabled={isBusy}
                  onClick={handleTestConnection}
                >
                  Test Connection
                </Button>
              </div>

              {config?.has_custom_config || config?.has_saved_api_key ? (
                <Button
                  type="button"
                  variant="danger"
                  leftIcon={Trash2}
                  disabled={isBusy}
                  onClick={() => setDeleteDialogOpen(true)}
                >
                  Remove Saved Key
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}

        {/* Embedding Compatibility & Re-indexing */}
        <div className="pt-4 border-t border-border space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="type-label text-ink">
                  Knowledge Index &amp; Embedding Compatibility
                </h3>
                {needsReindex || failedTranscriptsCount > 0 ? (
                  <Badge variant="warning" dot>
                    Re-index recommended
                  </Badge>
                ) : totalChunks > 0 ? (
                  <Badge variant="success" dot>
                    Up to date
                  </Badge>
                ) : (
                  <Badge variant="neutral">No indexed chunks yet</Badge>
                )}
              </div>

              <p className="type-caption text-ink-secondary">
                Active embedding profile:{' '}
                <span className="type-label text-ink">
                  {embStatus?.current_provider === 'custom'
                    ? 'Custom (BYOK)'
                    : embStatus?.current_provider === 'default'
                      ? 'Tavya Default'
                      : 'Provider Not Selected'}
                </span>
                {embStatus?.current_provider &&
                embStatus.current_provider !== 'unset' ? (
                  <>
                    {' '}
                    ·{' '}
                    <span className="type-mono text-ink-secondary">
                      {embStatus?.current_embedding_deployment ||
                        DEFAULT_EMBED_SUGGESTION}
                    </span>
                  </>
                ) : null}
                {totalChunks > 0 ? (
                  <>
                    {' '}
                    ·{' '}
                    <span className="tabular-nums">
                      {embStatus?.matching_chunks || 0}/{totalChunks} chunks compatible
                    </span>
                  </>
                ) : null}
              </p>

              {!isAiUnlocked &&
              (needsReindex || failedTranscriptsCount > 0 || totalChunks > 0) ? (
                <p className="type-caption text-ink-secondary">
                  An unlocked AI provider is required before re-indexing. Select Tavya
                  Default AI or verify your Azure OpenAI key above first.
                </p>
              ) : null}

              {needsReindex ? (
                <p className="type-caption text-warning-ink">
                  {outdatedChunks} existing chunk{outdatedChunks === 1 ? '' : 's'} were
                  indexed with a different embedding provider or model. Older content
                  remains searchable, and re-indexing aligns all vectors with your
                  current profile.
                </p>
              ) : null}

              {failedTranscriptsCount > 0 ? (
                <p className="type-caption text-danger-ink">
                  {failedTranscriptsCount} completed transcript
                  {failedTranscriptsCount === 1 ? '' : 's'} failed knowledge indexing
                  with the active credentials. Verify your credentials and run
                  re-indexing to retry.
                </p>
              ) : null}
            </div>

            {needsReindex || failedTranscriptsCount > 0 || totalChunks > 0 ? (
              <Button
                type="button"
                variant={needsReindex || failedTranscriptsCount > 0 ? 'primary' : 'secondary'}
                size="sm"
                leftIcon={RefreshCw}
                loading={isReindexing}
                disabled={isBusy || !isAiUnlocked}
                title={
                  !isAiUnlocked
                    ? 'Select Tavya Default AI or verify your Azure OpenAI key before re-indexing.'
                    : undefined
                }
                onClick={() =>
                  handleReindexKnowledge({
                    force: !needsReindex && failedTranscriptsCount === 0,
                  })
                }
                className="self-start sm:self-auto shrink-0"
              >
                {needsReindex || failedTranscriptsCount > 0
                  ? 'Re-index Outdated Content'
                  : 'Re-index All Knowledge'}
              </Button>
            ) : null}
          </div>

          {reindexJob ? (
            <div
              role="status"
              className="rounded-xl border border-border bg-sunken/55 px-4 py-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {reindexJob.status === 'completed' ? (
                    <CheckCircle2
                      size={16}
                      strokeWidth={1.75}
                      className="text-success-ink shrink-0"
                      aria-hidden="true"
                    />
                  ) : reindexJob.status === 'failed' ? (
                    <XCircle
                      size={16}
                      strokeWidth={1.75}
                      className="text-danger-ink shrink-0"
                      aria-hidden="true"
                    />
                  ) : reindexJob.status === 'processing' ? (
                    <RefreshCw
                      size={16}
                      strokeWidth={1.75}
                      className="text-accent animate-spin shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Clock
                      size={16}
                      strokeWidth={1.75}
                      className="text-ink-secondary shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="type-card-title text-ink">
                    {reindexJob.status === 'pending'
                      ? 'Re-indexing Queued'
                      : reindexJob.status === 'processing'
                        ? 'Re-indexing Knowledge Base'
                        : reindexJob.status === 'completed'
                          ? 'Re-indexing Completed'
                          : 'Re-indexing Failed'}
                  </span>
                  <Badge
                    variant={
                      reindexJob.status === 'completed'
                        ? 'success'
                        : reindexJob.status === 'failed'
                          ? 'danger'
                          : reindexJob.status === 'processing'
                            ? 'accent'
                            : 'neutral'
                    }
                    dot
                  >
                    {reindexJob.status === 'pending'
                      ? 'Queued'
                      : reindexJob.status === 'processing'
                        ? 'Processing'
                        : reindexJob.status === 'completed'
                          ? 'Completed'
                          : 'Failed'}
                  </Badge>
                </div>

                {reindexJob.total_items > 0 || reindexJob.status === 'completed' ? (
                  <span className="type-caption text-ink-secondary tabular-nums">
                    {reindexJob.progress_percent ?? 0}%
                  </span>
                ) : null}
              </div>

              {reindexJob.status === 'pending' || reindexJob.status === 'processing' ? (
                <div className="w-full h-2 rounded-full bg-border overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-[width] duration-300"
                    style={{
                      width: `${Math.max(
                        reindexJob.status === 'processing' ? 6 : 3,
                        Math.min(100, reindexJob.progress_percent ?? 0)
                      )}%`,
                    }}
                  />
                </div>
              ) : null}

              <div className="space-y-1">
                {reindexJob.status === 'pending' ? (
                  <p className="type-caption text-ink-secondary">
                    Waiting for background worker to process {reindexJob.total_items} item
                    {reindexJob.total_items === 1 ? '' : 's'} ({reindexJob.total_chunks}{' '}
                    chunks). Ensure the Tavya background worker is running if it remains
                    queued.
                  </p>
                ) : null}

                {reindexJob.status === 'processing' ? (
                  <p className="type-caption text-ink-secondary tabular-nums">
                    Processed {reindexJob.processed_items} of {reindexJob.total_items}{' '}
                    item{reindexJob.total_items === 1 ? '' : 's'} ·{' '}
                    {reindexJob.processed_chunks} of {reindexJob.total_chunks} chunks
                    {reindexJob.failed_items > 0
                      ? ` · ${reindexJob.failed_items} failed`
                      : ''}
                  </p>
                ) : null}

                {reindexJob.status === 'completed' ? (
                  <p className="type-caption text-ink-secondary tabular-nums">
                    {reindexJob.total_items === 0
                      ? 'All indexed content already matches your active embedding profile.'
                      : `Re-indexed ${reindexJob.succeeded_items} item${
                          reindexJob.succeeded_items === 1 ? '' : 's'
                        } (${reindexJob.processed_chunks} chunks) using ${reindexJob.target_model}.`}
                  </p>
                ) : null}

                {reindexJob.status === 'failed' ? (
                  <div className="space-y-1">
                    <p className="type-caption text-danger-ink">
                      {reindexJob.error_message ||
                        'Background re-indexing stopped due to an error.'}
                    </p>
                    {reindexJob.succeeded_items > 0 ? (
                      <p className="type-caption text-ink-secondary tabular-nums">
                        {reindexJob.succeeded_items} item
                        {reindexJob.succeeded_items === 1 ? '' : 's'} completed before
                        stopping; earlier compatible embeddings were preserved.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      <ConfirmDialog
        isOpen={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleDeleteConfig}
        isConfirming={isDeleting}
        title="Remove saved Azure OpenAI key?"
        description="This permanently deletes your encrypted BYOK credentials from Tavya and switches AI operations back to Tavya Default AI. Your notes, recordings, and transcripts remain untouched."
        cancelLabel="Cancel"
        confirmLabel="Remove Saved Key"
      />
    </>
  );
}
