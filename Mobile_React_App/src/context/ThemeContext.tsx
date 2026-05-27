import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { useColorScheme } from 'react-native'
import type { ThemeName } from '../theme/colors'

const STORAGE_KEY = 'ems-ui-theme'

export type ThemePreference = ThemeName | 'system'

type ThemeContextValue = {
  theme: ThemeName
  themePreference: ThemePreference
  setTheme: (t: ThemeName) => void
  setThemePreference: (t: ThemePreference) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

async function readStoredThemePreference(): Promise<ThemePreference> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    /* ignore */
  }
  return 'dark'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemTheme = useColorScheme() === 'light' ? 'light' : 'dark'
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>('dark')
  const theme: ThemeName = themePreference === 'system' ? systemTheme : themePreference

  useEffect(() => {
    let cancelled = false
    readStoredThemePreference().then((t) => {
      if (!cancelled) setThemePreferenceState(t)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    AsyncStorage.setItem(STORAGE_KEY, themePreference).catch(() => {})
  }, [themePreference])

  const setTheme = useCallback((next: ThemeName) => setThemePreferenceState(next), [])
  const setThemePreference = useCallback((next: ThemePreference) => setThemePreferenceState(next), [])
  const toggleTheme = useCallback(
    () =>
      setThemePreferenceState((t) => {
        const current = t === 'system' ? systemTheme : t
        return current === 'dark' ? 'light' : 'dark'
      }),
    [systemTheme],
  )

  const value: ThemeContextValue = { theme, themePreference, setTheme, setThemePreference, toggleTheme }

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}

