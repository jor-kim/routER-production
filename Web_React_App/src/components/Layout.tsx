import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

type NavItem = {
  path: string
  label: string
  roles: number[]
  icon?: React.ReactNode // Optional icon for sub-items
}

type NavDropdown = {
  label: string
  roles: number[]
  icon: React.ReactNode
  children: NavItem[]
  path: string // Required path for dropdowns (for mobile navigation and section switching)
}

const navItems: (NavItem | NavDropdown)[] = [
  {
    path: '/wait-times',
    label: 'Offload times',
    roles: [0, 1, 2],
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
        <path d="M12,20A8,8 0 0,1 4,12A8,8 0 0,1 12,4A8,8 0 0,1 20,12A8,8 0 0,1 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12.5,7H11V13L16.25,16.15L17,14.92L12.5,12.25V7Z" />
      </svg>
    ),
  },
  {
    label: 'Manager',
    path: '/manager',
    roles: [0, 1],
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
        <path d="M16,13C15.71,13 15.38,13 15.03,13.05C16.19,13.89 17,15.1 17,16.5V19H22V16.5C22,15.1 21.19,13.89 20.03,13.05C19.68,13 19.35,13 19,13H16M11,13C9.33,13 6,13.83 6,15.5V18H16V15.5C16,13.83 12.67,13 11,13M11,7A3,3 0 0,0 8,10A3,3 0 0,0 11,13A3,3 0 0,0 14,10A3,3 0 0,0 11,7M19,7A3,3 0 0,0 16,10A3,3 0 0,0 19,13A3,3 0 0,0 22,10A3,3 0 0,0 19,7Z" />
      </svg>
    ),
    children: [
      {
        path: '/manager?tab=users',
        label: 'Users',
        roles: [0, 1],
      },
      {
        path: '/manager?tab=shiftMap',
        label: 'Shift Map',
        roles: [0, 1],
      },
      {
        path: '/manager?tab=diversion',
        label: 'Diversion',
        roles: [0, 1],
      },
    ],
  },
  {
    label: 'Admin',
    path: '/admin',
    roles: [0],
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
        <path d="M12 1L3 5V11C3 16.55 6.84 21.74 12 23C17.16 21.74 21 16.55 21 11V5L12 1M12 7C13.4 7 14.8 8.1 14.8 9.5V11C15.4 11 16 11.6 16 12.2V15.8C16 16.4 15.4 17 14.8 17H9.2C8.6 17 8 16.4 8 15.8V12.2C8 11.6 8.6 11 9.2 11V9.5C9.2 8.1 10.6 7 12 7M12 8.2C11.2 8.2 10.5 8.7 10.5 9.5V11H13.5V9.5C13.5 8.7 12.8 8.2 12 8.2Z" />
      </svg>
    ),
    children: [
      {
        path: '/admin?tab=users',
        label: 'Add Users',
        roles: [0],
      },
      {
        path: '/admin?tab=contracts',
        label: 'Contracts',
        roles: [0],
      },
      {
        path: '/admin?tab=database',
        label: 'Database',
        roles: [0],
      },
    ],
  },
  {
    path: '/hospital',
    label: 'Diversion',
    roles: [3],
    icon: (
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
        <path d="M18,14H14V18H10V14H6V10H10V6H14V10H18M19,3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.9 20.1,3 19,3Z" />
      </svg>
    ),
  },
]

function NavDropdownItem({ item, location, navigate, isDark, activeClass, mutedClass }: {
  item: NavDropdown
  location: ReturnType<typeof useLocation>
  navigate: ReturnType<typeof useNavigate>
  isDark: boolean
  activeClass: string
  mutedClass: string
}) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const isTouchDevice = useRef(false)
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Detect touch device
  useEffect(() => {
    isTouchDevice.current = 'ontouchstart' in window || navigator.maxTouchPoints > 0
  }, [])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        if (closeTimeoutRef.current) {
          clearTimeout(closeTimeoutRef.current)
          closeTimeoutRef.current = null
        }
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current)
    }
  }, [])

  const openDropdown = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current)
      closeTimeoutRef.current = null
    }
    setIsOpen(true)
  }

  const closeDropdown = () => {
    closeTimeoutRef.current = setTimeout(() => {
      setIsOpen(false)
      closeTimeoutRef.current = null
    }, 150)
  }

  const isChildActive = useCallback((childPath: string) => {
    const [path, query] = childPath.split('?')
    const isPathMatch = location.pathname === path || location.pathname.startsWith(path + '/')
    if (!query) return isPathMatch
    return isPathMatch && location.search.includes(query)
  }, [location])

  const hasActiveChild = useMemo(() => item.children.some((child) => isChildActive(child.path)), [item.children, isChildActive])

  const toggleDropdown = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setIsOpen((prev) => !prev)
  }

  return (
    <div
      ref={dropdownRef}
      className="relative py-1"
    >
      <button
        type="button"
        onClick={toggleDropdown}
        onTouchEnd={toggleDropdown}
        onMouseEnter={openDropdown}
        onMouseLeave={closeDropdown}
        className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${
          hasActiveChild
            ? isDark
              ? `${activeClass} bg-white/10`
              : `${activeClass} bg-gray-100`
            : mutedClass
        }`}
      >
        <span className="scale-75 origin-center">{item.icon}</span>
        <span>{item.label}</span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`w-3.5 h-3.5 opacity-60 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      {isOpen && (
        <div
          className={`absolute left-0 top-full w-48 z-50 focus:outline-none`}
          onMouseEnter={openDropdown}
          onMouseLeave={closeDropdown}
        >
          {/* Invisible bridge to prevent dropdown from closing when moving mouse down */}
          <div className="h-2" />
          <div className={`rounded-xl shadow-lg ring-1 ring-black ring-opacity-5 overflow-hidden ${isDark ? 'bg-ems-navy' : 'bg-white'}`}>
            <div className="py-1">
              {item.children.map((child) => {
                const isActive = isChildActive(child.path)
                return (
                  <button
                    key={child.path}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (closeTimeoutRef.current) {
                        clearTimeout(closeTimeoutRef.current)
                        closeTimeoutRef.current = null
                      }
                      navigate(child.path)
                      setIsOpen(false)
                    }}
                    onTouchEnd={(e) => {
                      e.stopPropagation()
                      navigate(child.path)
                      setIsOpen(false)
                    }}
                    className={`block w-full text-left px-4 py-3 text-sm transition-colors touch-target ${
                      isActive
                        ? isDark
                          ? `${activeClass} bg-white/10`
                          : `${activeClass} bg-gray-100`
                        : `${mutedClass} hover:bg-gray-100 dark:hover:bg-white/5`
                    }`}
                  >
                    {child.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const appShellPaths = ['/wait-times', '/manager', '/admin', '/hospital', '/profile']

export function Layout() {
  const { user } = useAuth()
  const { theme, themePreference, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  if (!user) return <Outlet />

  const showAppShell = appShellPaths.some((path) => location.pathname.startsWith(path))
  if (!showAppShell) return <Outlet />

  const relevantNav = navItems.filter((item) => {
    if ('children' in item) {
      // For dropdowns, check if any child is relevant
      return item.children.some((child: NavItem) => child.roles.includes(user.type))
    }
    // For single nav items, check roles directly
    return item.roles.includes(user.type)
  })

  // Find the active dropdown for mobile section switching
  const activeDropdown = relevantNav.find((item): item is NavDropdown => 
    'children' in item && location.pathname.startsWith(item.path)
  )

  const isDark = theme === 'dark'
  const headerClass = isDark
    ? 'bg-ems-navy border-white/10 text-white'
    : 'bg-white border-gray-200 text-gray-900'
  const mutedClass = isDark ? 'text-white/70' : 'text-gray-500'
  const activeClass = 'text-ems-red font-semibold'

  return (
    <div className="h-screen flex flex-col">
      <header className={`sticky top-0 z-[1000] border-b px-4 safe-area ${headerClass}`}>
        <div className="flex items-center justify-between h-14 gap-4">

          {/* Logo — navigates to default page */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/wait-times')}
              className="text-lg font-semibold flex items-center gap-2"
              aria-label="Go to home"
            >
              <img src="/logo.svg" alt="routER Logo" className="w-8 h-8" />
              <div className="flex items-center">
                <span className={isDark ? 'text-white' : 'text-gray-900'}>rout</span>
                <span className="text-ems-red">ER</span>
              </div>
            </button>

            {/* Mobile-only section switcher */}
            {activeDropdown && (
              <div className="md:hidden flex items-center">
                <span className="text-gray-400 mx-1">/</span>
                <select
                  className={`bg-transparent text-sm font-medium focus:outline-none appearance-none pr-4 relative`}
                  value={location.pathname + location.search}
                  onChange={(e) => navigate(e.target.value)}
                  style={{
                    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='currentColor'%3E%3Cpath fill-rule='evenodd' d='M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z' clip-rule='evenodd' /%3E%3C/svg%3E")`,
                    backgroundPosition: 'right center',
                    backgroundRepeat: 'no-repeat',
                    backgroundSize: '1.25rem',
                  }}
                >
                  {activeDropdown.children
                    .filter((c) => c.roles.includes(user.type))
                    .map((c) => (
                      <option key={c.path} value={c.path} className={isDark ? 'bg-ems-navy text-white' : 'bg-white text-gray-900'}>
                        {c.label}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {/* Centre nav links — desktop only */}
          {relevantNav.length > 0 && (
            <nav className="hidden md:flex items-center gap-1 scrollbar-none flex-1">
              {relevantNav.map((item) => {
                if ('children' in item) {
                  return (
                    <NavDropdownItem
                      key={item.label}
                      item={item}
                      location={location}
                      navigate={navigate}
                      isDark={isDark}
                      activeClass={activeClass}
                      mutedClass={mutedClass}
                    />
                  )
                }
                const isActive = location.pathname.startsWith(item.path)
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => navigate(item.path)}
                    className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors flex items-center gap-2 ${
                      isActive
                        ? isDark
                          ? `${activeClass} bg-white/10`
                          : `${activeClass} bg-gray-100`
                        : mutedClass
                    }`}
                  >
                    <span className="scale-75 origin-center">{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </nav>
          )}

          {/* Right side: theme toggle + user chip */}
          <div className="flex items-center gap-2 shrink-0">
            {themePreference !== 'system' && (
              <button
                type="button"
                onClick={toggleTheme}
                className={`inline-flex items-center justify-center touch-target ${
                  isDark ? 'text-white' : 'text-gray-700'
                }`}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? (
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                    <path d="M10 2a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 10 2ZM10 15a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 10 15ZM10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM15.657 5.404a.75.75 0 1 0-1.06-1.06l-1.061 1.06a.75.75 0 0 0 1.06 1.06l1.06-1.06ZM6.464 14.596a.75.75 0 1 0-1.06-1.06l-1.06 1.06a.75.75 0 0 0 1.06 1.06l1.06-1.06ZM18 10a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 18 10ZM5 10a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 5 10ZM14.596 15.657a.75.75 0 0 0 1.06-1.06l-1.06-1.061a.75.75 0 1 0-1.06 1.06l1.06 1.06ZM5.404 6.464a.75.75 0 0 0 1.06-1.06L5.404 4.343a.75.75 0 0 0-1.06 1.06l1.06 1.061Z" />
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
                    <path fillRule="evenodd" d="M7.455 2.004a.75.75 0 0 1 .26.77 7 7 0 0 0 9.958 7.967.75.75 0 0 1 1.067.853A8.5 8.5 0 1 1 6.647 1.921a.75.75 0 0 1 .808.083Z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
            )}

            {/* User chip → profile */}
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg text-sm transition-colors ${
                location.pathname.startsWith('/profile')
                  ? isDark
                    ? `${activeClass} bg-white/10`
                    : `${activeClass} bg-gray-100`
                  : mutedClass
              }`}
              aria-label="Go to profile"
            >
              <span className="max-w-[120px] truncate">{user.name}</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="w-3.5 h-3.5 opacity-60"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>

        </div>
      </header>

      <main className="flex-1 overflow-y-auto md:pb-0 pb-[72px]">
        <Outlet />
      </main>

      {/* Mobile-only bottom nav */}
      {relevantNav.length > 0 && (
        <nav className={`md:hidden fixed bottom-0 left-0 right-0 z-[1000] border-t safe-area flex h-[72px] ${headerClass}`}>
          {relevantNav
            .map((item) => {
              const itemPath = item.path
              const isActive = location.pathname.startsWith(itemPath)
              return (
                <button
                  key={itemPath}
                  type="button"
                  onClick={() => navigate(itemPath)}
                  className={`flex-1 flex flex-col items-center justify-center text-[10px] font-bold touch-target transition-all ${
                    isActive
                      ? 'text-ems-red border-t-2 border-ems-red'
                      : mutedClass
                  }`}
                >
                  <span className={`mb-1 transition-transform ${isActive ? 'scale-110' : 'opacity-70'}`}>
                    {item.icon}
                  </span>
                  <span className="uppercase tracking-wider">
                    {item.label}
                  </span>
                </button>
              )
            })}
        </nav>
      )}
    </div>
  )
}
