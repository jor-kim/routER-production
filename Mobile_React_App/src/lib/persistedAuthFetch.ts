import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiFetch } from './apiClient'
import type { CognitoTokens } from './cognito'
import { refreshTokens } from './cognito'
import { AUTH_SESSION_STORAGE_KEY } from './shiftSession'
import type { User } from '../types'

type PersistedSession = {
  user: User
  tokens: CognitoTokens
}

async function readSession(): Promise<PersistedSession | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_SESSION_STORAGE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as PersistedSession
    if (!p?.tokens?.idToken || !p?.tokens?.refreshToken) return null
    return p
  } catch {
    return null
  }
}

async function writeSessionTokens(tokens: CognitoTokens): Promise<void> {
  const session = await readSession()
  if (!session) return
  await AsyncStorage.setItem(
    AUTH_SESSION_STORAGE_KEY,
    JSON.stringify({ ...session, tokens }),
  )
}

/**
 * Authenticated fetch using tokens from AsyncStorage (works in TaskManager / headless).
 * Refreshes id token on 401 and persists new tokens.
 */
export async function persistedAuthFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const session = await readSession()
  if (!session) {
    return new Response(JSON.stringify({ error: 'Not authenticated' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const send = (idToken: string) =>
    apiFetch(path, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: idToken,
      },
    })

  let response = await send(session.tokens.idToken)
  if (response.status === 401 && session.tokens.refreshToken) {
    try {
      const next = await refreshTokens(session.tokens.refreshToken)
      await writeSessionTokens(next)
      response = await send(next.idToken)
    } catch {
      return response
    }
  }
  return response
}
