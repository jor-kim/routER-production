import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { confirmSignIn } from 'aws-amplify/auth'
import { useAuth } from '../context/AuthContext'

const PENDING_REG_KEY = 'router-pending-registration'

export function NewPasswordRequired() {
  const navigate = useNavigate()
  const location = useLocation()
  const emailFromState = (location.state as { email?: string })?.email ?? ''

  const [email] = useState(emailFromState)
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const { completeRegistration, loadProfile, logout } = useAuth()

  useEffect(() => {
    if (!emailFromState) {
      // This page only makes sense if reached from Login after a signIn challenge.
      navigate('/login', { replace: true })
    }
  }, [emailFromState, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!newPassword) {
      setError('Enter a new password')
      return
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }

    setSubmitting(true)
    try {
      const { nextStep } = await confirmSignIn({ challengeResponse: newPassword })
      if (nextStep.signInStep !== 'DONE') {
        setError(`Unexpected sign-in step: ${nextStep.signInStep}`)
        return
      }

      const pending = localStorage.getItem(PENDING_REG_KEY)
      if (pending) {
        const { key, name } = JSON.parse(pending) as { key: string; name: string }
        await completeRegistration(key, name)
      } else {
        const ok = await loadProfile()
        if (!ok) {
          await logout()
          setError(
            'Password updated, but no app profile exists yet. Please sign up using a valid invite link/key.',
          )
          return
        }
      }

      navigate('/wait-times', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to set new password. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-12">
      <Link to="/login" className="text-white/70 text-sm mb-8 touch-target inline-block">
        ← Back to login
      </Link>
      <h1 className="text-2xl font-bold mb-2">Set a new password</h1>
      <p className="text-white/80 text-sm mb-8">
        Your account for <span className="font-medium text-white">{email}</span> requires a new password before you can
        continue.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">New password</span>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 pr-12 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red"
              autoComplete="new-password"
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white/80 p-1"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              )}
            </button>
          </div>
          <p className="text-xs text-white/50 mt-1">Min 8 characters, uppercase, lowercase, and a number</p>
        </label>

        {error && <p className="text-ems-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-50"
        >
          {submitting ? 'Saving…' : 'Save new password'}
        </button>
      </form>
    </div>
  )
}

