// Shared Fennoa API helper for Edge Functions
// Fennoa REST API docs: https://tietopankki.fennoa.com/integraatiot

const FENNOA_BASE_URL = Deno.env.get('FENNOA_BASE_URL') ?? 'https://app.fennoa.com/api'
const FENNOA_USER = Deno.env.get('FENNOA_USER') ?? ''
const FENNOA_API_KEY = Deno.env.get('FENNOA_API_KEY') ?? ''

// 15 s budget per call — longer than any healthy Fennoa round-trip we've seen,
// short enough that a Fennoa outage does not burn the full Edge Function timeout.
const FENNOA_TIMEOUT_MS = 15000

export function getFennoaCredentials() {
  if (!FENNOA_USER || !FENNOA_API_KEY) {
    throw new Error('FENNOA_USER and FENNOA_API_KEY must be configured')
  }
  return { user: FENNOA_USER, apiKey: FENNOA_API_KEY }
}

function authHeaders(): Record<string, string> {
  const { user, apiKey } = getFennoaCredentials()
  // Fennoa uses HTTP Basic Auth: username = company identifier, password = API key
  const encoded = btoa(`${user}:${apiKey}`)
  return {
    'Authorization': `Basic ${encoded}`,
  }
}

export interface FennoaResponse {
  ok: boolean
  status: number
  data?: Record<string, unknown>
  error?: string
}

async function fennoaFetch(
  endpoint: string,
  init: RequestInit,
): Promise<FennoaResponse> {
  try {
    const res = await fetch(`${FENNOA_BASE_URL}${endpoint}`, {
      ...init,
      signal: AbortSignal.timeout(FENNOA_TIMEOUT_MS),
    })
    const text = await res.text()
    let data: Record<string, unknown> | undefined
    try {
      data = JSON.parse(text)
    } catch {
      // Response might not be JSON
    }

    if (!res.ok) {
      return { ok: false, status: res.status, error: text, data }
    }
    return { ok: true, status: res.status, data }
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'TimeoutError'
    return {
      ok: false,
      status: 0,
      error: isTimeout
        ? `Fennoa request timed out after ${FENNOA_TIMEOUT_MS} ms`
        : `Fennoa request failed: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

// POST with form data (Fennoa's preferred format for creates)
export function fennoaPostForm(
  endpoint: string,
  formData: Record<string, string>
): Promise<FennoaResponse> {
  return fennoaFetch(endpoint, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(formData).toString(),
  })
}

// POST with JSON body
export function fennoaPostJson(
  endpoint: string,
  body: Record<string, unknown>
): Promise<FennoaResponse> {
  return fennoaFetch(endpoint, {
    method: 'POST',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

// PUT with JSON body (for updates)
export function fennoaPut(
  endpoint: string,
  body: Record<string, unknown>
): Promise<FennoaResponse> {
  return fennoaFetch(endpoint, {
    method: 'PUT',
    headers: {
      ...authHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

// GET
export function fennoaGet(endpoint: string): Promise<FennoaResponse> {
  return fennoaFetch(endpoint, {
    method: 'GET',
    headers: authHeaders(),
  })
}
