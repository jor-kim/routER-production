import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme, type ThemePreference } from '../context/ThemeContext'

export function Profile() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { themePreference, setTheme } = useTheme()
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!user) return null

  return (
    <div className="p-4 max-w-lg mx-auto">
      <h1 className="text-xl font-bold mb-4">Profile</h1>

      <div className="space-y-4 mb-6">
        <div>
          <span className="text-sm text-white/70 block mb-1">Name</span>
          <div className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white/70">
            {user.name}
          </div>
        </div>
        <div>
          <span className="text-sm text-white/70 block mb-1">Email</span>
          <div className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white/70">
            {user.email}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <section className="p-4 rounded-xl bg-white/5 border border-white/10">
          <h2 className="text-sm font-semibold mb-3">Security</h2>
          <Link
            to="/change-password"
            className="text-sm text-ems-red font-medium underline underline-offset-2 touch-target inline-block"
          >
            Change password
          </Link>
        </section>

        <button
          type="button"
          onClick={async () => {
            await logout()
            navigate('/', { replace: true })
          }}
          className="w-full py-3 rounded-xl border border-white/20 font-medium touch-target"
        >
          Log out
        </button>

        <section className="p-4 rounded-xl bg-white/5 border border-white/10">
          <h2 className="text-sm font-semibold mb-3">Appearance</h2>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-white/70">Theme</span>
            <div className="inline-flex rounded-full bg-white/10 p-1">
              {([
                {
                  value: 'system',
                  label: 'System',
                  icon: (
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor" className="w-3.5 h-3.5">
                      <path d="M240-120v-80l40-40H160q-33 0-56.5-23.5T80-320v-440q0-33 23.5-56.5T160-840h640q33 0 56.5 23.5T880-760v440q0 33-23.5 56.5T800-240H680l40 40v80H240Zm-80-200h640v-440H160v440Zm0 0v-440 440Z"/>
                    </svg>
                  ),
                },
                {
                  value: 'light',
                  label: 'Light',
                  icon: (
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                      <path d="M10 2a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 10 2ZM10 15a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 10 15ZM10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM15.657 5.404a.75.75 0 1 0-1.06-1.06l-1.061 1.06a.75.75 0 0 0 1.06 1.06l1.06-1.06ZM6.464 14.596a.75.75 0 1 0-1.06-1.06l-1.06 1.06a.75.75 0 0 0 1.06 1.06l1.06-1.06ZM18 10a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 18 10ZM5 10a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 5 10ZM14.596 15.657a.75.75 0 0 0 1.06-1.06l-1.06-1.061a.75.75 0 1 0-1.06 1.06l1.06 1.06ZM5.404 6.464a.75.75 0 0 0 1.06-1.06L5.404 4.343a.75.75 0 0 0-1.06 1.06l1.06 1.061Z" />
                    </svg>
                  ),
                },
                {
                  value: 'dark',
                  label: 'Dark',
                  icon: (
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                      <path fillRule="evenodd" d="M7.455 2.004a.75.75 0 0 1 .26.77 7 7 0 0 0 9.958 7.967.75.75 0 0 1 1.067.853A8.5 8.5 0 1 1 6.647 1.921a.75.75 0 0 1 .808.083Z" clipRule="evenodd" />
                    </svg>
                  ),
                },
              ] as { value: ThemePreference; label: string; icon: React.ReactNode }[]).map(({ value, label, icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTheme(value)}
                  className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1 transition-colors ${
                    themePreference === value
                      ? value === 'dark'
                        ? 'bg-ems-red text-white'
                        : 'bg-white text-gray-900'
                      : 'text-white/70'
                  }`}
                >
                  {icon} <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="p-4 rounded-xl bg-white/5 border border-white/10">
          <h2 className="text-sm font-semibold mb-3">Legal</h2>
          <Link
            to="/privacy"
            className="text-sm text-ems-red font-medium underline underline-offset-2 touch-target inline-block"
          >
            Privacy Policy
          </Link>
        </section>

        {user.type !== 2 && (
          !confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="w-full py-3 rounded-xl text-red-400 border border-red-400/50 text-sm touch-target"
            >
              Delete account
            </button>
          ) : (
            <div className="p-3 rounded-xl border border-red-400/50">
              <p className="text-sm text-white/80 mb-2">
                Delete your account? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="flex-1 py-2 rounded-lg border border-white/20 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await logout()
                    navigate('/', { replace: true })
                  }}
                  className="flex-1 py-2 rounded-lg bg-red-600 text-sm"
                >
                  Delete
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  )
}
