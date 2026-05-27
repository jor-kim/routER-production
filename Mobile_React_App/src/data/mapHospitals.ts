import type { HospitalSpecialty } from '../types'

export type MapHospital = {
  id: number
  hospitalId?: string
  name: string
  lat: number
  long: number
  radiusMeters: number
  offloadMinutes: number
  travelMinutes?: number
  inboundAmbulances: number
  atHospitalNum?: number
  phone?: string
  specialties?: HospitalSpecialty[]
}

function lerpHex(hex1: string, hex2: string, t: number): string {
  const r1 = parseInt(hex1.slice(1, 3), 16)
  const g1 = parseInt(hex1.slice(3, 5), 16)
  const b1 = parseInt(hex1.slice(5, 7), 16)
  const r2 = parseInt(hex2.slice(1, 3), 16)
  const g2 = parseInt(hex2.slice(3, 5), 16)
  const b2 = parseInt(hex2.slice(5, 7), 16)
  const r = Math.round(r1 + (r2 - r1) * t)
  const g = Math.round(g1 + (g2 - g1) * t)
  const b = Math.round(b1 + (b2 - b1) * t)
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

const GREEN = '#22c55e'
const YELLOW = '#eab308'
const RED = '#c41e3a'

export function getOffloadTimeColor(
  minutes: number,
  min: number,
  max: number,
): string {
  if (min === max) return GREEN
  const raw = (minutes - min) / (max - min)
  const t = Math.max(0, Math.min(1, raw))

  if (t < 0.5) {
    return lerpHex(GREEN, YELLOW, t * 2)
  } else {
    return lerpHex(YELLOW, RED, (t - 0.5) * 2)
  }
}

export function getOffloadStats(hospitals: MapHospital[]) {
  const offloadMinutesList = hospitals.map((h) => h.offloadMinutes).sort((a, b) => a - b)
  const minOffload = offloadMinutesList[0] ?? 0
  const maxOffload = offloadMinutesList[offloadMinutesList.length - 1] ?? 0
  const medianOffload =
    offloadMinutesList.length === 0
      ? 0
      : offloadMinutesList.length % 2 === 1
        ? offloadMinutesList[Math.floor(offloadMinutesList.length / 2)]!
        : (offloadMinutesList[offloadMinutesList.length / 2 - 1]! +
            offloadMinutesList[offloadMinutesList.length / 2]!) /
          2
  return { minOffload, maxOffload, medianOffload }
}
