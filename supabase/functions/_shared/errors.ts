// Error reporting for Edge Functions.
//
// - Always writes a structured JSON line to stderr so Supabase's log explorer
//   can alert on `level = error` and `fn = <name>`. Set up the alert there:
//     level = 'error' AND fn = 'notify-welcome'   (etc.)
//
// - If SENTRY_DSN is set, also posts a minimal event to Sentry's envelope
//   endpoint. The DSN format is https://<publicKey>@<host>/<projectId>.
//
// Usage:
//   import { serveWithErrors } from "../_shared/errors.ts"
//   serveWithErrors('notify-welcome', async (req) => { ... })

import "jsr:@supabase/functions-js/edge-runtime.d.ts"

interface ParsedDsn {
  host: string
  projectId: string
  publicKey: string
}

function parseDsn(dsn: string): ParsedDsn | null {
  try {
    const url = new URL(dsn)
    const projectId = url.pathname.replace(/^\//, '')
    if (!projectId || !url.username) return null
    return { host: url.host, projectId, publicKey: url.username }
  } catch {
    return null
  }
}

// Parse Sentry DSN once at module load — the value is set via Supabase secret
// and does not change at runtime.
const SENTRY_DSN: ParsedDsn | null = (() => {
  const raw = Deno.env.get('SENTRY_DSN')
  return raw ? parseDsn(raw) : null
})()

// Structured logging helpers — one JSON line per call to stderr, the format
// the Supabase log explorer indexes. Use these instead of free-form
// console.error('Some prefix:', err) so log alerts can match on `level` and `fn`.
export function logError(
  fn: string,
  msg: string,
  extra?: Record<string, unknown>,
): void {
  console.error(JSON.stringify({
    level: 'error',
    fn,
    msg,
    ts: new Date().toISOString(),
    ...extra,
  }))
}

export function logWarn(
  fn: string,
  msg: string,
  extra?: Record<string, unknown>,
): void {
  console.error(JSON.stringify({
    level: 'warn',
    fn,
    msg,
    ts: new Date().toISOString(),
    ...extra,
  }))
}

function makeEventId(): string {
  const hex = (n: number) => n.toString(16).padStart(2, '0')
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, hex).join('')
}

async function reportToSentry(
  dsn: ParsedDsn,
  fn: string,
  err: unknown,
  req: Request,
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err)
  const stack = err instanceof Error ? err.stack : undefined

  const event = {
    event_id: makeEventId(),
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    logger: fn,
    server_name: fn,
    tags: { fn, method: req.method },
    request: { url: req.url, method: req.method },
    exception: {
      values: [
        {
          type: err instanceof Error ? err.name : 'Error',
          value: message,
          stacktrace: stack ? { frames: parseStack(stack) } : undefined,
        },
      ],
    },
  }

  const envelope =
    JSON.stringify({ event_id: event.event_id, sent_at: event.timestamp }) +
    '\n' +
    JSON.stringify({ type: 'event' }) +
    '\n' +
    JSON.stringify(event) +
    '\n'

  const url = `https://${dsn.host}/api/${dsn.projectId}/envelope/?sentry_key=${dsn.publicKey}`

  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'User-Agent': `logistics-edge/${fn}`,
      },
      body: envelope,
    })
  } catch (sendErr) {
    // Never let Sentry reporting bring the function down.
    logWarn(fn, 'sentry send failed', { err: String(sendErr) })
  }
}

function parseStack(stack: string) {
  // Very small parser — converts "at funcName (file:1:2)" lines into Sentry
  // frame objects. Good enough for a first look in the Sentry UI.
  return stack
    .split('\n')
    .slice(1)
    .map((line) => {
      const match = line.match(/at\s+(?:(.*?)\s+\()?(.+?):(\d+):(\d+)\)?/)
      if (!match) return null
      return {
        function: match[1] || '<anonymous>',
        filename: match[2],
        lineno: Number(match[3]),
        colno: Number(match[4]),
      }
    })
    .filter((v): v is NonNullable<typeof v> => v !== null)
}

export function serveWithErrors(
  fn: string,
  handler: (req: Request) => Response | Promise<Response>,
) {
  Deno.serve(async (req) => {
    try {
      return await handler(req)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const stack = err instanceof Error ? err.stack : undefined
      logError(fn, message, { stack, url: req.url, method: req.method })

      // Sentry POST is best-effort and must not block the 500 response or
      // bring the function down — reportToSentry already swallows its own
      // network errors, so fire-and-forget is safe here.
      if (SENTRY_DSN) {
        reportToSentry(SENTRY_DSN, fn, err, req)
      }

      return new Response(JSON.stringify({ error: 'Internal error' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  })
}
