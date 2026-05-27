import { parseHospitalSpecialties } from './parseHospitalSpecialties'

/** Row shape from GET /hospitals (before mapping to app models). */
export type ApiHospitalRowWithSpecialties = {
  hospital_id: string
  specialties?: unknown
}

/**
 * Ensures each row has specialty data the same way the web app does: use the list payload when
 * present; otherwise GET /hospitals/:id/specialties (json_agg in the list route can be empty or
 * omitted depending on DB / driver serialization).
 * 
 * Load sequentially to avoid hitting Lambda rate limits with too many concurrent requests.
 */
export async function enrichHospitalRowsWithSpecialties(
  rows: ApiHospitalRowWithSpecialties[],
  authFetch: (path: string, init?: RequestInit) => Promise<Response>,
): Promise<void> {
  for (const row of rows) {
    const existing = parseHospitalSpecialties(row.specialties)
    if (existing && existing.length > 0) continue
    try {
      const res = await authFetch(`/hospitals/${encodeURIComponent(row.hospital_id)}/specialties`)
      if (!res.ok) continue
      row.specialties = await res.json()
    } catch {
      // best-effort; leave specialties unset
      console.debug(`Failed to load specialties for ${row.hospital_id}`)
    }
  }
}
