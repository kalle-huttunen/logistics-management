import { Component, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Sentry } from '@/lib/sentry'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
  eventId: string | null
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, eventId: null }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    const eventId = Sentry.captureException(error, {
      contexts: info.componentStack
        ? { react: { componentStack: info.componentStack } }
        : undefined,
    })
    this.setState({ eventId })
  }

  reset = () => {
    this.setState({ error: null, eventId: null })
  }

  reload = () => {
    window.location.reload()
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="flex min-h-dvh items-center justify-center bg-canvas px-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-danger/25 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-danger-bg">
              <AlertTriangle size={22} className="text-danger" />
            </div>
            <h1 className="text-lg font-semibold text-ink">Jokin meni pieleen</h1>
          </div>
          <p className="mb-4 text-sm text-ink-2">
            Pahoittelut häiriöstä. Virhe on kirjattu talteen. Voit yrittää jatkaa
            tai ladata sivun uudelleen.
          </p>
          {this.state.eventId && (
            <p className="mb-4 font-mono text-xs text-ink-3">
              ID: {this.state.eventId}
            </p>
          )}
          <div className="flex gap-2">
            <button
              onClick={this.reset}
              className="flex-1 rounded-lg border border-canvas-border px-4 py-2 text-sm font-medium text-ink-2 hover:bg-canvas"
            >
              Yritä uudelleen
            </button>
            <button
              onClick={this.reload}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-brand-800 px-4 py-2 text-sm font-medium text-white hover:bg-brand-900"
            >
              <RotateCcw size={16} />
              Lataa sivu
            </button>
          </div>
        </div>
      </div>
    )
  }
}
