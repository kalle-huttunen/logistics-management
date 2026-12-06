import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ToastContext, type ToastOptions } from './use-toast'

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastOptions | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setToast(null)
  }, [])

  const showToast = useCallback(
    (opts: ToastOptions) => {
      if (timerRef.current) clearTimeout(timerRef.current)
      setToast(opts)
      const duration = opts.duration ?? 8000
      timerRef.current = setTimeout(() => {
        setToast(null)
        timerRef.current = null
      }, duration)
    },
    []
  )

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  async function handleAction() {
    if (!toast?.action) return
    const fn = toast.action.onClick
    dismiss()
    await fn()
  }

  return (
    <ToastContext.Provider value={{ showToast, dismiss }}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex justify-center px-4 sm:bottom-6"
        >
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg">
            <span className="flex-1">{toast.message}</span>
            {toast.action && (
              <button
                onClick={handleAction}
                className="min-h-11 shrink-0 rounded-md px-3 py-1 text-sm font-semibold text-brand-200 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {toast.action.label}
              </button>
            )}
            <button
              onClick={dismiss}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-base text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              aria-label="Sulje"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  )
}
