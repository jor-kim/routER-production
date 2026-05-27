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

export const SPECIALTIES = [
  'trauma',
  'burn',
  'stemi',
  'stroke',
  'pediatric',
  'obgyn',
  'neonatal',
] as const

export type SpecialtyKey = (typeof SPECIALTIES)[number]

/** Filter tiers (web: specialty “Level 1/2/3”). */
export type SpecialtyLevel = 1 | 2 | 3

/** Row from `hospital_specialties` (GET /hospitals aggregate). */
export type HospitalSpecialty = {
  key: string
  level: string | null
  diversionStatus: string
}

export type RoutingView = 'buttons' | 'ranking' | 'search' | 'activeRoute' | 'map'
export type RoutingQueryMode = 'shortest' | 'nearest' | 'specialty'

export interface RoutingButtonOption {
  id: string
  label: string
  title: string
  targetView: 'ranking' | 'search' | 'map'
  requiresLevelSelection: boolean
  queryMode: RoutingQueryMode
  specialtyKey?: SpecialtyKey
  showDiversionStatus?: boolean
}

export interface Hospital {
  id: string
  name: string
  offloadMinutes: number
  lat: number
  long: number
  address: string
  phone?: string
  /** ER geofence radius in meters (from API; default 200 in schema). */
  geofenceRadiusMeters?: number
  enRouteNum?: number
  atHospitalNum?: number
  specialties?: HospitalSpecialty[]
}

export interface Shift {
  id: string
  userId: string
  startTime: string
  endTime: string | null
}

export interface RouteSuggestion {
  hospitalId: string
  offloadTimeMinutes: number
  travelTimeMinutes: number
  rank: number
}

export interface Route {
  id: string
  userId: string
  shiftId: string
  startLocation: string
  specialty: SpecialtyKey | null
  suggestions: RouteSuggestion[]
  arrivalHospitalId: string | null
  startTravelTime: string | null
  endTravelTime: string | null
  droppedOffPatientPressTime: string | null
}
