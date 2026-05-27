import {
  clearPendingDropoff,
  loadPendingDropoff,
  loadRoutingState,
  savePendingDropoff,
} from './routingPersistence'

export type DropoffPrepareResult =
  | { ok: true; routeId: string; dropoffOffsetSeconds: number }
  | { ok: false; message: string }

/** Build or reuse frozen drop-off offset; persists pending outbox on first compute. */
export async function prepareDropoffPayload(routeId: string): Promise<DropoffPrepareResult> {
  const pending = await loadPendingDropoff()
  if (pending?.routeId === routeId) {
    return { ok: true, routeId, dropoffOffsetSeconds: pending.dropoffOffsetSeconds }
  }
  const routing = await loadRoutingState()
  if (routing.routeId !== routeId) {
    return { ok: false, message: 'No active route matches this drop-off.' }
  }
  let dropoffOffsetSeconds: number
  if (routing.arrivalLocalEpochMs != null && Number.isFinite(routing.arrivalLocalEpochMs)) {
    dropoffOffsetSeconds = Math.max(0, Math.round((Date.now() - routing.arrivalLocalEpochMs) / 1000))
  } else if (routing.arrivalRecorded) {
    // Geofence/arrival was recorded but local anchor is missing (older builds, storage edge cases).
    // Server still has end_travel_time; zero offset means drop-off at recorded arrival instant.
    dropoffOffsetSeconds = 0
  } else {
    return {
      ok: false,
      message:
        'Could not determine arrival time for this run. Arrive at the hospital (geofence) first, then record drop-off.',
    }
  }
  await savePendingDropoff({ routeId, dropoffOffsetSeconds, createdAtMs: Date.now() })
  return { ok: true, routeId, dropoffOffsetSeconds }
}

export type AuthFetchLike = (path: string, init?: RequestInit) => Promise<Response>

export type SendDropoffResult =
  | { ok: true; duplicate?: boolean }
  | { ok: false; status: number; errorText: string }

export async function sendDropoffPut(
  authFetchLike: AuthFetchLike,
  routeId: string,
  dropoffOffsetSeconds: number,
): Promise<SendDropoffResult> {
  const tryOffset = async () =>
    authFetchLike(`/routes/${routeId}`, {
      method: 'PUT',
      body: JSON.stringify({ dropoffOffsetSeconds }),
    })

  let res = await tryOffset()
  if (!res.ok && res.status === 400) {
    let firstErr = ''
    try {
      const errBody = await res.json()
      if (errBody && typeof errBody === 'object' && 'error' in errBody && typeof (errBody as { error: unknown }).error === 'string') {
        firstErr = (errBody as { error: string }).error
      }
    } catch {
      // ignore
    }
    // Older deployed APIs may ignore unknown JSON keys and return "No fields to update".
    const legacy = await authFetchLike(`/routes/${routeId}`, {
      method: 'PUT',
      body: JSON.stringify({ droppedOffPatientTime: new Date().toISOString() }),
    })
    if (legacy.ok) {
      const json = (await legacy.json().catch(() => ({}))) as { duplicate?: boolean }
      return { ok: true, duplicate: !!json.duplicate }
    }
    return { ok: false, status: res.status, errorText: firstErr || `Request failed (${res.status})` }
  }
  if (!res.ok) {
    let errorText = `Request failed (${res.status})`
    try {
      const errBody = await res.json()
      if (errBody && typeof errBody === 'object' && 'error' in errBody && typeof (errBody as { error: unknown }).error === 'string') {
        errorText = (errBody as { error: string }).error
      }
    } catch {
      // non-JSON error body
    }
    return { ok: false, status: res.status, errorText }
  }
  const json = (await res.json().catch(() => ({}))) as { duplicate?: boolean }
  return { ok: true, duplicate: !!json.duplicate }
}

/** Retry frozen pending drop-off (same offset) until server accepts. */
export async function tryFlushPendingDropoff(authFetchLike: AuthFetchLike): Promise<boolean> {
  const p = await loadPendingDropoff()
  if (!p) return false
  const sent = await sendDropoffPut(authFetchLike, p.routeId, p.dropoffOffsetSeconds)
  if (sent.ok) {
    await clearPendingDropoff()
    return true
  }
  return false
}
