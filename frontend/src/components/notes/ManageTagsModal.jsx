import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_TAG_NAME_LENGTH,
  createTag,
  deleteTag,
  extractTagApiError,
  fetchTags,
  renameTag,
} from '../../api/tags';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Skeleton from '../ui/Skeleton';
import { useToast } from '../ui/Toast';

export default function ManageTagsModal({
  isOpen,
  onClose,
  onTagsChanged,
}) {
  const { showToast } = useToast();

  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const [editingTagId, setEditingTagId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const [confirmDeleteTag, setConfirmDeleteTag] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadTags = async (signal) => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await fetchTags({ signal });
      if (!signal?.aborted) {
        setTags(list);
      }
    } catch (err) {
      if (signal?.aborted) return;
      if (err?.response?.status === 401) return;
      setLoadError(extractTagApiError(err, 'Unable to load tags right now.'));
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setNewName('');
      setCreateError('');
      setEditingTagId(null);
      setEditName('');
      setEditError('');
      setConfirmDeleteTag(null);
      return undefined;
    }

    const controller = new AbortController();
    loadTags(controller.signal);
    return () => controller.abort();
  }, [isOpen]);

  const validateTagName = (raw) => {
    const trimmed = raw.trim();
    if (!trimmed) return 'Tag name cannot be empty.';
    if (trimmed.length > MAX_TAG_NAME_LENGTH) {
      return `Tag name must be ${MAX_TAG_NAME_LENGTH} characters or less.`;
    }
    return '';
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (isCreating) return;

    const validationError = validateTagName(newName);
    setCreateError(validationError);
    if (validationError) return;

    setIsCreating(true);
    try {
      const created = await createTag(newName);
      const nextTags = [...tags, created].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
      );
      setTags(nextTags);
      setNewName('');
      setCreateError('');
      onTagsChanged?.(nextTags, { type: 'create', tag: created });
      showToast({
        title: 'Tag created',
        message: `Added '${created.name}'.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      setCreateError(extractTagApiError(err, 'Could not create tag.'));
    } finally {
      setIsCreating(false);
    }
  };

  const startEditing = (tag) => {
    setConfirmDeleteTag(null);
    setEditingTagId(tag.id);
    setEditName(tag.name);
    setEditError('');
  };

  const cancelEditing = () => {
    if (isRenaming) return;
    setEditingTagId(null);
    setEditName('');
    setEditError('');
  };

  const handleSaveRename = async (tag) => {
    if (isRenaming) return;

    const validationError = validateTagName(editName);
    setEditError(validationError);
    if (validationError) return;

    const trimmed = editName.trim();
    if (trimmed === tag.name) {
      cancelEditing();
      return;
    }

    setIsRenaming(true);
    try {
      const updated = await renameTag(tag.id, trimmed);
      const nextTags = tags
        .map((item) => (item.id === updated.id ? updated : item))
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
        );
      setTags(nextTags);
      setEditingTagId(null);
      setEditName('');
      setEditError('');
      onTagsChanged?.(nextTags, { type: 'rename', tag: updated });
      showToast({
        title: 'Tag renamed',
        message: `Updated tag to '${updated.name}'.`,
        variant: 'success',
      });
    } catch (err) {
      if (err?.response?.status === 401) return;
      setEditError(extractTagApiError(err, 'Could not rename tag.'));
    } finally {
      setIsRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTag || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteTag(confirmDeleteTag.id);
      const nextTags = tags.filter((item) => item.id !== confirmDeleteTag.id);
      setTags(nextTags);
      showToast({
        title: 'Tag deleted',
        message: `'${confirmDeleteTag.name}' was removed.`,
        variant: 'success',
      });
      onTagsChanged?.(nextTags, { type: 'delete', tag: confirmDeleteTag });
      setConfirmDeleteTag(null);
    } catch (err) {
      if (err?.response?.status === 401) return;
      showToast({
        title: 'Could not delete tag',
        message: extractTagApiError(err, 'Please try again.'),
        variant: 'error',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const isBusy = isCreating || isRenaming || isDeleting;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isBusy ? undefined : onClose}
      title="Manage Tags"
      description="Create, rename, or remove tags used to organize your notes."
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        {/* Create tag form */}
        <form onSubmit={handleCreate} noValidate className="space-y-2">
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <Input
                aria-label="New tag name"
                placeholder="Create a new tag..."
                value={newName}
                maxLength={MAX_TAG_NAME_LENGTH}
                disabled={isCreating}
                error={createError}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (createError) setCreateError('');
                }}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="md"
              leftIcon={Plus}
              loading={isCreating}
              disabled={isBusy}
            >
              Add Tag
            </Button>
          </div>
        </form>

        {/* Existing tags list */}
        <div className="border-t border-border pt-4">
          {loading ? (
            <div className="space-y-2.5" aria-busy="true" aria-label="Loading tags">
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger/10 p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2 text-xs text-danger">
                <AlertCircle
                  size={16}
                  strokeWidth={1.75}
                  className="shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{loadError}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={RefreshCw}
                onClick={() => loadTags()}
              >
                Retry
              </Button>
            </div>
          ) : tags.length === 0 ? (
            <div className="bg-sunken border border-border rounded-xl px-4 py-8 text-center space-y-2">
              <div className="w-9 h-9 mx-auto rounded-full bg-surface border border-border flex items-center justify-center text-ink-muted">
                <TagIcon size={16} strokeWidth={1.75} aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-ink">No tags created yet</p>
              <p className="text-xs text-ink-secondary">
                Create your first tag above to categorize and filter your notes.
              </p>
            </div>
          ) : (
            <ul
              aria-label="Your tags"
              className="max-h-72 overflow-y-auto divide-y divide-border rounded-xl border border-border bg-sunken/40"
            >
              {tags.map((tag) => {
                const isEditingThis = editingTagId === tag.id;
                const isConfirmingDelete = confirmDeleteTag?.id === tag.id;

                return (
                  <li key={tag.id} className="px-3.5 py-2.5">
                    {isEditingThis ? (
                      <div className="space-y-2">
                        <div className="flex items-start gap-2">
                          <div className="flex-1">
                            <Input
                              aria-label={`Rename tag ${tag.name}`}
                              value={editName}
                              maxLength={MAX_TAG_NAME_LENGTH}
                              disabled={isRenaming}
                              error={editError}
                              onChange={(e) => {
                                setEditName(e.target.value);
                                if (editError) setEditError('');
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveRename(tag);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelEditing();
                                }
                              }}
                              autoFocus
                            />
                          </div>
                          <Button
                            variant="primary"
                            size="md"
                            leftIcon={Check}
                            loading={isRenaming}
                            onClick={() => handleSaveRename(tag)}
                          >
                            Save
                          </Button>
                          <Button
                            variant="secondary"
                            size="md"
                            onClick={cancelEditing}
                            disabled={isRenaming}
                            aria-label="Cancel rename"
                          >
                            <X size={16} strokeWidth={1.75} aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    ) : isConfirmingDelete ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">
                        <p className="text-xs text-ink">
                          Delete tag <strong className="font-semibold">{tag.name}</strong>? Notes will not be deleted.
                        </p>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmDeleteTag(null)}
                            disabled={isDeleting}
                          >
                            Cancel
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            loading={isDeleting}
                            onClick={handleConfirmDelete}
                          >
                            Confirm Delete
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <TagIcon
                            size={14}
                            strokeWidth={1.75}
                            className="text-accent shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-sm font-medium text-ink truncate">
                            {tag.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditing(tag)}
                            disabled={isBusy}
                            aria-label={`Rename tag ${tag.name}`}
                            title="Rename tag"
                            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-[color,background-color] duration-150 ease-in-out cursor-pointer disabled:opacity-50"
                          >
                            <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTagId(null);
                              setConfirmDeleteTag(tag);
                            }}
                            disabled={isBusy}
                            aria-label={`Delete tag ${tag.name}`}
                            title="Delete tag"
                            className="p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-[color,background-color] duration-150 ease-in-out cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="secondary" onClick={onClose} disabled={isBusy}>
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
}
