import * as Location from 'expo-location'
import { findCachedHospital, loadHospitalSnapshot } from './hospitalSnapshot'
import { haversineMeters } from './geo'
import { dlog } from './debugLog'
import { persistedAuthFetch } from './persistedAuthFetch'
import type { LocationMeta } from './routingPersistence'
import {
  loadLocationMeta,
  loadRoutingState,
  saveLocationMeta,
  saveRoutingState,
} from './routingPersistence'
import { loadShiftSession } from './shiftSession'
import { scheduleDropOffPrompt } from './shiftNotifications'
import { SHIFT_GEOFENCE_TASK } from '../tasks/taskNames'

const GEOFENCE_CHECK_MS = 5_000

/** Always-on (not gated by `dlog`) so refresh + forced geofence is visible in Metro / logcat. */
function logPullRefreshGeofence(payload: Record<string, unknown>): void {
  console.log('[routER:geofence:pullRefresh]', JSON.stringify(payload))
}

export type TryGeofenceOptions = {
  /** When true, bypass the 5s `lastGeofenceCheckAt` throttle (e.g. pull-to-refresh). */
  force?: boolean
}

/**
 * If the user is navigating to `expectedHospitalId` and arrival is not yet recorded, record arrival via API.
 * Used from haversine geofence checks and from OS geofencing enter events.
 */
export async function recordArrivalAtHospitalIfActiveRoute(expectedHospitalId: string): Promise<boolean> {
  const routing = await loadRoutingState()
  if (!routing.routeId || !routing.navigatingToHospitalId || routing.arrivalRecorded) {
    return false
  }
  if (routing.navigatingToHospitalId !== expectedHospitalId) {
    return false
  }

  const arrivalLocalEpochMs = Date.now()
  try {
    dlog('geofence:arrived:putTry', { routeId: routing.routeId })
    const put = await persistedAuthFetch(`/routes/${routing.routeId}`, {
      method: 'PUT',
      body: JSON.stringify({ endTravelTime: new Date().toISOString() }),
    })
    if (put.ok) {
      dlog('geofence:arrived:putOk')
      await saveRoutingState({
        ...routing,
        arrivalRecorded: true,
        arrivalLocalEpochMs,
      })
      await scheduleDropOffPrompt(routing.routeId)
      dlog('geofence:arrived:stateSavedAndNotified', { arrivalLocalEpochMs })
      try {
        await Location.stopGeofencingAsync(SHIFT_GEOFENCE_TASK)
      } catch {
        // ignore
      }
      return true
    }
    dlog('geofence:arrived:putBadStatus', put.status)
  } catch {
    dlog('geofence:arrived:putNetworkError')
  }
  return false
}

/**
 * Throttled hospital geofence + arrival PUT. Used from the background location task and from
 * foreground-only fallback so arrival still records when background updates are throttled (Expo Go)
 * or the app is open without the task firing.
 */
export async function tryRecordArrivalFromGeofence(
  lat: number,
  lng: number,
  now: number,
  meta: LocationMeta,
  options?: TryGeofenceOptions,
): Promise<LocationMeta> {
  const shift = await loadShiftSession()
  if (!shift) {
    dlog('geofence:noShiftSession')
    return meta
  }

  const routing = await loadRoutingState()
  const geofenceDue =
    options?.force === true ||
    meta.lastGeofenceCheckAt == null ||
    now - meta.lastGeofenceCheckAt >= GEOFENCE_CHECK_MS

  if (!(geofenceDue && routing.routeId && routing.navigatingToHospitalId && !routing.arrivalRecorded)) {
    dlog('geofence:skip', {
      geofenceDue,
      force: options?.force === true,
      routeId: routing.routeId,
      navigatingToHospitalId: routing.navigatingToHospitalId,
      arrivalRecorded: routing.arrivalRecorded,
    })
    return meta
  }

  dlog('geofence:due', {
    routeId: routing.routeId,
    navigatingToHospitalId: routing.navigatingToHospitalId,
    lastGeofenceCheckAt: meta.lastGeofenceCheckAt,
    force: options?.force === true,
  })
  const nextMeta: LocationMeta = { ...meta, lastGeofenceCheckAt: now, lastLat: lat, lastLng: lng }
  const snap = await loadHospitalSnapshot()
  const hospital = findCachedHospital(snap, routing.navigatingToHospitalId)
  if (hospital) {
    const d = haversineMeters(lat, lng, hospital.lat, hospital.lng)
    dlog('geofence:distance', {
      hospitalId: hospital.id,
      meters: Math.round(d),
      radiusMeters: hospital.geofenceRadiusMeters,
    })
    if (d <= hospital.geofenceRadiusMeters) {
      await recordArrivalAtHospitalIfActiveRoute(hospital.id)
    } else {
      dlog('geofence:notArrived')
    }
  } else {
    dlog('geofence:noHospitalInSnapshot', { navigatingToHospitalId: routing.navigatingToHospitalId })
  }
  return nextMeta
}

export type ForcedGeofenceRefreshResult = 'no_op' | 'recorded' | 'still_outside' | 'location_error'

/**
 * Pull-to-refresh: fresh GPS + forced geofence evaluation (bypasses throttle).
 */
export async function runForcedGeofenceCheckFromPullRefresh(): Promise<ForcedGeofenceRefreshResult> {
  const routing = await loadRoutingState()
  if (!routing.routeId || !routing.navigatingToHospitalId || routing.arrivalRecorded) {
    let reason: string
    if (!routing.routeId) reason = 'no_active_route'
    else if (!routing.navigatingToHospitalId) reason = 'no_destination_hospital'
    else reason = 'arrival_already_recorded'
    logPullRefreshGeofence({
      phase: 'skip',
      reason,
      note: 'tryRecordArrivalFromGeofence(force:true) is not called unless you are en route with a destination and arrival not yet recorded.',
    })
    return 'no_op'
  }

  let lat: number
  let lng: number
  try {
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    })
    lat = pos.coords.latitude
    lng = pos.coords.longitude
  } catch {
    logPullRefreshGeofence({ phase: 'error', result: 'location_error' })
    return 'location_error'
  }

  logPullRefreshGeofence({
    phase: 'force_check',
    force: true,
    routeId: routing.routeId,
    navigatingToHospitalId: routing.navigatingToHospitalId,
    lat,
    lng,
    note: 'Calling tryRecordArrivalFromGeofence(..., { force: true }) to bypass the 5s throttle.',
  })

  const before = (await loadRoutingState()).arrivalRecorded
  let meta = await loadLocationMeta()
  meta = await tryRecordArrivalFromGeofence(lat, lng, Date.now(), meta, { force: true })
  await saveLocationMeta(meta)

  const after = (await loadRoutingState()).arrivalRecorded
  if (after && !before) {
    logPullRefreshGeofence({ phase: 'done', result: 'recorded', forceWasTrue: true })
    return 'recorded'
  }

  const snap = await loadHospitalSnapshot()
  const hospital = findCachedHospital(snap, routing.navigatingToHospitalId)
  if (hospital) {
    const d = haversineMeters(lat, lng, hospital.lat, hospital.lng)
    if (d > hospital.geofenceRadiusMeters) {
      logPullRefreshGeofence({
        phase: 'done',
        result: 'still_outside',
        forceWasTrue: true,
        distanceMeters: Math.round(d),
        radiusMeters: hospital.geofenceRadiusMeters,
      })
      return 'still_outside'
    }
  }
  logPullRefreshGeofence({
    phase: 'done',
    result: 'no_op',
    forceWasTrue: true,
    note: 'Inside radius or hospital snapshot missing, but arrival API did not flip state.',
  })
  return 'no_op'
}
