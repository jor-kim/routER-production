import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import type { SpecialtyKey } from '../types'
import { SPECIALTIES } from '../types'
import { toErrorMessage } from '../lib/uiError'

const DIVERSION_LABELS: Record<number, string> = {
  1: 'Open',
  0: 'Divert',
  [-1]: 'Closed',
}

export function HospitalDiversion() {
  const { user, authFetch } = useAuth()
  const hospitalId = user?.hospitalId ?? ''
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [hospital, setHospital] = useState<{
    hospital_id: string
    hospital_name: string
    er_wall_time_minutes: number
    en_route_num?: number
    at_hospital_num?: number
  } | null>(null)
  const [specialties, setSpecialties] = useState<
    { specialty_key: SpecialtyKey; diversion_status: 'open' | 'divert' | 'closed' }[]
  >([])

  if (user?.type !== 3) return null

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!hospitalId) {
        setError('No hospital is associated with this user.')
        setLoading(false)
        return
      }
      setLoading(true)
      setError('')
      try {
        const [hResp, sResp] = await Promise.all([
          authFetch(`/hospitals/${encodeURIComponent(hospitalId)}`),
          authFetch(`/hospitals/${encodeURIComponent(hospitalId)}/specialties`),
        ])

        if (!hResp.ok) throw new Error((await hResp.text()) || 'Failed to load hospital')
        if (!sResp.ok) throw new Error((await sResp.text()) || 'Failed to load specialties')

        const h = (await hResp.json()) as {
          hospital_id: string
          hospital_name: string
          er_wall_time_minutes: number
          en_route_num?: number
          at_hospital_num?: number
        }
        const s = (await sResp.json()) as {
          specialty_key: SpecialtyKey
          diversion_status: 'open' | 'divert' | 'closed'
        }[]

        if (!cancelled) {
          setHospital(h)
          setSpecialties(s)
        }
      } catch (err) {
        if (!cancelled) setError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch, hospitalId])

  const allowedKeys = useMemo(() => {
    const present = new Set(specialties.map((x) => x.specialty_key))
    const keys = SPECIALTIES.filter((k) => present.has(k))
    return keys.length > 0 ? keys : SPECIALTIES
  }, [specialties])

  const currentStatusByKey = useMemo(() => {
    const map = new Map<SpecialtyKey, 'open' | 'divert' | 'closed'>()
    for (const row of specialties) map.set(row.specialty_key, row.diversion_status)
    return map
  }, [specialties])

  const update = async (key: SpecialtyKey, value: number) => {
    if (!hospitalId) return
    setError('')
    const diversionStatus = value === 1 ? 'open' : value === 0 ? 'divert' : 'closed'
    try {
      const resp = await authFetch(
        `/hospitals/${encodeURIComponent(hospitalId)}/specialties/${encodeURIComponent(key)}`,
        { method: 'PUT', body: JSON.stringify({ diversionStatus }) },
      )
      if (!resp.ok) throw new Error((await resp.text()) || 'Failed to update diversion status')
      setSpecialties((prev) =>
        prev.map((row) => (row.specialty_key === key ? { ...row, diversion_status: diversionStatus } : row)),
      )
    } catch (err) {
      setError(toErrorMessage(err))
    }
  }

  return (
    <div className="p-4">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-4">
        <div>
          <h1 className="text-xl font-bold mb-1">Diversion status</h1>
          <p className="text-sm text-white/70">{hospital?.hospital_name ?? '—'}</p>
        </div>
        {hospital && !loading && (
          <div className="grid grid-cols-3 gap-2 w-full md:w-auto">
            <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-right min-w-[140px]">
              <p className="text-xs text-white/60">Ambulances en route</p>
              <p className="text-lg font-semibold">{hospital.en_route_num ?? '—'}</p>
            </div>
            <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-right min-w-[140px]">
              <p className="text-xs text-white/60">Ambulances at location</p>
              <p className="text-lg font-semibold">{hospital.at_hospital_num ?? '—'}</p>
            </div>
            <div className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-right min-w-[140px]">
              <p className="text-xs text-white/60">Current offload time</p>
              <p className="text-lg font-semibold">
                {hospital.er_wall_time_minutes ?? '—'}
                <span className="text-sm text-white/70"> min</span>
              </p>
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="rounded-xl bg-white/5 border border-white/10 p-4 text-sm text-white/70">
          Loading hospital diversion status…
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-ems-red">
          {error}
        </div>
      )}

      <ul className="space-y-3">
        {allowedKeys.map((key) => (
          <li
            key={key}
            className="flex items-center justify-between p-4 rounded-xl bg-white/5 border border-white/10"
          >
            <span className="font-medium capitalize">{key}</span>
            <div className="flex gap-2">
              {([1, 0, -1] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => update(key, value)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium touch-target ${
                    (currentStatusByKey.get(key) === 'open' && value === 1) ||
                    (currentStatusByKey.get(key) === 'divert' && value === 0) ||
                    (currentStatusByKey.get(key) === 'closed' && value === -1)
                      ? value === 1
                        ? 'bg-green-600'
                        : value === 0
                          ? 'bg-amber-600'
                          : 'bg-red-600'
                      : 'bg-white/10'
                  }`}
                >
                  {DIVERSION_LABELS[value]}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-white/50 mt-4">
        Open = accepting; Divert = diverting; Closed = not available.
      </p>
    </div>
  )
}
