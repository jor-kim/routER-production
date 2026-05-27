import { GeofencingEventType } from 'expo-location'
import * as TaskManager from 'expo-task-manager'
import { dlog } from '../lib/debugLog'
import { recordArrivalAtHospitalIfActiveRoute } from '../lib/shiftGeofenceArrival'
import { SHIFT_GEOFENCE_TASK } from './taskNames'

TaskManager.defineTask(SHIFT_GEOFENCE_TASK, async ({ data, error }) => {
  if (error) {
    dlog('geofenceTask:error', (error as unknown as { message?: string })?.message ?? String(error))
    return
  }
  const payload = data as {
    eventType?: number
    region?: { identifier?: string; latitude?: number; longitude?: number; radius?: number }
  }
  const eventType = payload?.eventType
  const region = payload?.region
  if (eventType !== GeofencingEventType.Enter) {
    dlog('geofenceTask:skipEvent', { eventType })
    return
  }
  const id = region?.identifier
  if (!id || !id.startsWith('hosp-')) {
    dlog('geofenceTask:badRegionId', { id })
    return
  }
  const hospitalId = id.slice('hosp-'.length)
  const recorded = await recordArrivalAtHospitalIfActiveRoute(hospitalId)
  dlog('geofenceTask:enter', { hospitalId, recorded })
})
