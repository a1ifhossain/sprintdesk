import type { components } from './schema'

export type Session = components['schemas']['Session']

/** An unsuccessful response, with DRF's field errors flattened for display. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    body: unknown,
  ) {
    super(describe(body) || `The server returned an error (${status}).`)
  }
}

function describe(body: unknown): string {
  if (typeof body === 'string') return body
  if (Array.isArray(body)) return body.map(describe).filter(Boolean).join(' ')
  if (body && typeof body === 'object') return describe(Object.values(body))
  return ''
}

// The access token lives only in memory. Scripts injected into the page cannot find it in
// storage, and a reload gets a new one through the HttpOnly refresh cookie.
let accessToken: string | null = null
let refreshing: Promise<Session | null> | null = null
let onSignedOut: () => void = () => {}

export function setSession(session: Session | null) {
  accessToken = session?.access ?? null
}

export function whenSignedOut(callback: () => void) {
  onSignedOut = callback
}

function send(path: string, method: string, body?: unknown) {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  return fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

/**
 * Refresh tokens work once, so parallel refreshes would sign the user out. Requests in this
 * tab share one promise, and the Web Lock makes other tabs wait for the rotated cookie.
 */
export function refreshSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    const run = async () => {
      const response = await send('/auth/refresh/', 'POST')
      if (response.status >= 500) throw new ApiError(response.status, null)
      return response.status === 200 ? ((await response.json()) as Session) : null
    }
    const session = navigator.locks
      ? await navigator.locks.request('sprintdesk-refresh', run)
      : await run()
    setSession(session)
    return session
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response = await send(path, method, body)
  if (response.status === 401 && accessToken) {
    if (await refreshSession()) response = await send(path, method, body)
    else onSignedOut()
  }
  if (response.status === 204) return undefined as T
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(response.status, data)
  return data as T
}
