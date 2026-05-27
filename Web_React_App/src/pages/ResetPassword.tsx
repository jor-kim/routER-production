import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { confirmResetPassword } from 'aws-amplify/auth'

export function ResetPassword() {
  const location = useLocation()
  const navigate = useNavigate()
  const emailFromState = (location.state as { email?: string })?.email ?? ''

  const [email, setEmail] = useState(emailFromState)
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Enter your email address')
      return
    }
    if (!code.trim()) {
      setError('Enter the reset code')
      return
    }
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
      await confirmResetPassword({
        username: email.trim().toLowerCase(),
        confirmationCode: code.trim(),
        newPassword,
      })
      navigate('/login', {
        state: { message: 'Password reset! You can now log in with your new password.' },
        replace: true,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-12">
      <Link to="/forgot-password" className="text-white/70 text-sm mb-8 touch-target inline-block">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold mb-2">Reset password</h1>
      <p className="text-white/80 text-sm mb-8">
        Enter the code sent to{' '}
        {emailFromState ? (
          <span className="font-medium text-white">{emailFromState}</span>
        ) : (
          'your email'
        )}{' '}
        and choose a new password.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4">
        {!emailFromState && (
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
        )}
        <label className="block">
          <span className="text-sm text-white/70 block mb-1">Reset code</span>
          <input
            type="text"
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
            className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-ems-red text-center text-xl tracking-widest font-mono"
            autoComplete="one-time-code"
            maxLength={6}
          />
        </label>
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
          <p className="text-xs text-white/50 mt-1">
            Min 8 characters, uppercase, lowercase, and a number
          </p>
        </label>
        {error && <p className="text-ems-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-50"
        >
          {submitting ? 'Resetting…' : 'Reset password'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-white/70">
        Remember your password?{' '}
        <Link to="/login" className="text-ems-red font-medium">
          Log in
        </Link>
      </p>
    </div>
  )
}
