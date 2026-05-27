import { Link } from 'react-router-dom'
import { useTheme } from '../context/ThemeContext'

export function Start() {
  const { theme } = useTheme()

  const isDark = theme === 'dark'
  const headerClass = isDark
    ? 'bg-ems-navy border-white/10 text-white'
    : 'bg-white border-gray-200 text-gray-900'
  const linkClass = 'py-4 rounded-xl font-semibold text-center touch-target whitespace-nowrap'
  const primaryLinkClass = 'bg-ems-red text-white'
  const secondaryLinkClass = 'bg-white/10 border-2 border-white/30 text-white'

  return (
    <div className="min-h-screen flex flex-col">
      <header className={`sticky top-0 z-[1000] border-b px-4 py-3 safe-area ${headerClass}`}>
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold truncate flex items-center gap-2">
            <img src="/logo.svg" alt="routER Logo" className="w-8 h-8" />
            <div className="flex items-center">
              <span className={isDark ? 'text-white' : 'text-gray-900'}>rout</span>
              <span className="text-ems-red">ER</span>
            </div>
          </h1>
          <div className="flex items-center gap-2">
            <Link to="/login" className={`${linkClass} ${primaryLinkClass} px-4 py-2`}>
              Log in
            </Link>
            <Link to="/signup" className={`${linkClass} ${secondaryLinkClass} px-4 py-2`}>Sign up</Link>
          </div>
        </div>
      </header>
      <main className="flex-1 flex flex-row items-center justify-center px-6 py-10">
        <div className="flex-1 text-left pr-4 max-w-md">
          <p className="text-white/80 text-lg mb-4">
            Optimal hospital routing by wait & travel time. For EMS personnel, ensuring efficient patient care and resource allocation.
          </p>
          <p className="text-white/60 text-base mb-8">
            Our platform empowers emergency services to make informed decisions, reducing transfer times and improving patient outcomes.
          </p>
          <a
            href="mailto:router.ems.gt+demorequest@gmail.com?subject=Requesting a Demo"
            className={`${linkClass} ${primaryLinkClass} inline-block px-8 py-3`}
          >
            Request a demo
          </a>
        </div>
        <div className="flex-1 flex justify-center items-center pl-4 max-w-md">
          {/* Place your image here. Suggested path: /public/images/landing-page-image.png */}
          <img
            src="/images/landing-page-image.png" /* Replace with your image path */
            alt="Healthcare professionals working efficiently" /* Provide a meaningful alt text */
            className="max-w-full h-auto rounded-lg shadow-lg"
          />
        </div>
      </main>
      <footer className={`border-t px-4 py-3 safe-area ${headerClass} flex justify-between items-center`}>
        <Link
          to="/privacy"
          className="text-sm text-white/70 hover:text-white/90 touch-target"
        >
          Privacy Policy
        </Link>
        <a href="https://www.youtube.com/@routER-EMS" target="_blank" rel="noopener noreferrer" className="text-white/70 hover:text-white/90 touch-target">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
          </svg>
        </a>
      </footer>
    </div>
  )
}
