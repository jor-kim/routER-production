// User types: Admin (0), EMS Manager (1), EMS Driver (2), Hospital (3)
export type UserType = 0 | 1 | 2 | 3

export interface User {
  id: string
  generatedKey: string | null
  createdAt: string
  contractId: string | null
  hospitalId: string | null
  name: string
  email: string
  type: UserType
}

export interface Contract {
  id: string
  price: number
  startDate: string
  endDate: string
  maxUsers: number
  currentNumUsers: number
  mainContactUserId: string
  userIds: string[]
}

export type DiversionStatus = 1 | 0 | -1 // Open, Divert, Closed

export const SPECIALTIES = [
  'trauma',
  'burn',
  'stemi',
  'stroke',
  'pediatric',
  'obgyn',
  'neonatal',
] as const

export const SPECIALTY_LABELS: Record<SpecialtyKey, string> = {
  trauma: 'Trauma',
  burn: 'Burn center',
  stemi: 'STEMI',
  stroke: 'Stroke',
  pediatric: 'Pediatric',
  obgyn: 'OB/GYN',
  neonatal: 'Neonatal',
}

export type SpecialtyKey = (typeof SPECIALTIES)[number]

export type SpecialtyLevel = 1 | 2 | 3

export interface Hospital {
  id: string
  name: string
  erWallTimeMinutes: number
  lat: number
  long: number
  address: string
  phone?: string
}

export interface Specialties {
  hospitalId: string
  trauma: DiversionStatus
  burn: DiversionStatus
  stemi: DiversionStatus
  stroke: DiversionStatus
  pediatric: DiversionStatus
  obgyn: DiversionStatus
  neonatal: DiversionStatus
  levels: Record<SpecialtyKey, SpecialtyLevel>
}

export interface Shift {
  id: string
  userId: string
  startTime: string
  endTime: string | null
}
