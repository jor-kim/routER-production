import * as Location from 'expo-location'
import { findCachedHospital, loadHospitalSnapshot } from './hospitalSnapshot'
import { loadRoutingState } from './routingPersistence'
import { SHIFT_GEOFENCE_TASK } from '../tasks/taskNames'

/**
 * Registers or clears Expo OS geofencing for the active navigating hospital (Android/iOS).
 * Call when routing state or hospital snapshot may have changed.
 */
export async function syncNavigatingHospitalGeofence(): Promise<void> {
  let geofencingStarted = false
  try {
    geofencingStarted = await Location.hasStartedGeofencingAsync(SHIFT_GEOFENCE_TASK)
  } catch {
    geofencingStarted = false
  }

  const routing = await loadRoutingState()
  const shouldFence =
    Boolean(routing.routeId) &&
    Boolean(routing.navigatingToHospitalId) &&
    !routing.arrivalRecorded

  if (!shouldFence) {
    if (geofencingStarted) {
      try {
        await Location.stopGeofencingAsync(SHIFT_GEOFENCE_TASK)
      } catch {
        // ignore
      }
    }
    return
  }

  const snap = await loadHospitalSnapshot()
  const hid = routing.navigatingToHospitalId as string
  const h = findCachedHospital(snap, hid)
  if (!h) {
    if (geofencingStarted) {
      try {
        await Location.stopGeofencingAsync(SHIFT_GEOFENCE_TASK)
      } catch {
        // ignore
      }
    }
    return
  }

  const radius = Math.max(h.geofenceRadiusMeters, 100)

  try {
    await Location.startGeofencingAsync(SHIFT_GEOFENCE_TASK, [
      {
        identifier: `hosp-${h.id}`,
        latitude: h.lat,
        longitude: h.lng,
        radius,
        notifyOnEnter: true,
        notifyOnExit: false,
      },
    ])
  } catch {
    // Missing permissions or platform limitations
  }
}
