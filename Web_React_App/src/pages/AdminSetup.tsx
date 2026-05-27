import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useAsync } from '../lib/useAsync'
import { PendingInvitesPanel } from '../components/PendingInvitesPanel'

type InviteRole = 'manager' | 'driver'

type ApiContract = {
  contract_id: string
  agency_name: string
  current_num_users: number
  max_users: number | null
}

function generateKey() {
  return (
    'KEY-' +
    Math.random().toString(36).slice(2, 6).toUpperCase() +
    '-' +
    Math.random().toString(36).slice(2, 8).toUpperCase()
  )
}

export function AdminSetup() {
  const { user, authFetch } = useAuth()
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  const [role, setRole] = useState<InviteRole>('driver')
  const [contracts, setContracts] = useState<ApiContract[]>([])
  const [contractId, setContractId] = useState<string>('')
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [generatedKey, setGeneratedKey] = useState('')
  const [error, setError] = useState('')
  const [inviteListNonce, setInviteListNonce] = useState(0)

  if (user?.type !== 0) return null

  const mutedText = isDark ? 'text-white/60' : 'text-gray-500'
  const subtleText = isDark ? 'text-white/70' : 'text-gray-600'

  const inputClass = `w-full px-4 py-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-ems-red ${
    isDark
      ? 'bg-white/10 border border-white/20 text-white placeholder-white/40'
      : 'bg-white border border-gray-300 text-gray-900 placeholder-gray-400'
  }`
  const labelClass = `text-sm block mb-1 ${isDark ? 'text-white/70' : 'text-gray-600'}`
  const optionStyle: CSSProperties = isDark
    ? { backgroundColor: '#16213e', color: '#ffffff' }
    : { backgroundColor: '#ffffff', color: '#111827' }

  const loadContractsFn = useCallback(async () => {
    const resp = await authFetch('/contracts')
    if (!resp.ok) throw new Error((await resp.text()) || 'Failed to load contracts')
    const rows = (await resp.json()) as ApiContract[]
    return rows.map((c) => ({
      contract_id: c.contract_id,
      agency_name: c.agency_name,
      current_num_users: c.current_num_users ?? 0,
      max_users: c.max_users ?? null,
    }))
  }, [authFetch])

  const { run: loadContracts, loading: loadingContracts } = useAsync(loadContractsFn)

  const inviteUserFn = useCallback(async () => {
    if (!contractId) throw new Error('Select a contract first')
    const resp = await authFetch(`/contracts/${encodeURIComponent(contractId)}/invite`, {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), userType: role }),
    })
    const text = await resp.text()
    if (!resp.ok) {
      let message = text || `Failed to create invite (${resp.status})`
      try {
        const j = JSON.parse(text) as { error?: string }
        if (typeof j.error === 'string' && j.error.length > 0) message = j.error
      } catch {
        /* use message as-is */
      }
      throw new Error(message)
    }
    return text ? (JSON.parse(text) as { inviteKey: string }) : { inviteKey: '' }
  }, [authFetch, contractId, email, role])

  const { run: inviteUser, loading: inviting, error: inviteRunError } = useAsync(inviteUserFn)

  useEffect(() => {
    ;(async () => {
      setError('')
      const rows = await loadContracts()
      if (!rows) {
        setError('Failed to load contracts from the backend.')
        return
      }
      setContracts(rows)
      if (!contractId && rows[0]?.contract_id) setContractId(rows[0].contract_id)
    })()
  }, [loadContracts]) // contractId is set inside after initial load

  const selectedContractLabel = useMemo(() => {
    const c = contracts.find((x) => x.contract_id === contractId)
    return c ? `${c.agency_name} (${c.current_num_users}/${c.max_users ?? '—'})` : ''
  }, [contracts, contractId])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setError('')
    const res = await inviteUser()
    if (!res) return
    setGeneratedKey(res.inviteKey || generateKey())
    setSubmitted(true)
    setInviteListNonce((n) => n + 1)
  }

  const refreshContracts = useCallback(async () => {
    const rows = await loadContracts()
    if (rows) setContracts(rows)
  }, [loadContracts])

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Invite User</h2>

      {submitted ? (
        <div className={`rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 p-4`}>
          <p className={`text-sm font-semibold mb-2 ${isDark ? 'text-green-300' : 'text-green-800'}`}>
            Invite created for {email}
          </p>
          <p className="font-mono text-lg break-all bg-black/20 px-3 py-2 rounded">
            {generatedKey}
          </p>
          <p className={`text-xs mt-2 ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
            Signup link: {window.location.origin}/signup?key={generatedKey}
          </p>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false)
              setGeneratedKey('')
              setEmail('')
            }}
            className="mt-3 text-sm text-ems-red font-medium"
          >
            Create another
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className={labelClass}>Role</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as InviteRole)}
              className={inputClass}
            >
              <option value="manager" style={optionStyle}>EMS Manager</option>
              <option value="driver" style={optionStyle}>EMS Driver</option>
            </select>
          </label>

          <label className="block">
            <span className={labelClass}>Contract</span>
            <select
              value={contractId}
              onChange={(e) => setContractId(e.target.value)}
              className={inputClass}
              // Keep enabled for admins once contracts are loaded, even if a refresh is in-flight.
              disabled={contracts.length === 0}
            >
              {contracts.length === 0 ? (
                <option value="" style={optionStyle}>
                  {loadingContracts ? 'Loading contracts…' : 'No contracts found'}
                </option>
              ) : (
                contracts.map((c) => (
                  <option key={c.contract_id} value={c.contract_id} style={optionStyle}>
                    {c.agency_name} ({c.current_num_users}/{c.max_users ?? '—'})
                  </option>
                ))
              )}
            </select>
            {selectedContractLabel && (
              <p className={`text-xs mt-1 ${isDark ? 'text-white/50' : 'text-gray-500'}`}>
                Selected: {selectedContractLabel}
              </p>
            )}
          </label>

          <label className="block">
            <span className={labelClass}>User email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@example.com"
              required
              className={inputClass}
            />
          </label>

          <button
            type="submit"
            disabled={inviting || !contractId}
            className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-60"
          >
            {inviting ? 'Generating…' : 'Generate invite'}
          </button>
          {(error || inviteRunError) && (
            <p className="text-ems-red text-sm">{error || inviteRunError}</p>
          )}
          <p className={`text-xs ${isDark ? 'text-white/50' : 'text-gray-500'}`}>
            Hospital invites aren’t supported by the backend endpoint (`POST /contracts/:id/invite`) yet.
          </p>

        </form>
      )}

      {contractId && !submitted ? (
        <PendingInvitesPanel
          authFetch={authFetch}
          contractId={contractId}
          isDark={isDark}
          mutedText={mutedText}
          subtleText={subtleText}
          refreshNonce={inviteListNonce}
          onInvitesChanged={refreshContracts}
        />
      ) : null}
    </div>
  )
}
