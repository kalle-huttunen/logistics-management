import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

type Size = 'sm' | 'md' | 'default' | 'lg' | 'xl'

const SIZE_CLASS: Record<Size, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  // 560px: default modal width
  default: 'max-w-[560px]',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
}

interface Props {
  open: boolean
  onClose: () => void
  title?: ReactNode
  titleId?: string
  size?: Size
  children: ReactNode
  closeOnBackdrop?: boolean
  /** Opt out of default card padding & background for custom layouts. */
  bare?: boolean
  /** Additional classes applied to the dialog container. */
  className?: string
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

export default function Modal({
  open,
  onClose,
  title,
  titleId: titleIdProp,
  size = 'sm',
  children,
  closeOnBackdrop = true,
  bare = false,
  className,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const previouslyFocused = useRef<HTMLElement | null>(null)
  const autoId = useId()
  const titleId = titleIdProp ?? `modal-title-${autoId}`

  useEffect(() => {
    if (!open) return
    previouslyFocused.current = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    if (dialog) {
      const first = dialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
      ;(first ?? dialog).focus()
    }
    const { body } = document
    const prevOverflow = body.style.overflow
    body.style.overflow = 'hidden'
    return () => {
      body.style.overflow = prevOverflow
      previouslyFocused.current?.focus?.()
    }
  }, [open])

  const handleKey = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key !== 'Tab') return
      const dialog = dialogRef.current
      if (!dialog) return
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => !el.hasAttribute('disabled'))
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement as HTMLElement | null
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    },
    [onClose]
  )

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKey}
        className={
          bare
            ? `w-full ${SIZE_CLASS[size]} overscroll-contain focus:outline-none ${className ?? ''}`
            : `w-full ${SIZE_CLASS[size]} overscroll-contain rounded-[var(--radius-modal)] bg-white p-5 shadow-raised focus:outline-none ${className ?? ''}`
        }
      >
        {title && !bare && (
          <h2 id={titleId} className="mb-3 text-title font-semibold text-ink">
            {title}
          </h2>
        )}
        {children}
      </div>
    </div>
  )
}
