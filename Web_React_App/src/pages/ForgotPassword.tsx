import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { resetPassword } from 'aws-amplify/auth'

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Enter your email address')
      return
    }

    setSubmitting(true)
    try {
      await resetPassword({ username: email.trim().toLowerCase() })
      navigate('/reset-password', {
        state: { email: email.trim().toLowerCase() },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-12">
      <Link to="/login" className="text-white/70 text-sm mb-8 touch-target inline-block">
        ← Back to login
      </Link>
      <h1 className="text-2xl font-bold mb-2">Forgot password</h1>
      <p className="text-white/80 text-sm mb-8">
        Enter your email and we&apos;ll send a code to reset your password.
      </p>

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
        {error && <p className="text-ems-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-50"
        >
          {submitting ? 'Sending…' : 'Send reset code'}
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
