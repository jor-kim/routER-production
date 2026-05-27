import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from 'react'
import { getCurrentUser, fetchAuthSession, signOut, updatePassword } from 'aws-amplify/auth'
import type { User, UserType } from '../types'
import { apiFetch, parseResponseOrThrow } from '../lib/apiClient'
import { useTheme } from '../context/ThemeContext' // Import useTheme hook

const PENDING_REG_KEY = 'router-pending-registration'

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

async function getIdToken(): Promise<string> {
  const session = await fetchAuthSession()
  const token = session.tokens?.idToken?.toString()
  if (!token) throw new Error('No valid session')
  return token
}

interface AuthContextValue {
  user: User | null
  loading: boolean
  isAuthenticated: boolean
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  loadProfile: () => Promise<boolean>
  completeRegistration: (key: string, name: string) => Promise<void>
  changePassword: (oldPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const { theme } = useTheme() // Get the current theme

  const authFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    const idToken = await getIdToken()
    return apiFetch(path, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: idToken,
      },
    })
  }, [])

  const loadProfile = useCallback(async (): Promise<boolean> => {
    try {
      const response = await authFetch('/auth/me')
      const me = await parseResponseOrThrow<ApiUser>(response)
      setUser(toAppUser(me))
      return true
    } catch (err) {
      setUser(null)
      // Provide more context about why profile loading failed
      const errorMsg = err instanceof Error ? err.message : ''
      if (errorMsg.toLowerCase().includes('not found') || errorMsg.toLowerCase().includes('not registered')) {
        console.warn('User profile not found in database - user may need to complete registration')
      }
      return false
    }
  }, [authFetch])

  const completeRegistration = useCallback(
    async (key: string, name: string) => {
      const registerResp = await authFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ key, name }),
      })
      await parseResponseOrThrow(registerResp)

      const meResp = await authFetch('/auth/me')
      const me = await parseResponseOrThrow<ApiUser>(meResp)
      setUser(toAppUser(me))
      localStorage.removeItem(PENDING_REG_KEY)
    },
    [authFetch],
  )

  const changePassword = useCallback(async (oldPassword: string, newPassword: string) => {
    try {
      await updatePassword({ oldPassword, newPassword })
      return { ok: true }
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to change password',
      }
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await signOut()
    } catch {
      // ignore signOut errors
    }
    setUser(null)
    localStorage.removeItem(PENDING_REG_KEY)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        await getCurrentUser()
        const idToken = await getIdToken()
        const response = await apiFetch('/auth/me', {
          headers: { Authorization: idToken },
        })
        const me = await parseResponseOrThrow<ApiUser>(response)
        if (!cancelled) setUser(toAppUser(me))
      } catch {
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const value: AuthContextValue = {
    user,
    loading,
    isAuthenticated: !!user,
    authFetch,
    loadProfile,
    completeRegistration,
    changePassword,
    logout,
  }

  if (loading) {
    const bgColorClass = theme === 'dark' ? 'bg-ems-dark' : 'bg-white'
    return (
      <div className={`min-h-screen flex items-center justify-center ${bgColorClass}`}>
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-ems-red border-t-transparent" />
      </div>
    )
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
