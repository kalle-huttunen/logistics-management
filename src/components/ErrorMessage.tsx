import { AlertTriangle } from 'lucide-react'

interface Props {
  message: string
  onRetry?: () => void
}

export default function ErrorMessage({ message, onRetry }: Props) {
  return (
    <div className="rounded-lg border border-danger/25 bg-danger-bg p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle size={20} className="mt-0.5 shrink-0 text-danger" />
        <div className="flex-1">
          <p className="text-sm text-danger">{message}</p>
          {onRetry && (
            <button
              onClick={onRetry}
              className="mt-2 text-sm font-medium text-danger hover:underline"
            >
              Yritä uudelleen
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
