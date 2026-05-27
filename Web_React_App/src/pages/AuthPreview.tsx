import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTheme } from '../context/ThemeContext'

const AUTH_PREVIEW_KEY = 'ems-auth-preview-enabled'

export function AuthPreview() {
  const { theme, toggleTheme } = useTheme()

  useEffect(() => {
    try {
      sessionStorage.setItem(AUTH_PREVIEW_KEY, '1')
    } catch {
      // ignore in demo
    }
  }, [])

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center relative">
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute top-4 right-4 text-lg leading-none text-gray-700 dark:text-white/80 touch-target px-2"
        title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      >
        {theme === 'dark' ? '☀️' : '🌙'}
      </button>

      <div className="w-20 h-20 rounded-2xl bg-ems-red flex items-center justify-center mb-6">
        <span className="text-3xl" aria-hidden>
          🚑
        </span>
      </div>

      <h1 className="text-2xl font-bold mb-2">
        <span className={theme === 'dark' ? 'text-white' : 'text-gray-900'}>rout</span>
        <span className="text-ems-red">ER</span>
      </h1>

      <p className="text-white/80 text-sm mb-10 max-w-xs">
        Optimal hospital routing by wait & travel time. For EMS personnel.
      </p>

      <div className="w-full max-w-[320px] space-y-3">
        <Link
          to="/login"
          className="block w-full py-4 rounded-xl bg-ems-red font-semibold text-center touch-target"
        >
          Log in
        </Link>
        <Link
          to="/signup"
          className="block w-full py-4 rounded-xl bg-white/10 border-2 border-white/30 font-semibold text-center touch-target"
        >
          Sign up
        </Link>
      </div>
    </div>
  )
}

