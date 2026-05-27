import AsyncStorage from '@react-native-async-storage/async-storage'
import { clearHospitalSnapshot } from './hospitalSnapshot'
import { clearSuggestionsSnapshot } from './suggestionSnapshot'

export const ROUTING_STATE_KEY = 'router-routing-state'
export const LOCATION_META_KEY = 'router-location-meta'
export const PENDING_DROPOFF_KEY = 'router-pending-dropoff'

const routingListeners = new Set<() => void>()

export function subscribeRoutingPersistence(cb: () => void): () => void {
  routingListeners.add(cb)
  return () => routingListeners.delete(cb)
}

function notifyRoutingPersistence(): void {
  routingListeners.forEach((fn) => {
    try {
      fn()
    } catch {
      // ignore subscriber errors
    }
  })
}

export type RoutingPersistenceState = {
  routeId: string | null
  navigatingToHospitalId: string | null
  arrivalRecorded: boolean
  droppedOffRecorded: boolean
  /** Wall-clock ms on device when geofence marked arrival (for drop-off delta). */
  arrivalLocalEpochMs: number | null
}

export type LocationMeta = {
  lastLat: number | null
  lastLng: number | null
  lastTelemetryAt: number | null
  lastGeofenceCheckAt: number | null
}

export type PendingDropoff = {
  routeId: string
  dropoffOffsetSeconds: number
  createdAtMs: number
}

const defaultRouting: RoutingPersistenceState = {
  routeId: null,
  navigatingToHospitalId: null,
  arrivalRecorded: false,
  droppedOffRecorded: false,
  arrivalLocalEpochMs: null,
}

const defaultMeta: LocationMeta = {
  lastLat: null,
  lastLng: null,
  lastTelemetryAt: null,
  lastGeofenceCheckAt: null,
}

export async function loadRoutingState(): Promise<RoutingPersistenceState> {
  try {
    const raw = await AsyncStorage.getItem(ROUTING_STATE_KEY)
    if (!raw) return { ...defaultRouting }
    const p = JSON.parse(raw) as Partial<RoutingPersistenceState>
    return {
      routeId: p.routeId ?? null,
      navigatingToHospitalId: p.navigatingToHospitalId ?? null,
      arrivalRecorded: !!p.arrivalRecorded,
      droppedOffRecorded: !!p.droppedOffRecorded,
      arrivalLocalEpochMs:
        typeof p.arrivalLocalEpochMs === 'number' && Number.isFinite(p.arrivalLocalEpochMs)
          ? p.arrivalLocalEpochMs
          : null,
    }
  } catch {
    return { ...defaultRouting }
  }
}

export async function saveRoutingState(state: Partial<RoutingPersistenceState>): Promise<void> {
  const prev = await loadRoutingState()
  let arrivalLocalEpochMs = prev.arrivalLocalEpochMs
  if (state.arrivalLocalEpochMs !== undefined) {
    arrivalLocalEpochMs = state.arrivalLocalEpochMs
  } else if (state.arrivalRecorded === false) {
    arrivalLocalEpochMs = null
  }
  const next: RoutingPersistenceState = {
    routeId: state.routeId !== undefined ? state.routeId : prev.routeId,
    navigatingToHospitalId:
      state.navigatingToHospitalId !== undefined ? state.navigatingToHospitalId : prev.navigatingToHospitalId,
    arrivalRecorded: state.arrivalRecorded !== undefined ? state.arrivalRecorded : prev.arrivalRecorded,
    droppedOffRecorded:
      state.droppedOffRecorded !== undefined ? state.droppedOffRecorded : prev.droppedOffRecorded,
    arrivalLocalEpochMs,
  }
  await AsyncStorage.setItem(ROUTING_STATE_KEY, JSON.stringify(next))
  notifyRoutingPersistence()
}

export async function clearRoutingState(): Promise<void> {
  await AsyncStorage.removeItem(ROUTING_STATE_KEY)
  notifyRoutingPersistence()
}

export async function loadLocationMeta(): Promise<LocationMeta> {
  try {
    const raw = await AsyncStorage.getItem(LOCATION_META_KEY)
    if (!raw) return { ...defaultMeta }
    const p = JSON.parse(raw) as LocationMeta
    return {
      lastLat: p.lastLat ?? null,
      lastLng: p.lastLng ?? null,
      lastTelemetryAt: p.lastTelemetryAt ?? null,
      lastGeofenceCheckAt: p.lastGeofenceCheckAt ?? null,
    }
  } catch {
    return { ...defaultMeta }
  }
}

export async function saveLocationMeta(meta: LocationMeta): Promise<void> {
  await AsyncStorage.setItem(LOCATION_META_KEY, JSON.stringify(meta))
}

export async function clearLocationMeta(): Promise<void> {
  await AsyncStorage.removeItem(LOCATION_META_KEY)
}

export async function loadPendingDropoff(): Promise<PendingDropoff | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_DROPOFF_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as PendingDropoff
    if (!p?.routeId || typeof p.dropoffOffsetSeconds !== 'number' || !Number.isFinite(p.createdAtMs)) {
      return null
    }
    return {
      routeId: p.routeId,
      dropoffOffsetSeconds: Math.round(p.dropoffOffsetSeconds),
      createdAtMs: p.createdAtMs,
    }
  } catch {
    return null
  }
}

export async function savePendingDropoff(p: PendingDropoff): Promise<void> {
  await AsyncStorage.setItem(PENDING_DROPOFF_KEY, JSON.stringify(p))
}

export async function clearPendingDropoff(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_DROPOFF_KEY)
}

export async function clearAllShiftRelatedStorage(): Promise<void> {
  await clearRoutingState()
  await clearLocationMeta()
  await clearHospitalSnapshot()
  await clearSuggestionsSnapshot()
  await clearPendingDropoff()
}
