import { useState, useEffect, useRef, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { signUp } from 'aws-amplify/auth'
import { useAuth } from '../context/AuthContext'
import { apiFetch, parseResponseOrThrow } from '../lib/apiClient'

const PENDING_REG_KEY = 'router-pending-registration'

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
}

function buildAppSignUpUrl(key: string, email: string): string {
  const params = new URLSearchParams()
  if (key) params.set('key', key.trim())
  if (email) params.set('email', email.trim())
  return `routerapp://signup?${params.toString()}`
}

export function SignUp() {
  const [searchParams] = useSearchParams()
  const keyFromUrl = searchParams.get('key') ?? ''
  const emailFromUrl = searchParams.get('email') ?? ''

  const emailLocked = emailFromUrl.trim().length > 0
  const keyLocked = keyFromUrl.trim().length > 0

  const [email, setEmail] = useState(emailFromUrl)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [name, setName] = useState('')
  const [key, setKey] = useState(keyFromUrl)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { user } = useAuth()
  const navigate = useNavigate()
  const appLinkOpenedRef = useRef(false)

  const appSignUpHref = useMemo(() => buildAppSignUpUrl(keyFromUrl, emailFromUrl), [keyFromUrl, emailFromUrl])

  useEffect(() => {
    if (keyFromUrl) setKey(keyFromUrl)
  }, [keyFromUrl])

  useEffect(() => {
    if (emailFromUrl) setEmail(emailFromUrl)
  }, [emailFromUrl])

  // On mobile, invite links hit the web first — try opening the native app with the same params.
  useEffect(() => {
    if (appLinkOpenedRef.current) return
    if (!keyFromUrl.trim()) return
    if (!isMobileBrowser()) return
    appLinkOpenedRef.current = true
    window.location.href = appSignUpHref
  }, [keyFromUrl, appSignUpHref])

  useEffect(() => {
    if (user) navigate('/wait-times', { replace: true })
  }, [navigate, user])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!name.trim() || !email.trim()) {
      setError('Fill in name and email')
      return
    }
    if (!password) {
      setError('Enter a password')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters')
      return
    }

    const keyUpper = key.trim().toUpperCase()
    if (!keyUpper) {
      setError('Enter your sign-up key')
      return
    }

    setSubmitting(true)
    try {
      const validateResp = await apiFetch('/auth/validate-key', {
        method: 'POST',
        body: JSON.stringify({ key: keyUpper }),
      })
      await parseResponseOrThrow(validateResp)

      await signUp({
        username: email.trim().toLowerCase(),
        password,
        options: {
          userAttributes: {
            email: email.trim().toLowerCase(),
            name: name.trim(),
          },
        },
      })

      // Persist across refresh/tab-close so /auth/register can still run after email verification.
      localStorage.setItem(
        PENDING_REG_KEY,
        JSON.stringify({ key: keyUpper, name: name.trim() }),
      )

      navigate('/verify-email', { state: { email: email.trim().toLowerCase() } })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-up failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-12">
      <Link to="/" className="text-white/70 text-sm mb-8 touch-target inline-block">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold mb-2">Sign up</h1>
      <p className="text-white/80 text-sm mb-8">Create an account with a valid invite key.</p>

      {keyFromUrl.trim() && isMobileBrowser() && (
        <div className="mb-6 rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-sm text-white/90">
          <p className="font-medium mb-2">Using the routER app?</p>
          <p className="text-white/70 text-xs mb-3">
            We tried to open the app with your invite. If you’re still here, tap below or continue signing up on the web.
          </p>
          <a
            href={appSignUpHref}
            className="inline-flex w-full justify-center py-3 rounded-xl bg-white/15 border border-white/25 font-semibold text-white touch-target"
          >
            Open in app
          </a>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">Full name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Jane Smith"
            className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red"
            autoComplete="name"
          />
        </label>
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">
            Email
            {emailLocked && (
              <span className="text-white/45 font-normal ml-2">(from invite — locked)</span>
            )}
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => !emailLocked && setEmail(e.target.value)}
            readOnly={emailLocked}
            placeholder="you@example.com"
            className={`w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red ${
              emailLocked ? 'opacity-80 cursor-not-allowed' : ''
            }`}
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
          <p className="text-xs text-white/50 mt-1">
            Min 8 characters, uppercase, lowercase, and a number
          </p>
        </label>
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">
            Sign-up key (required)
            {keyLocked && (
              <span className="text-white/45 font-normal ml-2">(from invite — locked)</span>
            )}
          </span>
          <input
            type="text"
            value={key}
            onChange={(e) => !keyLocked && setKey(e.target.value)}
            readOnly={keyLocked}
            placeholder="From invite email or URL"
            className={`w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red font-mono uppercase ${
              keyLocked ? 'opacity-80 cursor-not-allowed' : ''
            }`}
          />
        </label>
        {error && <p className="text-ems-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-50"
        >
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-white/70">
        Already have an account?{' '}
        <Link to="/login" className="text-ems-red font-medium">
          Log in
        </Link>
      </p>
    </div>
  )
}
