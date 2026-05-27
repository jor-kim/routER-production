import type { HospitalSpecialty } from '../types'

/** Parse `specialties` from GET /hospitals (json_agg or JSON string). */
export function parseHospitalSpecialties(raw: unknown): HospitalSpecialty[] | undefined {
  if (raw == null) return undefined
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as unknown
    } catch {
      return undefined
    }
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return undefined
  const out: HospitalSpecialty[] = []
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const keyRaw = rec.specialty_key ?? rec.specialtyKey
    const key = typeof keyRaw === 'string' ? keyRaw : undefined
    if (!key) continue
    const levelRaw = rec.specialty_level ?? rec.specialtyLevel
    const divRaw = rec.diversion_status ?? rec.diversionStatus
    out.push({
      key,
      level: levelRaw == null ? null : String(levelRaw),
      diversionStatus: String(divRaw ?? 'open'),
    })
  }
  return out.length > 0 ? out : undefined
}
