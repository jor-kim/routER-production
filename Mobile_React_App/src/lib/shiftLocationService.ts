import * as Location from 'expo-location'
import { bgPingLog } from './bgPingLog'
import { persistedAuthFetch } from './persistedAuthFetch'
import { loadLocationMeta, saveLocationMeta } from './routingPersistence'
import { tryRecordArrivalFromGeofence } from './shiftGeofenceArrival'
import { SHIFT_LOCATION_TASK } from '../tasks/taskNames'

export type StartShiftLocationResult = {
  ok: boolean
  foregroundGranted: boolean
  backgroundGranted: boolean
  foregroundFallback: boolean
}

const TELEMETRY_MS = 30_000
let foregroundSub: Location.LocationSubscription | null = null
let lastForegroundTelemetryAt: number | null = null

async function stopForegroundFallbackTracking(): Promise<void> {
  if (foregroundSub) {
    foregroundSub.remove()
    foregroundSub = null
  }
}

async function startForegroundFallbackTracking(): Promise<void> {
  await stopForegroundFallbackTracking()
  bgPingLog('foregroundFallback:watchStart', { timeInterval: TELEMETRY_MS })
  foregroundSub = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: TELEMETRY_MS,
      distanceInterval: 0,
    },
    (loc) => {
      const now = Date.now()
      const lat = loc.coords.latitude
      const lng = loc.coords.longitude
      bgPingLog('foregroundFallback:fix', { lat, lng, ts: loc.timestamp })
      void (async () => {
        let meta = await loadLocationMeta()
        meta = { ...meta, lastLat: lat, lastLng: lng }
        meta = await tryRecordArrivalFromGeofence(lat, lng, now, meta)
        await saveLocationMeta(meta)

        if (lastForegroundTelemetryAt != null && now - lastForegroundTelemetryAt < TELEMETRY_MS) {
          bgPingLog('foregroundFallback:telemetrySkipped', { elapsedMs: now - lastForegroundTelemetryAt })
          return
        }
        lastForegroundTelemetryAt = now
        bgPingLog('foregroundFallback:telemetryPost', {})
        await persistedAuthFetch('/ambulances/self/telemetry', {
          method: 'POST',
          body: JSON.stringify({ lat, lng }),
        }).catch(() => {
          // ignore foreground telemetry network errors
        })
      })().catch(() => {
        // ignore
      })
    },
  )
}

export async function startShiftLocationTracking(): Promise<StartShiftLocationResult> {
  const fg = await Location.requestForegroundPermissionsAsync()
  bgPingLog('start:foregroundPerm', { status: fg.status })
  if (fg.status !== 'granted') {
    await stopForegroundFallbackTracking()
    return { ok: false, foregroundGranted: false, backgroundGranted: false, foregroundFallback: false }
  }

  try {
    const bg = await Location.requestBackgroundPermissionsAsync()
    bgPingLog('start:backgroundPerm', { status: bg.status })

    const started = await Location.hasStartedLocationUpdatesAsync(SHIFT_LOCATION_TASK)
    if (started) {
      bgPingLog('start:stoppingExistingUpdates', {})
      await Location.stopLocationUpdatesAsync(SHIFT_LOCATION_TASK)
    }

    bgPingLog('startLocationUpdatesAsync:before', {
      timeInterval: 30_000,
      distanceInterval: 0,
    })
    await Location.startLocationUpdatesAsync(SHIFT_LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 30_000,
      distanceInterval: 0,
      deferredUpdatesInterval: 0,
      deferredUpdatesDistance: 0,
      foregroundService: {
        notificationTitle: 'Shift active',
        notificationBody: 'routER is using your location for routing and telemetry.',
        killServiceOnDestroy: false,
      },
      showsBackgroundLocationIndicator: true,
    })
    bgPingLog('startLocationUpdatesAsync:ok', {
      foregroundGranted: true,
      backgroundGranted: bg.status === 'granted',
    })
    await stopForegroundFallbackTracking()
    return {
      ok: true,
      foregroundGranted: true,
      backgroundGranted: bg.status === 'granted',
      foregroundFallback: false,
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    bgPingLog('startLocationUpdatesAsync:catch', { message })
    // Expo Go can throw for background task APIs; keep the shift running with
    // foreground-only tracking so telemetry still flows while app is open.
    await startForegroundFallbackTracking()
    return {
      ok: true,
      foregroundGranted: true,
      backgroundGranted: false,
      foregroundFallback: true,
    }
  }
}

export async function stopShiftLocationTracking(): Promise<void> {
  bgPingLog('stop:begin', {})
  await stopForegroundFallbackTracking()
  const started = await Location.hasStartedLocationUpdatesAsync(SHIFT_LOCATION_TASK)
  if (started) {
    await Location.stopLocationUpdatesAsync(SHIFT_LOCATION_TASK)
    bgPingLog('stop:locationUpdatesStopped', {})
  } else {
    bgPingLog('stop:locationUpdatesAlreadyOff', {})
  }
}
