import { useEffect, useState, useMemo, useCallback, type CSSProperties } from 'react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useSearchParams } from 'react-router-dom'
import { toErrorMessage } from '../lib/uiError'
import { PendingInvitesPanel } from '../components/PendingInvitesPanel'
import { UserShiftMap, type ShiftMapHospital, type ShiftMapRoute, type ShiftMapTelemetry } from '../components/UserShiftMap'

type Tab = 'users' | 'shiftMap' | 'diversion'

type ApiContract = {
  contract_id: string
  agency_name: string
  price_per_ambulance: number | null
  start_date: string | null
  end_date: string | null
  max_users: number | null
  current_num_users: number
}

type ApiUser = {
  user_id: string
  name: string
  email: string
  user_type: 'admin' | 'manager' | 'driver' | 'hospital'
  contract_id: string | null
  hospital_id: string | null
  created_at: string
}

type ApiHospital = {
  hospital_id: string
  hospital_name: string
  er_wall_time_minutes: number
}

type ApiSpecialty = {
  specialty_key: string
  specialty_level: string | null
  diversion_status: 'open' | 'divert' | 'closed'
}

type ShiftMapPayload = {
  user: ApiUser
  shifts: {
    shift_id: string
    user_id: string
    ambulance_id: string
    start_time: string
    end_time: string | null
    vehicle_number: string | null
    contract_id: string | null
  }[]
  routes: ShiftMapRoute[]
  telemetry: ShiftMapTelemetry[]
  hospitals: ShiftMapHospital[]
}

function formatShiftOptionLabel(shift: ShiftMapPayload['shifts'][number]): string {
  const start = new Date(shift.start_time).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
  const end = shift.end_time
    ? new Date(shift.end_time).toLocaleString(undefined, {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : 'Active'
  const veh = shift.vehicle_number ? ` · ${shift.vehicle_number}` : ''
  return `${start} → ${end}${veh}`
}

export function ManagerDashboard() {
  const { user, authFetch } = useAuth()
  const { theme } = useTheme()
  const [searchParams] = useSearchParams()

  const tab = (searchParams.get('tab') as Tab) || 'users'

  const isAdmin = user?.type === 0
  const isManager = user?.type === 1
  if (!isAdmin && !isManager) return null

  const isDark = theme === 'dark'
  const selectClass = isDark
    ? 'bg-white/10 border border-white/20 text-white'
    : 'bg-white border border-gray-300 text-gray-900'
  const optionStyle: CSSProperties = isDark
    ? { backgroundColor: '#16213e', color: '#ffffff' }
    : { backgroundColor: '#ffffff', color: '#111827' }
  const cardClass = `rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 p-4`
  const mutedText = isDark ? 'text-white/60' : 'text-gray-500'
  const subtleText = isDark ? 'text-white/70' : 'text-gray-600'
  const labelClass = isDark ? 'block text-xs mb-1.5 font-medium text-white/70' : 'block text-xs mb-1.5 font-medium text-gray-700'
  const inputClass = `w-full px-4 py-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-ems-red ${
    isDark
      ? 'bg-white/10 border border-white/20 text-white placeholder-white/40'
      : 'bg-white border border-gray-300 text-gray-900 placeholder-gray-400'
  }`

  // ── contract picker state (admin) / auto-set (manager) ──
  const [contractId, setContractId] = useState<string>(user?.contractId ?? '')

  useEffect(() => {
    if (!isAdmin) {
      if (user?.contractId) setContractId(user.contractId)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const resp = await authFetch('/contracts')
        if (!resp.ok) return
        const rows = (await resp.json()) as ApiContract[]
        if (cancelled) return
        if (!contractId && rows[0]?.contract_id) setContractId(rows[0].contract_id)
      } catch { /* ignore */ }
    })()
    return () => { cancelled = true }
  }, [authFetch, isAdmin, user?.contractId, contractId])

  return (
    <div className="p-4 md:px-8 max-w-7xl mx-auto w-full">
      {tab === 'users' && (
        <UsersTab
          authFetch={authFetch}
          contractId={contractId}
          isAdmin={isAdmin}
          isDark={isDark}
          cardClass={cardClass}
          mutedText={mutedText}
          subtleText={subtleText}
          inputClass={inputClass}
          labelClass={labelClass}
          selectClass={selectClass}
          optionStyle={optionStyle}
          currentUserId={user?.id}
        />
      )}
      {tab === 'shiftMap' && (
        <ShiftMapTab
          authFetch={authFetch}
          contractId={contractId}
          isAdmin={isAdmin}
          isDark={isDark}
          selectClass={selectClass}
          optionStyle={optionStyle}
          cardClass={cardClass}
          mutedText={mutedText}
        />
      )}
      {tab === 'diversion' && (
        <DiversionTab
          authFetch={authFetch}
          isDark={isDark}
          selectClass={selectClass}
          optionStyle={optionStyle}
          cardClass={cardClass}
          mutedText={mutedText}
        />
      )}
    </div>
  )
}

/* ─── Users Tab (Combined with Invite) ────────────────────────── */

type InviteResult = { email: string; inviteKey?: string; error?: string; emailSent?: boolean; emailError?: string | null }

function parseEmails(raw: string): string[] {
  return raw
    .split(/[\n\r,;\t]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0 && s.includes('@'))
}

function UsersTab({
  authFetch,
  contractId,
  isAdmin,
  isDark,
  cardClass,
  mutedText,
  subtleText,
  inputClass,
  labelClass,
  selectClass,
  optionStyle,
  currentUserId,
}: {
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  contractId: string
  isAdmin: boolean
  isDark: boolean
  cardClass: string
  mutedText: string
  subtleText: string
  inputClass: string
  labelClass: string
  selectClass: string
  optionStyle: CSSProperties
  currentUserId?: string
}) {
  const [users, setUsers] = useState<ApiUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showManagers, setShowManagers] = useState(true)
  const [showDrivers, setShowDrivers] = useState(true)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Invite state
  const [raw, setRaw] = useState('')
  const [role, setRole] = useState<'driver' | 'manager'>('driver')
  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [inviteError, setInviteError] = useState('')
  const [results, setResults] = useState<InviteResult[]>([])
  const [inviteListNonce, setInviteListNonce] = useState(0)

  const parsed = useMemo(() => parseEmails(raw), [raw])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const resp = await authFetch('/users')
        if (!resp.ok) throw new Error((await resp.text()) || 'Unable to load users')
        const rows = (await resp.json()) as ApiUser[]
        if (!cancelled) setUsers(rows)
      } catch (err) {
        if (!cancelled) setError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [authFetch])

  const filtered = useMemo(() => {
    if (!isAdmin || !contractId) return users
    return users.filter((u) => u.contract_id === contractId)
  }, [users, isAdmin, contractId])

  const managers = useMemo(() => filtered.filter((u) => u.user_type === 'manager'), [filtered])
  const drivers = useMemo(() => filtered.filter((u) => u.user_type === 'driver'), [filtered])

  const deleteUser = async (u: ApiUser) => {
    if (u.user_id === currentUserId) return
    if (
      !window.confirm(
        `Permanently remove ${u.name || u.email}? This deletes their app account, Cognito login, and invite keys for this email.`,
      )
    ) {
      return
    }
    setDeletingId(u.user_id)
    setError('')
    try {
      const resp = await authFetch(`/users/${encodeURIComponent(u.user_id)}`, { method: 'DELETE' })
      if (!resp.ok) throw new Error((await resp.text()) || 'Failed to delete user')
      setUsers((prev) => prev.filter((x) => x.user_id !== u.user_id))
    } catch (err) {
      setError(toErrorMessage(err))
    } finally {
      setDeletingId(null)
    }
  }

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (parsed.length === 0 || !contractId) return
    setSubmitting(true)
    setInviteError('')
    setResults([])
    setProgress({ done: 0, total: parsed.length })

    const collected: InviteResult[] = []
    for (let i = 0; i < parsed.length; i++) {
      const email = parsed[i]
      try {
        const resp = await authFetch(`/contracts/${encodeURIComponent(contractId)}/invite`, {
          method: 'POST',
          body: JSON.stringify({ email, userType: role }),
        })
        if (!resp.ok) {
          const text = await resp.text()
          collected.push({ email, error: text || `HTTP ${resp.status}` })
        } else {
          const data = (await resp.json()) as { inviteKey: string; emailSent?: boolean; emailError?: string | null }
          collected.push({ email, inviteKey: data.inviteKey, emailSent: data.emailSent, emailError: data.emailError })
        }
      } catch (err) {
        collected.push({ email, error: toErrorMessage(err) })
      }
      setProgress({ done: i + 1, total: parsed.length })
    }
    setResults(collected)
    setSubmitting(false)
    setInviteListNonce((n) => n + 1)
  }

  if (loading) {
    return <div className={`${cardClass} p-4 text-sm ${mutedText}`}>Loading users…</div>
  }

  return (
    <div className="flex flex-col lg:flex-row gap-12">
      <section className="flex-1">
        <h2 className="text-lg font-semibold mb-4">Active Team Members</h2>
        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-ems-red mb-4">
            {error}
          </div>
        )}

        <p className={`text-sm mb-3 ${mutedText}`}>
          {filtered.length} user{filtered.length !== 1 ? 's' : ''} on this contract
        </p>
        <div className="space-y-4">
          <div
            className={`rounded-2xl overflow-hidden relative ${
              isDark ? 'bg-white/5 border border-white/10' : 'bg-gray-50 border border-gray-200'
            }`}
          >
            <div className="absolute inset-y-0 left-0 w-1 bg-ems-red/70" />
            <div className="pl-3 pr-3 pt-2 pb-3">
              <button
                type="button"
                onClick={() => setShowManagers((v) => !v)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium touch-target ${
                  isDark ? 'bg-white/5' : 'bg-gray-100'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-ems-red" />
                  <span>Managers ({managers.length})</span>
                </span>
                <span className={`text-xs ${mutedText}`}>{showManagers ? 'Hide' : 'Show'}</span>
              </button>
              {showManagers && (
                <ul className="mt-2 space-y-2">
                  {managers.map((u) => (
                    <li
                      key={u.user_id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15`}
                    >
                      <div>
                        <p className="font-medium text-sm">{u.name || '—'}</p>
                        <p className={`text-xs ${mutedText}`}>{u.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {u.user_id !== currentUserId && (
                          <button
                            type="button"
                            disabled={deletingId === u.user_id}
                            onClick={() => void deleteUser(u)}
                            className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600/90 text-white touch-target disabled:opacity-50"
                          >
                            {deletingId === u.user_id ? 'Removing…' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                  {managers.length === 0 && (
                    <li className={`text-sm p-2 ${mutedText}`}>No managers on this contract.</li>
                  )}
                </ul>
              )}
            </div>
          </div>
          <div
            className={`rounded-2xl overflow-hidden relative ${
              isDark ? 'bg-white/5 border border-white/10' : 'bg-gray-50 border border-gray-200'
            }`}
          >
            <div className="absolute inset-y-0 left-0 w-1 bg-blue-500" />
            <div className="pl-3 pr-3 pt-2 pb-3">
              <button
                type="button"
                onClick={() => setShowDrivers((v) => !v)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium touch-target ${
                  isDark ? 'bg-white/5' : 'bg-gray-100'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-blue-400" />
                  <span>Drivers ({drivers.length})</span>
                </span>
                <span className={`text-xs ${mutedText}`}>{showDrivers ? 'Hide' : 'Show'}</span>
              </button>
              {showDrivers && (
                <ul className="mt-2 space-y-2">
                  {drivers.map((u) => (
                    <li
                      key={u.user_id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15`}
                    >
                      <div>
                        <p className="font-medium text-sm">{u.name || '—'}</p>
                        <p className={`text-xs ${mutedText}`}>{u.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {u.user_id !== currentUserId && (
                          <button
                            type="button"
                            disabled={deletingId === u.user_id}
                            onClick={() => void deleteUser(u)}
                            className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600/90 text-white touch-target disabled:opacity-50"
                          >
                            {deletingId === u.user_id ? 'Removing…' : 'Remove'}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                  {drivers.length === 0 && (
                    <li className={`text-sm p-2 ${mutedText}`}>No drivers on this contract.</li>
                  )}
                </ul>
              )}
            </div>
          </div>
        </div>
      </section>
      <section className="lg:w-1/2 space-y-8">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Invite Team Members</h2>
          {results.length > 0 ? (
            <div className="space-y-4">
              <div
                className={`rounded-xl border p-4 ${
                  isDark ? 'bg-green-500/10 border-green-500/30' : 'bg-green-50 border-green-200'
                }`}
              >
                <p className={`text-sm font-semibold ${isDark ? 'text-green-300' : 'text-green-800'}`}>
                  {results.filter((r) => r.inviteKey).length} invite(s) processed
                </p>
              </div>
              <ul className="space-y-2">
                {results.map((r) => (
                  <li
                    key={r.email}
                    className={`rounded-xl border p-3 ${
                      r.inviteKey ? 'bg-white/5 border-white/10' : 'bg-red-500/10 border-red-500/30'
                    }`}
                  >
                    <p className="text-sm font-medium">{r.email}</p>
                    {r.error && <p className="text-xs text-ems-red mt-1">{r.error}</p>}
                    {r.inviteKey && <p className="text-[10px] text-gray-500 mt-1">Key: {r.inviteKey}</p>}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  setResults([])
                  setRaw('')
                }}
                className="text-sm text-ems-red font-medium"
              >
                Invite more
              </button>
            </div>
          ) : (
            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div>
                <label className={labelClass}>Emails</label>
                <textarea
                  value={raw}
                  onChange={(e) => setRaw(e.target.value)}
                  placeholder="Paste emails separated by commas or newlines..."
                  rows={3}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1">
                  <label className={labelClass}>Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'driver' | 'manager')}
                    className={`w-full ${selectClass} rounded-xl px-4 py-2 text-sm`}
                  >
                    <option value="driver" style={optionStyle}>
                      EMS Driver
                    </option>
                    <option value="manager" style={optionStyle}>
                      EMS Manager
                    </option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={submitting || parsed.length === 0}
                    className="w-full sm:w-auto px-8 py-2 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-60 text-sm h-[42px]"
                  >
                    {submitting
                      ? `Sending… ${progress.done}/${progress.total}`
                      : `Send ${parsed.length || ''} Invites`}
                  </button>
                </div>
              </div>
              {inviteError && <p className="text-ems-red text-sm">{inviteError}</p>}
            </form>
          )}
        </div>
        <PendingInvitesPanel
          authFetch={authFetch}
          contractId={contractId}
          isDark={isDark}
          mutedText={mutedText}
          subtleText={subtleText}
          refreshNonce={inviteListNonce}
        />
      </section>
    </div>
  )
}

function ShiftMapTab({
  authFetch,
  contractId,
  isAdmin,
  isDark,
  selectClass,
  optionStyle,
  cardClass,
  mutedText,
}: {
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  contractId: string
  isAdmin: boolean
  isDark: boolean
  selectClass: string
  optionStyle: CSSProperties
  cardClass: string
  mutedText: string
}) {
  const [users, setUsers] = useState<ApiUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [listError, setListError] = useState('')
  const [selectedUserId, setSelectedUserId] = useState('')
  const [shifts, setShifts] = useState<ShiftMapPayload['shifts']>([])
  const [loadingShifts, setLoadingShifts] = useState(false)
  const [shiftsError, setShiftsError] = useState('')
  const [selectedShiftId, setSelectedShiftId] = useState('')
  const [mapPayload, setMapPayload] = useState<ShiftMapPayload | null>(null)
  const [loadingMap, setLoadingMap] = useState(false)
  const [mapError, setMapError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoadingUsers(true)
      setListError('')
      try {
        const resp = await authFetch('/users')
        if (!resp.ok) throw new Error((await resp.text()) || 'Unable to load users')
        const rows = (await resp.json()) as ApiUser[]
        if (!cancelled) setUsers(rows)
      } catch (err) {
        if (!cancelled) setListError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoadingUsers(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch])

  const filtered = useMemo(() => {
    if (!isAdmin || !contractId) return users
    return users.filter((u) => u.contract_id === contractId)
  }, [users, isAdmin, contractId])

  const mapUserChoices = useMemo(
    () => filtered.filter((u) => u.user_type === 'driver' || u.user_type === 'manager'),
    [filtered],
  )

  useEffect(() => {
    if (!selectedUserId) {
      setShifts([])
      setSelectedShiftId('')
      setMapPayload(null)
      setShiftsError('')
      return
    }
    let cancelled = false
    ;(async () => {
      setLoadingShifts(true)
      setShiftsError('')
      setSelectedShiftId('')
      setMapPayload(null)
      try {
        const resp = await authFetch(
          `/users/${encodeURIComponent(selectedUserId)}/shift-map?limitShifts=100`,
        )
        if (!resp.ok) throw new Error((await resp.text()) || 'Unable to load shifts')
        const data = (await resp.json()) as ShiftMapPayload
        if (!cancelled) setShifts(data.shifts)
      } catch (err) {
        if (!cancelled) {
          setShifts([])
          setShiftsError(toErrorMessage(err))
        }
      } finally {
        if (!cancelled) setLoadingShifts(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch, selectedUserId])

  useEffect(() => {
    if (!selectedUserId || !selectedShiftId) {
      if (!selectedShiftId) setMapPayload(null)
      return
    }
    let cancelled = false
    ;(async () => {
      setLoadingMap(true)
      setMapError('')
      try {
        const resp = await authFetch(
          `/users/${encodeURIComponent(
            selectedUserId,
          )}/shift-map?shiftId=${encodeURIComponent(selectedShiftId)}`,
        )
        if (!resp.ok) throw new Error((await resp.text()) || 'Unable to load map')
        const data = (await resp.json()) as ShiftMapPayload
        if (!cancelled) setMapPayload(data)
      } catch (err) {
        if (!cancelled) {
          setMapPayload(null)
          setMapError(toErrorMessage(err))
        }
      } finally {
        if (!cancelled) setLoadingMap(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [authFetch, selectedUserId, selectedShiftId])

  if (loadingUsers) {
    return <div className={`${cardClass} p-4 text-sm ${mutedText}`}>Loading users…</div>
  }
  if (listError) {
    return <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-ems-red">{listError}</div>
  }

  return (
    <section className="space-y-4">
      <p className={`text-sm ${mutedText}`}>
        Choose a team member and one of their shifts. The map shows only that shift&apos;s routes,
        telemetry, and hospital geofences.
      </p>
      <div className={`rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 p-4`}>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className={`block text-xs mb-1.5 font-medium ${mutedText}`} htmlFor="shift-map-user">
              User
            </label>
            <select
              id="shift-map-user"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-ems-red ${selectClass}`}
            >
              <option value="" style={optionStyle}>
                Select a user…
              </option>
              {mapUserChoices.map((u) => (
                <option key={u.user_id} value={u.user_id} style={optionStyle}>
                  {u.name || u.email} ({u.user_type})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`block text-xs mb-1.5 font-medium ${mutedText}`} htmlFor="shift-map-shift">
              Shift
            </label>
            <select
              id="shift-map-shift"
              value={selectedShiftId}
              onChange={(e) => setSelectedShiftId(e.target.value)}
              disabled={!selectedUserId || loadingShifts || shifts.length === 0}
              className={`w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-ems-red ${selectClass} disabled:opacity-50`}
            >
              <option value="" style={optionStyle}>
                {loadingShifts ? 'Loading shifts…' : shifts.length === 0 ? 'No shifts' : 'Select a shift…'}
              </option>
              {shifts.map((s) => (
                <option key={s.shift_id} value={s.shift_id} style={optionStyle}>
                  {formatShiftOptionLabel(s)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {shiftsError ? (
          <p className="mt-3 text-sm text-ems-red">{shiftsError}</p>
        ) : null}
      </div>
      {!selectedUserId ? (
        <p className={`text-sm ${mutedText}`}>Select a user to load their recent shifts.</p>
      ) : loadingShifts ? (
        <p className={`text-sm ${mutedText}`}>Loading shifts…</p>
      ) : !selectedShiftId ? (
        <p className={`text-sm ${mutedText}`}>
          {shifts.length === 0
            ? 'This user has no recorded shifts in the list window.'
            : 'Select a shift to load the map.'}
        </p>
      ) : loadingMap ? (
        <p className={`text-sm ${mutedText}`}>Loading map…</p>
      ) : mapError ? (
        <p className="text-sm text-ems-red">{mapError}</p>
      ) : mapPayload ? (
        <div className="space-y-3">
          <p className={`text-xs ${mutedText}`}>
            Shift · Routes: {mapPayload.routes.length} · Pings: {mapPayload.telemetry.length} ·
            Hospitals: {mapPayload.hospitals.length}
          </p>
          <UserShiftMap
            hospitals={mapPayload.hospitals}
            routes={mapPayload.routes}
            telemetry={mapPayload.telemetry}
            isDark={isDark}
          />
        </div>
      ) : (
        <p className={`text-sm ${mutedText}`}>No map data for this shift.</p>
      )}
    </section>
  )
}

/* ─── Diversion Tab ───────────────────────────────────────── */

function DiversionTab({
  authFetch,
  isDark,
  selectClass,
  optionStyle,
  cardClass,
  mutedText,
}: {
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  isDark: boolean
  selectClass: string
  optionStyle: CSSProperties
  cardClass: string
  mutedText: string
}) {
  const [hospitals, setHospitals] = useState<ApiHospital[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [specialties, setSpecialties] = useState<ApiSpecialty[]>([])
  const [loadingH, setLoadingH] = useState(true)
  const [loadingS, setLoadingS] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(false)
  const [toastFading, setToastFading] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoadingH(true)
      setError('')
      try {
        const resp = await authFetch('/hospitals')
        if (!resp.ok) {
          const body = await resp.text().catch(() => '')
          const snippet = body ? `: ${body.slice(0, 240)}` : ''
          throw new Error(`Failed to load hospitals (${resp.status}) from ${resp.url}${snippet}`)
        }
        const payload = (await resp.json()) as ApiHospital[] | { hospitals?: ApiHospital[]; rows?: ApiHospital[] }
        const rows = Array.isArray(payload) ? payload : (payload.hospitals ?? payload.rows ?? [])
        if (cancelled) return
        setHospitals(rows)
        if (rows[0]?.hospital_id) setSelectedId(rows[0].hospital_id)
      } catch (err) {
        if (!cancelled) setError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoadingH(false)
      }
    })()
    return () => { cancelled = true }
  }, [authFetch])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    ;(async () => {
      setLoadingS(true)
      setError('')
      try {
        const resp = await authFetch(`/hospitals/${encodeURIComponent(selectedId)}/specialties`)
        if (!resp.ok) throw new Error((await resp.text()) || 'Failed to load specialties')
        const rows = (await resp.json()) as ApiSpecialty[]
        if (!cancelled) setSpecialties(rows)
      } catch (err) {
        if (!cancelled) setError(toErrorMessage(err))
      } finally {
        if (!cancelled) setLoadingS(false)
      }
    })()
    return () => { cancelled = true }
  }, [authFetch, selectedId])

  const currentHospital = useMemo(
    () => hospitals.find((h) => h.hospital_id === selectedId) ?? null,
    [hospitals, selectedId],
  )

  const showToast = useCallback(() => {
    setToast(true)
    setToastFading(false)
    const t1 = window.setTimeout(() => setToastFading(true), 1500)
    const t2 = window.setTimeout(() => { setToast(false); setToastFading(false) }, 2000)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  const update = async (key: string, value: number) => {
    if (!selectedId) return
    setError('')
    const diversionStatus = value === 1 ? 'open' : value === 0 ? 'divert' : 'closed'
    try {
      const resp = await authFetch(
        `/hospitals/${encodeURIComponent(selectedId)}/specialties/${encodeURIComponent(key)}`,
        { method: 'PUT', body: JSON.stringify({ diversionStatus }) },
      )
      if (!resp.ok) throw new Error((await resp.text()) || 'Failed to update')
      setSpecialties((prev) =>
        prev.map((row) =>
          row.specialty_key === key ? { ...row, diversion_status: diversionStatus } : row,
        ),
      )
      showToast()
    } catch (err) {
      setError(toErrorMessage(err))
    }
  }

  if (loadingH) {
    return <div className={`${cardClass} p-4 text-sm ${mutedText}`}>Loading hospitals…</div>
  }
  if (error && hospitals.length === 0) {
    return <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-ems-red">{error}</div>
  }

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Diversion Status</h2>
          <p className={`text-sm ${isDark ? 'text-white/70' : 'text-gray-600'}`}>
            Adjust diversion by hospital and specialty.
          </p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className={`${selectClass} rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ems-red`}
        >
          {hospitals.map((h) => (
            <option key={h.hospital_id} value={h.hospital_id} style={optionStyle}>
              {h.hospital_name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-ems-red">{error}</div>
      )}

      {currentHospital && (
        <div className={`p-4 ${cardClass}`}>
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="text-sm font-semibold">{currentHospital.hospital_name}</p>
            <p className={`text-xs ${isDark ? 'text-white/50' : 'text-gray-400'}`}>
              Current offload time: {currentHospital.er_wall_time_minutes} min
            </p>
          </div>

          {loadingS ? (
            <p className={`text-sm ${mutedText}`}>Loading specialties…</p>
          ) : specialties.length === 0 ? (
            <p className={`text-sm ${mutedText}`}>No specialty data for this hospital.</p>
          ) : (
            <ul className="space-y-3">
              {specialties.map((s) => {
                const isOpen = s.diversion_status === 'open'
                const isDivert = s.diversion_status === 'divert'
                const isClosed = s.diversion_status === 'closed'
                return (
                  <li
                    key={s.specialty_key}
                    className={`flex items-center justify-between p-4 rounded-xl border ${
                      isDark ? 'bg-white/5 border-white/10' : 'bg-white border-gray-200'
                    }`}
                  >
                    <div>
                      <span className="font-medium capitalize">{s.specialty_key}</span>
                      {s.specialty_level && (
                        <span className={`ml-2 text-xs ${mutedText}`}>{s.specialty_level}</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => update(s.specialty_key, 1)}
                        className={`px-3 py-2 rounded-lg text-sm font-medium touch-target ${
                          isOpen ? 'bg-green-600 text-white' : isDark ? 'bg-white/10' : 'bg-gray-200'
                        }`}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => update(s.specialty_key, 0)}
                        className={`px-3 py-2 rounded-lg text-sm font-medium touch-target ${
                          isDivert ? 'bg-amber-600 text-white' : isDark ? 'bg-white/10' : 'bg-gray-200'
                        }`}
                      >
                        Divert
                      </button>
                      <button
                        type="button"
                        onClick={() => update(s.specialty_key, -1)}
                        className={`px-3 py-2 rounded-lg text-sm font-medium touch-target ${
                          isClosed ? 'bg-red-600 text-white' : isDark ? 'bg-white/10' : 'bg-gray-200'
                        }`}
                      >
                        Closed
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-24 left-0 right-0 px-4 flex justify-center z-40 pointer-events-none">
          <div
            className={`max-w-sm w-full rounded-2xl px-4 py-3 shadow-lg border transition-opacity duration-500 ${
              toastFading ? 'opacity-0' : 'opacity-100'
            } bg-green-600 text-white border-green-400/60`}
          >
            <p className="text-sm font-semibold text-center">
              Diversion status updated successfully
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
