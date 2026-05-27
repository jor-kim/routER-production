import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { ActivityIndicator, View } from 'react-native'
import type { User, UserType } from '../types'
import { apiFetch, parseResponseOrThrow } from '../lib/apiClient'
import {
  isCognitoConfigError,
  refreshTokens,
  signInWithPassword,
  signUpWithPassword,
  respondToNewPasswordChallenge,
  changePassword as cognitoChangePassword,
  type CognitoTokens,
  type SignInResult,
} from '../lib/cognito'

const STORAGE_KEY = 'router-mobile-auth-session'
const PENDING_REG_KEY = 'router-mobile-pending-registration'
const DRIVER_TYPE: UserType = 2

export type LoginResult =
  | { ok: true }
  | { ok: false; error: string }
  | { ok: false; challenge: 'NEW_PASSWORD_REQUIRED'; session: string; email: string }
  | { ok: false; challenge: 'USER_NOT_CONFIRMED'; email: string }

interface AuthContextValue {
  user: User | null
  login: (email: string, password: string) => Promise<LoginResult>
  logout: () => void
  signUp: (
    email: string,
    password: string,
    name: string,
    key: string,
    _type: UserType,
  ) => Promise<{ ok: boolean; error?: string; needsVerification?: boolean; email?: string }>
  completeNewPassword: (
    email: string,
    newPassword: string,
    session: string,
  ) => Promise<{ ok: boolean; error?: string }>
  changePassword: (
    oldPassword: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  isAuthenticated: boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

type PersistedSession = {
  user: User
  tokens: CognitoTokens
}

type ApiUser = {
  user_id?: string
  cognito_sub?: string
  generated_key?: string | null
  created_at?: string
  contract_id?: string | null
  hospital_id?: string | null
  name: string
  email: string
  user_type: 'admin' | 'manager' | 'driver' | 'hospital'
}

function mapUserType(type: ApiUser['user_type']): UserType {
  if (type === 'admin') return 0
  if (type === 'manager') return 1
  if (type === 'driver') return 2
  return 3
}

function toAppUser(apiUser: ApiUser): User {
  return {
    id: apiUser.user_id ?? apiUser.cognito_sub ?? `u-${apiUser.email}`,
    generatedKey: apiUser.generated_key ?? null,
    createdAt: apiUser.created_at ?? new Date().toISOString(),
    contractId: apiUser.contract_id ?? null,
    hospitalId: apiUser.hospital_id ?? null,
    name: apiUser.name,
    email: apiUser.email,
    type: mapUserType(apiUser.user_type),
  }
}

async function loadSession(): Promise<PersistedSession | null> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY)
    if (!stored) return null
    const parsed = JSON.parse(stored) as PersistedSession
    if (!parsed?.user || !parsed?.tokens?.idToken || !parsed?.tokens?.refreshToken) return null
    return parsed
  } catch {
    return null
  }
}

async function fetchProfileWithDriverGate(idToken: string): Promise<User> {
  const response = await apiFetch('/auth/me', {
    headers: { Authorization: idToken },
  })
  const me = await parseResponseOrThrow<ApiUser>(response)
  const appUser = toAppUser(me)
  if (appUser.type !== DRIVER_TYPE) {
    throw new Error('Only driver accounts can use this app.')
  }
  return appUser
}

async function finalizeRegistrationIfPending(idToken: string): Promise<void> {
  try {
    const pendingJson = await AsyncStorage.getItem(PENDING_REG_KEY)
    if (!pendingJson) return

    const { key, name } = JSON.parse(pendingJson) as { key: string; name: string }
    if (!key || !name) {
      await AsyncStorage.removeItem(PENDING_REG_KEY)
      return
    }

    const response = await apiFetch('/auth/register', {
      method: 'POST',
      headers: { Authorization: idToken },
      body: JSON.stringify({ key, name }),
    })

    // If it's already registered (e.g. session interrupted but DB write succeeded),
    // we still want to clear the pending key.
    if (response.ok || response.status === 400 || response.status === 409) {
      await AsyncStorage.removeItem(PENDING_REG_KEY).catch(() => {})
    }
  } catch (err) {
    console.error('Failed to finalize registration:', err)
    // We don't throw here; the next loadProfile will fail if registration is truly missing,
    // which is the existing behavior.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [tokens, setTokens] = useState<CognitoTokens | null>(null)
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    loadSession().then((session) => {
      setUser(session?.user ?? null)
      setTokens(session?.tokens ?? null)
      setHydrated(true)
    })
  }, [])

  useEffect(() => {
    if (!hydrated) return
    if (user && tokens) {
      const session: PersistedSession = { user, tokens }
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(session)).catch(() => {})
    } else {
      AsyncStorage.removeItem(STORAGE_KEY).catch(() => {})
    }
  }, [user, tokens, hydrated])

  const authFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      if (!tokens?.idToken) throw new Error('You are not authenticated')

      const send = (idToken: string) =>
        apiFetch(path, {
          ...init,
          headers: {
            ...(init.headers ?? {}),
            Authorization: idToken,
          },
        })

      let response = await send(tokens.idToken)
      if (response.status !== 401 || !tokens.refreshToken) return response

      const refreshed = await refreshTokens(tokens.refreshToken)
      setTokens(refreshed)
      response = await send(refreshed.idToken)
      return response
    },
    [tokens],
  )

  const login = useCallback(async (email: string, password: string): Promise<LoginResult> => {
    try {
      const result: SignInResult = await signInWithPassword(email, password)

      if (result.type === 'NEW_PASSWORD_REQUIRED') {
        return { ok: false, challenge: 'NEW_PASSWORD_REQUIRED', session: result.session, email: result.email }
      }

      const nextTokens = result.tokens
      setTokens(nextTokens)

      // Ensure user is registered in the DB if they just finished signup/verification
      await finalizeRegistrationIfPending(nextTokens.idToken)

      let appUser: User
      try {
        appUser = await fetchProfileWithDriverGate(nextTokens.idToken)
      } catch (profileErr) {
        // If profile fetch fails with "not found", user may need to complete registration
        // Check if this is a "not found" error vs other errors
        const profileMsg = profileErr instanceof Error ? profileErr.message : ''
        if (profileMsg.toLowerCase().includes('not found') || profileMsg.toLowerCase().includes('not registered')) {
          return { ok: false, error: 'Account not found. Please use an invite key to register first.' }
        }
        throw profileErr
      }
      
      setUser(appUser)
      return { ok: true }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to log in right now.'

      if (message.includes('User is not confirmed')) {
        return { ok: false, challenge: 'USER_NOT_CONFIRMED', email }
      }

      if (isCognitoConfigError(err)) {
        return { ok: false, error: message }
      }
      return { ok: false, error: message }
    }
  }, [])

  const completeNewPassword = useCallback(
    async (email: string, newPassword: string, session: string) => {
      try {
        const nextTokens = await respondToNewPasswordChallenge(email, newPassword, session)
        setTokens(nextTokens)

        // Ensure user is registered in the DB if this was part of the signup flow
        await finalizeRegistrationIfPending(nextTokens.idToken)

        const appUser = await fetchProfileWithDriverGate(nextTokens.idToken)
        setUser(appUser)
        return { ok: true }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to set new password.'
        return { ok: false, error: message }
      }
    },
    [],
  )

  const signUp = useCallback(
    async (email: string, password: string, name: string, key: string, _type: UserType) => {
      try {
        const validateResp = await apiFetch('/auth/validate-key', {
          method: 'POST',
          body: JSON.stringify({ key }),
        })
        await parseResponseOrThrow(validateResp)

        await signUpWithPassword(email, password, name)

        const signInResult = await signInWithPassword(email, password)

        if (signInResult.type !== 'SUCCESS') {
          return { ok: false, error: 'Unexpected challenge during sign-up sign-in.' }
        }

        const nextTokens = signInResult.tokens
        setTokens(nextTokens)

        const registerResp = await apiFetch('/auth/register', {
          method: 'POST',
          headers: { Authorization: nextTokens.idToken },
          body: JSON.stringify({ key, name }),
        })
        await parseResponseOrThrow(registerResp)

        const appUser = await fetchProfileWithDriverGate(nextTokens.idToken)
        setUser(appUser)
        return { ok: true }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to create account right now.'

        if (message.includes('User is not confirmed') || message.includes('UserNotConfirmedException')) {
          // Persist the registration data so we can call POST /auth/register after they verify and log in.
          await AsyncStorage.setItem(PENDING_REG_KEY, JSON.stringify({ key, name })).catch(() => {})
          return { ok: false, error: message, needsVerification: true, email }
        }

        return { ok: false, error: message }
      }
    },
    [],
  )

  const changePasswordFn = useCallback(
    async (oldPassword: string, newPassword: string) => {
      try {
        if (!tokens?.accessToken) throw new Error('You are not authenticated')
        await cognitoChangePassword(tokens.accessToken, oldPassword, newPassword)
        return { ok: true }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to change password.'
        return { ok: false, error: message }
      }
    },
    [tokens],
  )

  const logout = useCallback(() => {
    setTokens(null)
    setUser(null)
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {})
  }, [])

  const value: AuthContextValue = {
    user,
    login,
    logout,
    signUp,
    completeNewPassword,
    changePassword: changePasswordFn,
    authFetch,
    isAuthenticated: !!user,
  }

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1a1a2e' }}>
        <ActivityIndicator size="large" color="#c41e3a" />
      </View>
    )
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
