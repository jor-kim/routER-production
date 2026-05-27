const FALLBACK_API_BASE_URL = 'https://v40wuadvd4.execute-api.us-east-1.amazonaws.com/prod'

export const API_BASE_URL =
  (
    import.meta.env.DEV
      ? '/api'
      : (import.meta.env.VITE_API_URL ?? FALLBACK_API_BASE_URL)
  ).replace(/\/+$/, '')

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })
}

export async function parseResponseOrThrow<T>(response: Response): Promise<T> {
  const bodyText = await response.text()
  const data = bodyText ? (JSON.parse(bodyText) as T & { error?: string; message?: string }) : ({} as T)

  if (!response.ok) {
    const msg =
      (data as { error?: string; message?: string }).error ??
      (data as { error?: string; message?: string }).message ??
      `Request failed (${response.status})`
    throw new Error(msg)
  }

  return data
}
