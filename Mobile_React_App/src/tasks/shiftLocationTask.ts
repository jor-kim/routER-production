import * as Location from 'expo-location'
import * as TaskManager from 'expo-task-manager'
import { bgPingLog } from '../lib/bgPingLog'
import { dlog } from '../lib/debugLog'
import { persistedAuthFetch } from '../lib/persistedAuthFetch'
import {
  loadLocationMeta,
  saveLocationMeta,
} from '../lib/routingPersistence'
import { tryRecordArrivalFromGeofence } from '../lib/shiftGeofenceArrival'
import { loadShiftSession } from '../lib/shiftSession'
import { SHIFT_LOCATION_TASK } from './taskNames'

export { SHIFT_LOCATION_TASK }

const TELEMETRY_MS = 30_000

TaskManager.defineTask(SHIFT_LOCATION_TASK, async ({ data, error }) => {
  bgPingLog('task:invoke', {})
  if (error) {
    const msg = (error as unknown as { message?: string })?.message ?? String(error)
    dlog('shiftTask:error', msg)
    bgPingLog('task:error', { message: msg })
    return
  }
  const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations
  const loc = locations?.[0]
  if (!loc) {
    dlog('shiftTask:noLocation')
    bgPingLog('task:noLocation', {})
    return
  }

  const lat = loc.coords.latitude
  const lng = loc.coords.longitude
  const now = Date.now()
  dlog('shiftTask:loc', { lat, lng, ts: now })
  bgPingLog('task:locationFix', {
    lat,
    lng,
    ts: loc.timestamp,
    mocked: loc.mocked === true,
  })

  const shift = await loadShiftSession()
  if (!shift) {
    dlog('shiftTask:noShiftSession')
    bgPingLog('task:noShiftSession', {})
    return
  }
  dlog('shiftTask:shift', { shiftId: shift.shiftId, ambulanceId: shift.ambulanceId })
  bgPingLog('task:shiftOk', { shiftId: shift.shiftId })

  let meta = await loadLocationMeta()
  meta = { ...meta, lastLat: lat, lastLng: lng }

  if (meta.lastTelemetryAt == null || now - meta.lastTelemetryAt >= TELEMETRY_MS) {
    try {
      dlog('shiftTask:telemetry:try', { lastTelemetryAt: meta.lastTelemetryAt })
      bgPingLog('telemetry:postAttempt', { lastTelemetryAt: meta.lastTelemetryAt })
      const res = await persistedAuthFetch('/ambulances/self/telemetry', {
        method: 'POST',
        body: JSON.stringify({ lat, lng }),
      })
      if (res.ok) {
        meta.lastTelemetryAt = now
        dlog('shiftTask:telemetry:ok')
        bgPingLog('telemetry:ok', { status: res.status })
      } else {
        dlog('shiftTask:telemetry:badStatus', res.status)
        bgPingLog('telemetry:badStatus', { status: res.status })
      }
    } catch {
      // ignore network errors in background
      dlog('shiftTask:telemetry:networkError')
      bgPingLog('telemetry:networkError', {})
    }
  } else {
    bgPingLog('telemetry:skippedThrottle', {
      lastTelemetryAt: meta.lastTelemetryAt,
      elapsedMs: now - (meta.lastTelemetryAt ?? 0),
    })
  }

  dlog('shiftTask:geofence:check')
  const metaBeforeGeofence = { ...meta }
  meta = await tryRecordArrivalFromGeofence(lat, lng, now, meta)
  bgPingLog('geofence:afterCheck', {
    lastGeofenceCheckAtChanged: meta.lastGeofenceCheckAt !== metaBeforeGeofence.lastGeofenceCheckAt,
  })

  await saveLocationMeta(meta)
  dlog('shiftTask:done', meta)
  bgPingLog('task:done', {})
})
