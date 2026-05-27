import { SPECIALTIES } from '../types'
import type { HospitalSpecialty, SpecialtyKey } from '../types'

/** Human-readable names — keep aligned with Web_React_App WaitTimes. */
export const SPECIALTY_LABELS: Record<SpecialtyKey, string> = {
  trauma: 'Trauma',
  burn: 'Burn center',
  stemi: 'STEMI',
  stroke: 'Stroke',
  pediatric: 'Pediatric',
  obgyn: 'OB/GYN',
  neonatal: 'Neonatal',
}

/** Keys that exist on the hospital, in canonical SPECIALTIES order (matches web). */
export function orderedSpecialtyKeysPresent(specialties: HospitalSpecialty[] | undefined): SpecialtyKey[] {
  if (!specialties?.length) return []
  const present = new Set(specialties.map((s) => s.key))
  return SPECIALTIES.filter((k) => present.has(k))
}
