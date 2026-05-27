import { useEffect, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { signIn } from 'aws-amplify/auth'
import { useAuth } from '../context/AuthContext'
import type { UserType } from '../types'

const PENDING_REG_KEY = 'router-pending-registration'

const LANDING_BY_TYPE: Record<UserType, string> = {
  0: '/wait-times',
  1: '/wait-times',
  2: '/wait-times',
  3: '/hospital',
}

export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { user, loadProfile, completeRegistration, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const successMessage = (location.state as { message?: string })?.message

  useEffect(() => {
    if (user) navigate(LANDING_BY_TYPE[user.type] ?? '/', { replace: true })
  }, [navigate, user])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Enter your email')
      return
    }
    if (!password) {
      setError('Enter your password')
      return
    }

    setSubmitting(true)
    try {
      const { nextStep } = await signIn({
        username: email.trim().toLowerCase(),
        password,
      })

      if (nextStep.signInStep === 'DONE') {
        const pending = localStorage.getItem(PENDING_REG_KEY)
        if (pending) {
          const { key, name } = JSON.parse(pending) as { key: string; name: string }
          await completeRegistration(key, name)
        } else {
          const ok = await loadProfile()
          if (!ok) {
            await logout()
            setError(
              'Your Cognito account is signed in, but no app profile exists yet. Please use a valid invite link/key to sign up.',
            )
            return
          }
        }
      } else if (nextStep.signInStep === 'CONFIRM_SIGN_UP') {
        navigate('/verify-email', { state: { email: email.trim().toLowerCase() } })
        return
      } else if (nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') {
        navigate('/new-password', { state: { email: email.trim().toLowerCase() } })
        return
      } else {
        setError(`Unexpected sign-in step: ${nextStep.signInStep}`)
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to log in. Please try again.'

      // In browsers, CORS/network failures usually surface as a generic fetch error with no status code.
      // Amplify's auth calls ultimately rely on network requests, so this is still a useful hint.
      const isCorsLike =
        err instanceof TypeError &&
        typeof rawMsg === 'string' &&
        /(failed to fetch|networkerror|load failed|fetch)/i.test(rawMsg)

      const msg = isCorsLike
        ? 'CORS error: the browser blocked the request (check API/Cognito URLs, allowed origins, and HTTPS).'
        : rawMsg
        
      // Auto-retry: if user is already signed in, logout and let them try again
      if (typeof msg === 'string' && msg.toLowerCase().includes('already a signed in user')) {
        await logout()
        setError('Session cleared. Please try logging in again.')
        return
      }
      
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-12">
      <Link to="/" className="text-white/70 text-sm mb-8 touch-target inline-block">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold mb-2">Log in</h1>
      <p className="text-white/80 text-sm mb-8">Sign in to your routER account.</p>

      {successMessage && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-green-500/10 border border-green-500/30 text-green-400 text-sm">
          {successMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red"
            autoComplete="email"
          />
        </label>
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">Password</span>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 pr-12 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red"
              autoComplete="current-password"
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
        </label>
        {error && <p className="text-ems-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-50"
        >
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <Link
        to="/forgot-password"
        className="mt-4 text-center text-sm text-white/70 hover:text-white block"
      >
        Forgot password?
      </Link>

      <p className="mt-6 text-center text-sm text-white/70">
        Don&apos;t have an account?{' '}
        <Link to="/signup" className="text-ems-red font-medium">
          Sign up
        </Link>
      </p>
    </div>
  )
}
