import { useCallback, useEffect, useState } from 'react'
import { toErrorMessage } from '../lib/uiError'

export type PendingInvite = {
  key: string
  email: string | null
  userType: string | null
  createdAt: string | null
}

type Props = {
  authFetch: (path: string, init?: RequestInit) => Promise<Response>
  contractId: string
  isDark: boolean
  mutedText: string
  subtleText: string
  /** Called after a successful revoke (e.g. refresh contract counts) */
  onInvitesChanged?: () => void
  /** Increment to refetch (e.g. after creating new invites) */
  refreshNonce?: number
}

export function PendingInvitesPanel({
  authFetch,
  contractId,
  isDark,
  mutedText,
  subtleText,
  onInvitesChanged,
  refreshNonce = 0,
}: Props) {
  const [invites, setInvites] = useState<PendingInvite[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revokingKey, setRevokingKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!contractId) return
    setLoading(true)
    setError('')
    try {
      const resp = await authFetch(`/contracts/${encodeURIComponent(contractId)}/invites`)
      if (!resp.ok) throw new Error((await resp.text()) || 'Failed to load invites')
      const data = (await resp.json()) as { invites?: PendingInvite[] }
      setInvites(data.invites ?? [])
    } catch (e) {
      setError(toErrorMessage(e))
      setInvites([])
    } finally {
      setLoading(false)
    }
  }, [authFetch, contractId])

  useEffect(() => {
    void load()
  }, [load, refreshNonce])

  const revoke = async (key: string) => {
    if (!window.confirm('Remove this invitation? The key will no longer work for sign-up.')) return
    setRevokingKey(key)
    setError('')
    try {
      const resp = await authFetch(`/contracts/${encodeURIComponent(contractId)}/invites`, {
        method: 'DELETE',
        body: JSON.stringify({ key }),
      })
      if (!resp.ok) throw new Error((await resp.text()) || 'Failed to revoke invite')
      setInvites((prev) => prev.filter((i) => i.key !== key))
      onInvitesChanged?.()
    } catch (e) {
      setError(toErrorMessage(e))
    } finally {
      setRevokingKey(null)
    }
  }

  if (!contractId) return null

  const cardClass = `rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 p-4`

  return (
    <section className={`${cardClass} p-4 space-y-3`}>
      <div>
        <h3 className="text-sm font-semibold">Pending invitations</h3>
        <p className={`text-xs mt-1 ${subtleText}`}>
          Unused invite keys for this contract. Revoke to free the slot and block sign-up with that key.
        </p>
      </div>
      {error && <p className="text-ems-red text-sm">{error}</p>}
      {loading ? (
        <p className={`text-sm ${mutedText}`}>Loading invites…</p>
      ) : invites.length === 0 ? (
        <p className={`text-sm ${mutedText}`}>No pending invitations.</p>
      ) : (
        <ul className="space-y-2">
          {invites.map((inv) => (
            <li
              key={inv.key}
              className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 rounded-lg border ${
                isDark ? 'bg-black/20 border-white/10' : 'bg-white border-gray-200'
              }`}
            >
              <div className="min-w-0">
                <p className="font-medium text-sm truncate">{inv.email ?? '—'}</p>
                <p className={`text-xs ${mutedText}`}>
                  {inv.userType ?? '—'}
                  {inv.createdAt ? ` · ${inv.createdAt}` : ''}
                </p>
                <p className={`text-[10px] font-mono truncate mt-1 ${mutedText}`} title={inv.key}>
                  {inv.key}
                </p>
              </div>
              <button
                type="button"
                disabled={revokingKey === inv.key}
                onClick={() => void revoke(inv.key)}
                className="shrink-0 px-3 py-2 rounded-lg text-sm font-medium bg-red-600/90 text-white touch-target disabled:opacity-50"
              >
                {revokingKey === inv.key ? 'Removing…' : 'Revoke'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!loading && invites.length > 0 && (
        <button
          type="button"
          onClick={() => void load()}
          className={`text-xs font-medium underline ${isDark ? 'text-white/70' : 'text-gray-600'}`}
        >
          Refresh list
        </button>
      )}
    </section>
  )
}
