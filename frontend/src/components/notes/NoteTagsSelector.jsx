import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Plus,
  RefreshCw,
  Tag as TagIcon,
  X,
} from 'lucide-react';
import {
  MAX_TAG_NAME_LENGTH,
  createTag,
  extractTagApiError,
} from '../../api/tags';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Skeleton from '../ui/Skeleton';

export default function NoteTagsSelector({
  tags = [],
  selectedTagIds = [],
  loading = false,
  error = '',
  disabled = false,
  onToggleTag,
  onTagCreated,
  onRetryLoad,
  onOpenManageTags,
}) {
  const [newTagName, setNewTagName] = useState('');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const selectedSet = new Set(selectedTagIds);
  const selectedTags = tags.filter((tag) => selectedSet.has(tag.id));

  const handleQuickCreate = async () => {
    if (isCreating || disabled) return;

    const trimmed = newTagName.trim();
    if (!trimmed) {
      setCreateError('Tag name cannot be empty.');
      return;
    }
    if (trimmed.length > MAX_TAG_NAME_LENGTH) {
      setCreateError(`Tag name must be ${MAX_TAG_NAME_LENGTH} characters or less.`);
      return;
    }

    setCreateError('');
    setIsCreating(true);

    try {
      const created = await createTag(trimmed);
      setNewTagName('');
      onTagCreated?.(created);
    } catch (err) {
      if (err?.response?.status === 401) return;
      setCreateError(extractTagApiError(err, 'Could not create tag.'));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
          <TagIcon size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>Tags</span>
        </span>

        {onOpenManageTags ? (
          <button
            type="button"
            onClick={onOpenManageTags}
            disabled={disabled}
            className="text-xs font-medium text-accent hover:text-accent-hover transition-[color] duration-150 ease-in-out cursor-pointer disabled:opacity-50"
          >
            Manage tags
          </button>
        ) : null}
      </div>

      {/* Selected tags removable chips */}
      {selectedTags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Selected tags">
          {selectedTags.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-full bg-accent-soft text-accent-hover border border-accent/25 text-xs font-medium"
            >
              <span>{tag.name}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleTag?.(tag.id)}
                aria-label={`Remove tag ${tag.name}`}
                className="p-0.5 rounded-full hover:bg-accent/15 transition-[background-color] duration-150 ease-in-out cursor-pointer disabled:opacity-50"
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {/* Available tags multi-select pool */}
      {loading ? (
        <div className="flex flex-wrap gap-2" aria-busy="true" aria-label="Loading available tags">
          <Skeleton className="h-7 w-20 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="h-7 w-16 rounded-full" />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/10 p-3 flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5 text-xs text-danger">
            <AlertCircle size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>{error}</span>
          </span>
          {onRetryLoad ? (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={RefreshCw}
              onClick={onRetryLoad}
            >
              Retry
            </Button>
          ) : null}
        </div>
      ) : tags.length === 0 ? (
        <p className="text-xs text-ink-muted">
          No tags yet. Add a new tag below to assign it to this note.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Available tags">
          {tags.map((tag) => {
            const isSelected = selectedSet.has(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={isSelected}
                disabled={disabled}
                onClick={() => onToggleTag?.(tag.id)}
                className={[
                  'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium transition-[color,background-color,border-color] duration-150 ease-in-out cursor-pointer disabled:opacity-50',
                  isSelected
                    ? 'bg-accent-soft border-accent text-accent-hover'
                    : 'bg-sunken border-border text-ink-secondary hover:text-ink hover:border-ink-muted',
                ].join(' ')}
              >
                {isSelected ? (
                  <Check size={12} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Plus size={12} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{tag.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Quick inline create tag */}
      <div className="flex items-start gap-2 pt-1 max-w-sm">
        <div className="flex-1">
          <Input
            aria-label="Quick create tag"
            placeholder="New tag name..."
            value={newTagName}
            maxLength={MAX_TAG_NAME_LENGTH}
            disabled={disabled || isCreating}
            error={createError}
            onChange={(e) => {
              setNewTagName(e.target.value);
              if (createError) setCreateError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleQuickCreate();
              }
            }}
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          size="md"
          leftIcon={Plus}
          loading={isCreating}
          disabled={disabled}
          onClick={handleQuickCreate}
        >
          Add
        </Button>
      </div>
    </div>
  );
}
