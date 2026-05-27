import * as Location from 'expo-location'
import { useEffect, useRef } from 'react'
import { AppState, type AppStateStatus } from 'react-native'
import { bgPingLog } from '../lib/bgPingLog'
import { startShiftLocationTracking } from '../lib/shiftLocationService'
import { syncNavigatingHospitalGeofence } from '../lib/shiftOsGeofence'
import { loadShiftSession } from '../lib/shiftSession'
import { SHIFT_LOCATION_TASK } from '../tasks/taskNames'

/**
 * Ensures shift background location is registered whenever a local shift session exists —
 * on cold start (including lazy tabs) and on every return to foreground.
 *
 * Always calls `startShiftLocationTracking()` (not only when `hasStarted…` is false) so we
 * heal “zombie” state where Expo still reports the task started but the OS stopped delivering fixes.
 */
export function useShiftLocationBootstrap(): void {
  const reconcilingRef = useRef(false)
  const scopeIdRef = useRef(Math.random().toString(36).slice(2, 10))

  useEffect(() => {
    const reconcile = async () => {
      if (reconcilingRef.current) return
      reconcilingRef.current = true
      try {
        const session = await loadShiftSession()
        if (!session) return
        let hadLocationUpdates = false
        try {
          hadLocationUpdates = await Location.hasStartedLocationUpdatesAsync(SHIFT_LOCATION_TASK)
        } catch {
          hadLocationUpdates = false
        }
        bgPingLog('bootstrap:reconcile', {
          scopeId: scopeIdRef.current,
          hadLocationUpdates,
          jsPid: typeof process !== 'undefined' && typeof process.pid === 'number' ? process.pid : undefined,
        })
        await startShiftLocationTracking()
        void syncNavigatingHospitalGeofence()
      } finally {
        reconcilingRef.current = false
      }
    }

    void reconcile()

    const onChange = (state: AppStateStatus) => {
      if (state === 'active') void reconcile()
    }
    const sub = AppState.addEventListener('change', onChange)
    return () => sub.remove()
  }, [])
}
