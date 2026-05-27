import { API_BASE_URL } from '../config/api'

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
