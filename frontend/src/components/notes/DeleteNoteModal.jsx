import ConfirmDialog from '../ui/ConfirmDialog';

export default function DeleteNoteModal({
  isOpen,
  noteTitle,
  isDeleting = false,
  onCancel,
  onConfirm,
}) {
  const displayTitle = noteTitle?.trim() || 'Untitled note';

  return (
    <ConfirmDialog
      isOpen={isOpen}
      onCancel={onCancel}
      onConfirm={onConfirm}
      title={`Delete '${displayTitle}'?`}
      description="This action is permanent and cannot be undone. This note will be removed from your account."
      cancelLabel="Cancel"
      confirmLabel="Delete note"
      confirmVariant="danger"
      isConfirming={isDeleting}
    />
  );
}
