import Modal from './Modal'
import Button from './Button'

interface Props {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'default' | 'danger'
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Vahvista',
  cancelLabel = 'Peruuta',
  variant = 'default',
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <p className="text-body text-ink-2">{message}</p>
      <div className="mt-5 flex gap-2">
        {/* Dialog buttons keep the full 44 px target on every pointer type. */}
        <Button variant="ghost" onClick={onCancel} className="flex-1 lg:pointer-fine:min-h-11">
          {cancelLabel}
        </Button>
        <Button
          variant={variant === 'danger' ? 'danger' : 'primary'}
          onClick={onConfirm}
          className="flex-1 lg:pointer-fine:min-h-11"
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
