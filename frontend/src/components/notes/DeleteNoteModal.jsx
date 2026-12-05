import Button from '../ui/Button';
import Modal from '../ui/Modal';

export default function DeleteNoteModal({
  isOpen,
  noteTitle,
  isDeleting = false,
  onCancel,
  onConfirm,
}) {
  const displayTitle = noteTitle?.trim() || 'Untitled note';

  return (
    <Modal
      isOpen={isOpen}
      onClose={isDeleting ? undefined : onCancel}
      title={`Delete '${displayTitle}'?`}
      description="This action is permanent and cannot be undone. This note will be removed from your account."
      footer={
        <>
          <Button
            variant="secondary"
            onClick={onCancel}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={onConfirm}
            loading={isDeleting}
          >
            Delete note
          </Button>
        </>
      }
    />
  );
}
