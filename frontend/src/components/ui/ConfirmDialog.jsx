import Button from './Button';
import Modal from './Modal';

/**
 * Shared confirmation dialog built on Modal for destructive and irreversible choices.
 * Locks Escape/backdrop/close actions automatically while `isConfirming` is true.
 */
export default function ConfirmDialog({
  isOpen,
  onClose,
  onCancel,
  onConfirm,
  title,
  description,
  children = null,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'danger',
  isConfirming = false,
  maxWidthClass = 'max-w-md',
}) {
  const handleDismiss = onCancel || onClose;

  return (
    <Modal
      isOpen={isOpen}
      onClose={isConfirming ? undefined : handleDismiss}
      title={title}
      description={description}
      maxWidthClass={maxWidthClass}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={handleDismiss}
            disabled={isConfirming}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={confirmVariant}
            onClick={onConfirm}
            loading={isConfirming}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
