import AsyncStorage from '@react-native-async-storage/async-storage'

/** Must match [AuthContext](context/AuthContext.tsx) STORAGE_KEY */
export const AUTH_SESSION_STORAGE_KEY = 'router-mobile-auth-session'

export const SHIFT_SESSION_KEY = 'router-shift-session'

export type ShiftSession = {
  shiftId: string
  ambulanceId: string
  startedAt: string
}

export async function loadShiftSession(): Promise<ShiftSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SHIFT_SESSION_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as ShiftSession
    if (!p?.shiftId || !p?.ambulanceId) return null
    return p
  } catch {
    return null
  }
}

export async function saveShiftSession(session: ShiftSession): Promise<void> {
  await AsyncStorage.setItem(SHIFT_SESSION_KEY, JSON.stringify(session))
}

export async function clearShiftSession(): Promise<void> {
  await AsyncStorage.removeItem(SHIFT_SESSION_KEY)
}
