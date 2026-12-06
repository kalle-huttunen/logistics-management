import * as Sentry from '@sentry/react'

// Initialise Sentry only when a DSN is provided — keeps local dev quiet and
// preview deploys opt-in. `VITE_SENTRY_DSN` is baked into the client bundle
// (that is how Sentry DSNs are meant to be deployed; they are a public
// identifier, not a secret).
export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined
  if (!dsn) return

  const environment =
    (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) ??
    (import.meta.env.MODE ?? 'production')

  const release = import.meta.env.VITE_APP_VERSION as string | undefined

  Sentry.init({
    dsn,
    environment,
    release,
    // Sample all errors; rein in performance traces by default so the free
    // tier is not drained by the admin Kanban page polling.
    tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    integrations: [Sentry.browserTracingIntegration()],
    // Strip the user's Supabase anon key query param if it ever shows up in a URL.
    beforeSend(event) {
      const url = event.request?.url
      if (url && url.includes('apikey=')) {
        event.request!.url = url.replace(/apikey=[^&]+/g, 'apikey=[Filtered]')
      }
      return event
    },
  })
}

export { Sentry }
