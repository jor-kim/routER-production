import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { confirmSignUp, resendSignUpCode } from 'aws-amplify/auth'

export function VerifyEmail() {
  const location = useLocation()
  const navigate = useNavigate()
  const emailFromState = (location.state as { email?: string })?.email ?? ''

  const [email, setEmail] = useState(emailFromState)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [resent, setResent] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!email.trim()) {
      setError('Enter your email address')
      return
    }
    if (!code.trim()) {
      setError('Enter the verification code')
      return
    }

    setSubmitting(true)
    try {
      await confirmSignUp({
        username: email.trim().toLowerCase(),
        confirmationCode: code.trim(),
      })
      navigate('/login', {
        state: { message: 'Email verified! You can now log in.' },
        replace: true,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleResend = async () => {
    if (!email.trim()) {
      setError('Enter your email to resend the code')
      return
    }
    setError('')
    try {
      await resendSignUpCode({ username: email.trim().toLowerCase() })
      setResent(true)
      setTimeout(() => setResent(false), 4000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend code.')
    }
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-12">
      <Link to="/signup" className="text-white/70 text-sm mb-8 touch-target inline-block">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold mb-2">Verify your email</h1>
      <p className="text-white/80 text-sm mb-8">
        We sent a verification code to{' '}
        {emailFromState ? (
          <span className="font-medium text-white">{emailFromState}</span>
        ) : (
          'your email'
        )}
        . Enter it below.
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
          <span className="text-sm text-white/70 block mb-1">Verification code</span>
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
        {error && <p className="text-ems-red text-sm">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-4 rounded-xl bg-ems-red font-semibold touch-target disabled:opacity-50"
        >
          {submitting ? 'Verifying…' : 'Verify email'}
        </button>
      </form>

      <button
        type="button"
        onClick={handleResend}
        className="mt-4 text-center text-sm text-white/70 hover:text-white touch-target w-full"
      >
        {resent ? 'Code resent!' : "Didn't get a code? Resend"}
      </button>

      <p className="mt-6 text-center text-sm text-white/70">
        Already verified?{' '}
        <Link to="/login" className="text-ems-red font-medium">
          Log in
        </Link>
      </p>
    </div>
  )
}
