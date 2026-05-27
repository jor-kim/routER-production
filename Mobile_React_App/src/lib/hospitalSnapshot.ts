import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Hospital } from '../types'

export const HOSPITAL_SNAPSHOT_KEY = 'router-hospital-snapshot'

export type CachedHospital = {
  id: string
  name: string
  lat: number
  lng: number
  geofenceRadiusMeters: number
  address: string
  phone?: string
}

export type HospitalSnapshot = {
  shiftId: string
  hospitals: CachedHospital[]
  savedAt: string
}

export function hospitalToCached(h: Hospital): CachedHospital {
  return {
    id: h.id,
    name: h.name,
    lat: h.lat,
    lng: h.long,
    geofenceRadiusMeters: h.geofenceRadiusMeters ?? 200,
    address: h.address,
    phone: h.phone,
  }
}

export async function saveHospitalSnapshot(shiftId: string, hospitals: Hospital[]): Promise<void> {
  const payload: HospitalSnapshot = {
    shiftId,
    hospitals: hospitals.map(hospitalToCached),
    savedAt: new Date().toISOString(),
  }
  await AsyncStorage.setItem(HOSPITAL_SNAPSHOT_KEY, JSON.stringify(payload))
}

export async function loadHospitalSnapshot(): Promise<HospitalSnapshot | null> {
  try {
    const raw = await AsyncStorage.getItem(HOSPITAL_SNAPSHOT_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as HospitalSnapshot
    if (!p?.shiftId || !Array.isArray(p.hospitals)) return null
    return p
  } catch {
    return null
  }
}

export async function clearHospitalSnapshot(): Promise<void> {
  await AsyncStorage.removeItem(HOSPITAL_SNAPSHOT_KEY)
}

export function findCachedHospital(
  snapshot: HospitalSnapshot | null,
  hospitalId: string,
): CachedHospital | undefined {
  return snapshot?.hospitals.find((h) => h.id === hospitalId)
}
