import { createContext, useContext } from 'react'

export interface ToastAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface ToastOptions {
  message: string
  action?: ToastAction
  duration?: number // ms, default 8000
}

export interface ToastContextValue {
  showToast: (opts: ToastOptions) => void
  dismiss: () => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return ctx
}
