import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAsync } from '../lib/useAsync'
import { useTheme } from '../context/ThemeContext'
import { useAuth } from '../context/AuthContext'

type ApiContract = {
  contract_id: string
  agency_name: string
  price_per_ambulance: number | null
  start_date: string | null
  end_date: string | null
  max_users: number | null
  current_num_users: number
  main_contact_email: string
  created_at: string
}

export function AdminContracts() {
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const { authFetch } = useAuth()
  const [contracts, setContracts] = useState<ApiContract[]>([])
  const [loadError, setLoadError] = useState('')
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null)

  const [agencyName, setAgencyName] = useState('')
  const [price, setPrice] = useState('150')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [maxUsers, setMaxUsers] = useState('12')
  const [contactEmail, setContactEmail] = useState('')
  const [submitted, setSubmitted] = useState<{
    contract: ApiContract
    inviteKey: string
    inviteEmail?: string
    emailSent?: boolean
    emailError?: string | null
  } | null>(null)

  // IMPORTANT: keep the async function stable so we don't re-run the effect on every render.
  const loadContractsFn = useCallback(async () => {
    const resp = await authFetch('/contracts')
    return (await resp.json()) as ApiContract[]
  }, [authFetch])

  const { run: loadContracts, loading: loadingContracts } = useAsync(loadContractsFn)

  const { run: createContract, loading: creating, error: createError, setError: setCreateError } = useAsync(
    async () => {
      const resp = await authFetch('/contracts', {
        method: 'POST',
        body: JSON.stringify({
          agencyName: agencyName.trim(),
          mainContactEmail: contactEmail.trim(),
          pricePerAmbulance: Number(price),
          startDate: startDate || null,
          endDate: endDate || null,
          maxUsers: Number(maxUsers),
        }),
      })
      if (!resp.ok) throw new Error((await resp.text()) || 'Failed to create contract')
      return (await resp.json()) as {
        contract: ApiContract
        inviteKey: string
        inviteEmail?: string
        emailSent?: boolean
        emailError?: string | null
      }
    },
  )

  const inputClass = `w-full px-4 py-3 rounded-xl focus:outline-none focus:ring-2 focus:ring-ems-red ${
    isDark
      ? 'bg-white/10 border border-white/20 text-white placeholder-white/40'
      : 'bg-white border border-gray-300 text-gray-900 placeholder-gray-400'
  }`
  const labelClass = `text-sm block mb-1 ${isDark ? 'text-white/70' : 'text-gray-600'}`
  const cardClass = `rounded-2xl bg-white dark:bg-[#1a1a2e] border border-slate-200 dark:border-white/15 p-4`

  useEffect(() => {
    ;(async () => {
      setLoadError('')
      const list = await loadContracts()
      if (!list) {
        setLoadError('Failed to load contracts from the backend.')
        return
      }
      setContracts(list)
    })()
  }, [loadContracts])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!agencyName.trim() || !contactEmail.trim()) return
    setCreateError('')
    const result = await createContract()
    if (!result) return
    setSubmitted(result)
    setContracts((prev) => [result.contract, ...prev])
  }

  const resetForm = () => {
    setSubmitted(null)
    setAgencyName('')
    setPrice('150')
    setStartDate('')
    setEndDate('')
    setMaxUsers('12')
    setContactEmail('')
  }

  const submittedInviteKey = submitted?.inviteKey ?? ''
  const submittedAgencyName = submitted?.contract.agency_name ?? ''

  const contractCountLabel = useMemo(() => {
    if (loadingContracts) return 'Loading…'
    return `Created contracts (${contracts.length})`
  }, [contracts.length, loadingContracts])

  const selectedContract = useMemo(() => 
    contracts.find(c => c.contract_id === selectedContractId), 
    [contracts, selectedContractId]
  )

  return (
    <div className="space-y-6 max-w-7xl mx-auto w-full px-4 md:px-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Left side: Form and List */}
        <div className="flex-1 space-y-6">
          <h2 className="text-lg font-semibold">Add Contract</h2>

          {submitted ? (
            <div className={`rounded-xl border p-5 space-y-3 ${
              isDark ? 'bg-green-500/10 border-green-500/30' : 'bg-green-50 border-green-200'
            }`}>
              <p className={`text-sm font-semibold ${isDark ? 'text-green-300' : 'text-green-800'}`}>
                Contract created for {submittedAgencyName}
              </p>
              <div className={cardClass}>
                <p className={labelClass}>Invite key (share with main contact)</p>
                <p className="font-mono text-lg break-all">{submittedInviteKey}</p>
              </div>
              <div className={cardClass}>
                <p className={labelClass}>Signup link</p>
                <p className="text-sm break-all">
                  {window.location.origin}/signup?key={submittedInviteKey}
                </p>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="text-sm text-ems-red font-medium"
              >
                Create another
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <label className="block">
                <span className={labelClass}>Agency / contract name</span>
                <input
                  type="text"
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder="Metro EMS Agency"
                  required
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Main contact email</span>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="contact@agency.com"
                  required
                  className={inputClass}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={labelClass}>Start date</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>End date</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className={labelClass}>Max users</span>
                  <input
                    type="number"
                    min="1"
                    value={maxUsers}
                    onChange={(e) => setMaxUsers(e.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Price / ambulance / month</span>
                  <input
                    type="number"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className={inputClass}
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-60"
              >
                {creating ? 'Creating…' : 'Create contract'}
              </button>
              {createError && <p className="text-ems-red text-sm">{createError}</p>}
            </form>
          )}

          {contracts.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold mb-3">{contractCountLabel}</h3>
              {loadError && <p className="text-ems-red text-sm mb-2">{loadError}</p>}
              <ul className="space-y-2">
                {contracts.map((c) => (
                  <li 
                    key={c.contract_id} 
                    className={`${cardClass} cursor-pointer transition-all ${
                      selectedContractId === c.contract_id 
                        ? 'ring-2 ring-ems-red bg-ems-red/5' 
                        : 'hover:border-slate-400 dark:hover:border-white/30'
                    }`}
                    onClick={() => setSelectedContractId(c.contract_id)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium">{c.agency_name}</p>
                        <p className={`text-xs ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
                          {c.main_contact_email}
                        </p>
                      </div>
                      <code className={`text-[10px] font-mono ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
                        {c.contract_id.slice(0, 8)}...
                      </code>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Right side: Contract Details */}
        <div className="lg:w-80 xl:w-96 flex-shrink-0">
          <div className="sticky top-6">
            <h2 className="text-lg font-semibold mb-4">Contract Details</h2>
            {selectedContract ? (
              <div className="space-y-4">
                <div className={cardClass}>
                  <p className={labelClass}>Contract dates</p>
                  <p className="font-medium">
                    {selectedContract.start_date ?? '—'} – {selectedContract.end_date ?? '—'}
                  </p>
                </div>
                <div className={cardClass}>
                  <p className={labelClass}>Price per ambulance</p>
                  <p className="font-medium">
                    ${selectedContract.price_per_ambulance ?? 0}
                    <span className={`text-xs ${isDark ? 'text-white/50' : 'text-gray-500'}`}> /month</span>
                  </p>
                </div>
                <div className={cardClass}>
                  <p className={labelClass}>Usage</p>
                  <p className="font-medium">
                    {selectedContract.current_num_users} of {selectedContract.max_users ?? '—'} slots
                  </p>
                  <div className="w-full bg-gray-200 dark:bg-white/10 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div 
                      className="bg-ems-red h-full transition-all duration-500" 
                      style={{ width: `${Math.min(100, (selectedContract.current_num_users / (selectedContract.max_users || 1)) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className={cardClass}>
                  <p className={labelClass}>Estimated monthly total</p>
                  <p className="text-2xl font-bold text-ems-red">
                    ${(selectedContract.current_num_users * (selectedContract.price_per_ambulance ?? 0)).toLocaleString()}
                  </p>
                </div>
                <div className={cardClass}>
                  <p className={labelClass}>Full Contract ID</p>
                  <code className="text-[10px] break-all">{selectedContract.contract_id}</code>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-white/10 p-8 text-center">
                <p className={`text-sm ${isDark ? 'text-white/40' : 'text-gray-400'}`}>
                  Select a contract from the list to view its detailed performance and billing data.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
