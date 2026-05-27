import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { WaitTimesHospitalCard } from '../components/WaitTimesHospitalCard'
import type { SpecialtyKey, SpecialtyLevel } from '../types'
import { SPECIALTIES, SPECIALTY_LABELS } from '../types'
import { toErrorMessage } from '../lib/uiError'

type SortMode = 'name-asc' | 'name-desc' | 'wait-asc' | 'wait-desc'
type View = 'list' | 'map'



type MapHospital = {
  id: string
  mapId: number
  name: string
  lat: number
  long: number
  radiusMeters: number
  waitMinutes: number
  inboundAmbulances: number
  specialties?: ApiSpecialtyRow[]
}

type ApiHospitalRow = {
  hospital_id: string
  hospital_name: string
  er_wall_time_minutes: number
  wall_time_minutes?: number
  offload_time_minutes?: number
  en_route_num: number | null
  at_hospital_num: number | null
  lat: number
  lng: number
  specialties?: unknown
}

type ApiSpecialtyRow = {
  specialty_key: SpecialtyKey
  specialty_level: string
  diversion_status: 'open' | 'divert' | 'closed'
}

function parseSpecialties(raw: unknown): ApiSpecialtyRow[] {
  if (raw == null) return []
  let parsed: unknown = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as unknown
    } catch {
      return []
    }
  }
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      specialty_key: String(item.specialty_key ?? '') as SpecialtyKey,
      specialty_level: String(item.specialty_level ?? ''),
      diversion_status: (item.diversion_status === 'divert' || item.diversion_status === 'closed'
        ? item.diversion_status
        : 'open') as 'open' | 'divert' | 'closed',
    }))
    .filter((r) => r.specialty_key.length > 0)
}

const HospitalMap = lazy(async () => {
  const mod = await import('../components/HospitalMap')
  return {
    default: mod.HospitalMap as unknown as React.ComponentType<{
      hospitals: {
        id: string
        name: string
        lat: number
        long: number
        radiusMeters: number
        waitMinutes: number
        inboundAmbulances: number
        specialties?: ApiSpecialtyRow[]
      }[]
      getMarkerColor?: (minutes: number) => string
      userLocation?: { lat: number; long: number } | null
      hoveredHospitalId?: string | null
    }>,
  }
})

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

function getWaitTimeColor(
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

export function WaitTimes() {
  const [view, setView] = useState<View>('list')
  const [sortMode, setSortMode] = useState<SortMode>('wait-asc')
  type SpecialtyLevelFilterValue = 'any' | `${SpecialtyKey}|${SpecialtyLevel}`
  const [specialtyLevelFilter, setSpecialtyLevelFilter] = useState<SpecialtyLevelFilterValue>('any')
  const [hoveredHospitalId, setHoveredHospitalId] = useState<string | null>(null)
  const { theme } = useTheme()
  const numberColor = theme === 'dark' ? '#fff' : '#111827'

  const { authFetch } = useAuth()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [hospitals, setHospitals] = useState<MapHospital[]>([])
  const [specialtiesByHospital, setSpecialtiesByHospital] = useState<Record<string, ApiSpecialtyRow[]>>({})

  const parsedSpecialtyLevelFilter = useMemo(() => {
    if (specialtyLevelFilter === 'any') return null
    const [specialtyRaw, levelRaw] = specialtyLevelFilter.split('|')
    const specialty = specialtyRaw as SpecialtyKey
    const levelMax = parseInt(levelRaw, 10) as SpecialtyLevel
    return { specialty, levelMax }
  }, [specialtyLevelFilter])

  const [userLocation, setUserLocation] = useState<{ lat: number; long: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const resp = await authFetch('/hospitals')
        if (!resp.ok) {
          const body = await resp.text().catch(() => '')
          const snippet = body ? `: ${body.slice(0, 240)}` : ''
          throw new Error(`Failed to load offload times (${resp.status}) from ${resp.url}${snippet}`)
        }
        const payload = (await resp.json()) as ApiHospitalRow[] | { hospitals?: ApiHospitalRow[]; rows?: ApiHospitalRow[] }
        const rows = Array.isArray(payload) ? payload : (payload.hospitals ?? payload.rows ?? [])
        const mapped: MapHospital[] = rows.map((r, idx) => ({
          id: r.hospital_id,
          mapId: idx + 1,
          name: r.hospital_name,
          lat: r.lat,
          long: r.lng,
          radiusMeters: 200,
          waitMinutes: r.offload_time_minutes ?? r.er_wall_time_minutes ?? r.wall_time_minutes ?? 0,
          inboundAmbulances: r.en_route_num ?? 0,
        }))

        // Primary path: specialties are already embedded in GET /hospitals.
        // Fallback path: only call per-hospital endpoint when a row has missing specialty payload.
        const specs: Record<string, ApiSpecialtyRow[]> = {}
        const missingHospitalIds: string[] = []
        for (const r of rows) {
          const parsed = parseSpecialties(r.specialties)
          if (parsed.length > 0) specs[r.hospital_id] = parsed
          else missingHospitalIds.push(r.hospital_id)
        }
        await Promise.all(
          missingHospitalIds.map(async (hospitalId) => {
            try {
              const sResp = await authFetch(`/hospitals/${encodeURIComponent(hospitalId)}/specialties`)
              if (!sResp.ok) return
              const sRows = parseSpecialties(await sResp.json())
              if (sRows.length > 0) specs[hospitalId] = sRows
            } catch (e) {
              console.debug(`Failed to load specialties for ${hospitalId}:`, e)
            }
          }),
        )

        if (!cancelled) {
          setHospitals(mapped)
          setSpecialtiesByHospital(specs)
        }
      } catch (err) {
        console.error('WaitTimes load error', err)
        if (!cancelled) setError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch])

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, long: pos.coords.longitude })
      },
      () => {
        // ignore errors in demo
      },
      { enableHighAccuracy: true, timeout: 5000 },
    )
  }, [])

  const sortedHospitals = useMemo(() => {
    return hospitals.slice().sort((a, b) => {
      switch (sortMode) {
        case 'name-asc':
          return a.name.localeCompare(b.name)
        case 'name-desc':
          return b.name.localeCompare(a.name)
        case 'wait-desc':
          return b.waitMinutes - a.waitMinutes
        case 'wait-asc':
        default:
          return a.waitMinutes - b.waitMinutes
      }
    })
  }, [hospitals, sortMode])

  const filteredSortedHospitals = useMemo(() => {
    return sortedHospitals.filter((h) => {
      if (!parsedSpecialtyLevelFilter) return true
      const rows = specialtiesByHospital[h.id] ?? []
      const { specialty, levelMax } = parsedSpecialtyLevelFilter
      const target = rows.find((r) => r.specialty_key === specialty)
      if (!target) return false
      const numeric = parseInt(String(target.specialty_level ?? '').replace(/[^0-9]/g, ''), 10)
      const hospitalLevel = (Number.isFinite(numeric) ? numeric : 1) as SpecialtyLevel
      return hospitalLevel <= levelMax
    })
  }, [sortedHospitals, specialtiesByHospital, parsedSpecialtyLevelFilter])

  const { minWait, maxWait } = useMemo(() => {
    if (filteredSortedHospitals.length === 0) return { minWait: 0, maxWait: 0 }
    const waits = filteredSortedHospitals.map((h) => h.waitMinutes)
    return {
      minWait: Math.min(...waits),
      maxWait: Math.max(...waits),
    }
  }, [filteredSortedHospitals])

  const getColor = (minutes: number) => getWaitTimeColor(minutes, minWait, maxWait)

  const isDark = theme === 'dark'

  return (
    <div className="flex flex-col md:flex-row h-full overflow-hidden">
      {/* Left Column: Controls and List */}
      <div className={`w-full md:w-1/2 lg:w-2/5 flex flex-col h-full ${view === 'map' ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 flex-none border-b border-white/10 z-[10] bg-transparent">
          <div className="flex flex-col gap-4">
            {/* Mobile-only view toggle */}
            <div className="md:hidden flex justify-center">
              <div className="flex rounded-xl bg-white/5 p-1 border border-white/10 shadow-lg">
                <button
                  type="button"
                  onClick={() => setView('list')}
                  className={`px-6 py-2 rounded-lg text-sm font-medium touch-target transition-all ${
                    view === 'list' ? 'bg-ems-red text-white shadow-md' : 'text-white/70 hover:text-white'
                  }`}
                >
                  List
                </button>
                <button
                  type="button"
                  onClick={() => setView('map')}
                  className={`px-6 py-2 rounded-lg text-sm font-medium touch-target transition-all ${
                    view === 'map' ? 'bg-ems-red text-white shadow-md' : 'text-white/70 hover:text-white'
                  }`}
                >
                  Map
                </button>
              </div>
            </div>

            {/* Filter Controls */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider text-white/50 font-bold">Sort</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className={`rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ems-red appearance-none border transition-colors ${
                    isDark
                      ? 'scheme-dark bg-slate-900/90 border-white/15 text-white hover:bg-slate-800/90'
                      : 'scheme-light bg-white border-gray-200 text-gray-900 hover:border-gray-300 shadow-sm'
                  }`}
                >
                  <option
                    value="wait-asc"
                    className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}
                  >
                    Offload time ↑
                  </option>
                  <option
                    value="wait-desc"
                    className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}
                  >
                    Offload time ↓
                  </option>
                  <option
                    value="name-asc"
                    className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}
                  >
                    Name A–Z
                  </option>
                  <option
                    value="name-desc"
                    className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}
                  >
                    Name Z–A
                  </option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider text-white/50 font-bold">Specialty</span>
                <select
                  value={specialtyLevelFilter}
                  onChange={(e) => setSpecialtyLevelFilter(e.target.value as SpecialtyLevelFilterValue)}
                  className={`rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ems-red appearance-none border transition-colors ${
                    isDark
                      ? 'scheme-dark bg-slate-900/90 border-white/15 text-white hover:bg-slate-800/90'
                      : 'scheme-light bg-white border-gray-200 text-gray-900 hover:border-gray-300 shadow-sm'
                  }`}
                >
                  <option
                    value="any"
                    className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}
                  >
                    Any specialty
                  </option>
                  {SPECIALTIES.flatMap((key) =>
                    ([1, 2, 3] as SpecialtyLevel[]).map((level) => (
                      <option
                        key={`${key}|${level}`}
                        value={`${key}|${level}`}
                        className={isDark ? 'bg-slate-900 text-white' : 'bg-white text-gray-900'}
                      >
                        {SPECIALTY_LABELS[key]} Level {level}
                      </option>
                    )),
                  )}
                </select>
              </div>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest font-bold text-white/40 overflow-x-auto pb-1 scrollbar-none">
              <span className="shrink-0">Legend:</span>
              <div className="flex items-center gap-1 shrink-0">
                <span className="w-2 h-2 rounded-full bg-green-500" />
                <span>Open</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>Divert</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                <span>Closed</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 scrollbar-thin scrollbar-thumb-white/10 scrollbar-track-transparent">
          {loading && (
            <div className="rounded-2xl bg-white/5 border border-white/10 p-8 text-center text-sm text-white/50">
              <div className="animate-pulse flex flex-col items-center gap-3">
                <div className="w-8 h-8 rounded-full border-2 border-ems-red border-t-transparent animate-spin" />
                Loading hospitals…
              </div>
            </div>
          )}
          {error && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-ems-red">
              {error}
            </div>
          )}

          {!loading && filteredSortedHospitals.length === 0 && !error && (
            <div className="text-center py-12 text-white/40">
              No hospitals match your filters.
            </div>
          )}

          <ul className="space-y-3">
            {filteredSortedHospitals.map((h) => {
              const rows = specialtiesByHospital[h.id] ?? []
              const present = new Set(rows.map((r) => r.specialty_key))
              const specialtyKeys = SPECIALTIES.filter((k) => present.has(k))

              return (
                <li
                  key={h.id}
                  onMouseEnter={() => setHoveredHospitalId(h.id)}
                  onMouseLeave={() => setHoveredHospitalId(null)}
                  className="transition-transform duration-200 active:scale-[0.98]"
                >
                  <WaitTimesHospitalCard
                    name={h.name}
                    waitMinutes={h.waitMinutes}
                    ambulancesEnRoute={h.inboundAmbulances}
                    ambulancesAtHospital={Math.max(0, h.inboundAmbulances - 1)}
                    badgeBorderColor={getColor(h.waitMinutes)}
                    badgeTextColor={numberColor}
                    className={`border-2 transition-all duration-300 ${
                      hoveredHospitalId === h.id
                        ? 'border-ems-red ring-4 ring-ems-red/10 scale-[1.01] shadow-lg z-10'
                        : 'border-transparent'
                    }`}
                    footerSlot={
                      <div className="flex flex-wrap gap-1 mt-1">
                        {specialtyKeys.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-white/70 border border-white/10">
                            No specialty data
                          </span>
                        ) : (
                          specialtyKeys.map((key) => {
                            const row = rows.find((r) => r.specialty_key === key)
                            const status = row?.diversion_status ?? 'open'
                            const cls =
                              status === 'open'
                                ? 'bg-green-500/80 text-white'
                                : status === 'divert'
                                  ? 'bg-amber-500/80 text-black'
                                  : 'bg-red-600/80 text-white'
                            const levelLabel = row?.specialty_level ? `${SPECIALTY_LABELS[key]} ${row.specialty_level}` : SPECIALTY_LABELS[key]
                            return (
                              <span
                                key={key}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shadow-sm ${cls}`}
                              >
                                {levelLabel}
                              </span>
                            )
                          })
                        )}
                      </div>
                    }
                  />
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      {/* Right Column: Map */}
      <div className={`flex-1 h-full p-4 relative ${view === 'list' ? 'hidden md:block' : 'block'}`}>
        {/* Mobile floating toggle button - positioned below header */}
        <div className="md:hidden fixed top-20 left-1/2 -translate-x-1/2 z-[999]">
          <div className="flex rounded-xl bg-white/5 p-1 border border-white/10 shadow-lg">
            <button
              type="button"
              onClick={() => setView('list')}
              className="px-6 py-2 rounded-lg text-sm font-medium touch-target transition-all text-white/70 hover:text-white"
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setView('map')}
              className="px-6 py-2 rounded-lg text-sm font-medium touch-target transition-all bg-ems-red text-white shadow-md"
            >
              Map
            </button>
          </div>
        </div>
        
        <div className="w-full h-full rounded-2xl overflow-hidden border border-white/10 bg-white/5">
          <Suspense
            fallback={
              <div className="w-full h-full flex flex-col items-center justify-center text-white/30 gap-4">
                <div className="w-12 h-12 rounded-full border-4 border-white/10 border-t-white/30 animate-spin" />
                <p className="text-sm font-medium animate-pulse uppercase tracking-widest">Initialising Map</p>
              </div>
            }
          >
            <HospitalMap
              hospitals={filteredSortedHospitals.map((h) => ({
                id: h.id,
                name: h.name,
                lat: h.lat,
                long: h.long,
                radiusMeters: h.radiusMeters,
                waitMinutes: h.waitMinutes,
                inboundAmbulances: h.inboundAmbulances,
                specialties: specialtiesByHospital[h.id],
              }))}
              getMarkerColor={getColor}
              userLocation={userLocation}
              hoveredHospitalId={hoveredHospitalId}
            />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
