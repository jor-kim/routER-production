import { useTheme } from '../context/ThemeContext'

/** Replace with your production contact details before Play Store submission. */
const APP_NAME = 'routER'
const EFFECTIVE_DATE = 'March 11, 2026'
const CONTACT_EMAIL = 'router.ems.gt+privacy@gmail.com'
const ORG_LINE = 'routER — EMS routing prototype / capstone project'
const WEBSITE_LABEL = 'Project website'

export function Privacy() {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  const h2 = `text-base font-semibold mt-8 mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`
  const p = `text-sm leading-relaxed mb-3 ${isDark ? 'text-white/80' : 'text-gray-700'}`
  const ul = `list-disc pl-5 space-y-2 text-sm ${isDark ? 'text-white/80' : 'text-gray-700'}`
  const strong = isDark ? 'text-white' : 'text-gray-900'

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24">
      <h1 className={`text-xl font-bold mb-1 ${isDark ? 'text-white' : 'text-gray-900'}`}>
        Privacy Policy for {APP_NAME}
      </h1>
      <p className={`text-sm mb-6 ${isDark ? 'text-white/60' : 'text-gray-500'}`}>
        Effective Date: {EFFECTIVE_DATE}
      </p>

      <section>
        <h2 className={h2}>1. Introduction</h2>
        <p className={p}>
          {APP_NAME} is committed to protecting the privacy and
          security of our users, which include Emergency Medical Services (EMS) personnel, dispatchers, and system
          administrators. This Privacy Policy explains how we collect, use, disclose, and safeguard your information
          when you use our mobile application and related routing services.
        </p>
        <p className={p}>
          By accessing or using {APP_NAME}, you agree to the practices described in this policy.
        </p>
      </section>

      <section>
        <h2 className={h2}>2. Information We Collect</h2>
        <p className={p}>
          To provide real-time automated resource allocation and routing, we collect the following types of
          information:
        </p>
        <ul className={ul}>
          <li>
            <span className={strong}>Account and Profile Information:</span> When registering an account (via secure
            authentication providers), we collect your name, agency affiliation, role (e.g., EMT, Dispatcher), email
            address, and professional credentials.
          </li>
          <li>
            <span className={strong}>Location Data (Crucial for EMS Routing):</span>
            <ul className="list-disc pl-5 mt-2 space-y-2">
              <li>
                <span className={strong}>Precise Location:</span> We collect precise, real-time geolocation data from
                your device to calculate transit variables, provide traffic-aware routing to hospitals, and update
                dispatchers.
              </li>
              <li>
                <span className={strong}>Background Location:</span> Because emergency transport requires continuous
                tracking even when the app is minimized, we collect location data in the background while your status
                is set to &quot;Active&quot; or &quot;On Duty.&quot;
              </li>
            </ul>
          </li>
          <li>
            <span className={strong}>Operational and Telemetry Data:</span> Vehicle occupancy, medical equipment
            capabilities (e.g., BLS/ALS status), and current route trajectories.
          </li>
          <li>
            <span className={strong}>Device Information:</span> We collect device models, operating system versions,
            and unique device identifiers to ensure app stability and performance monitoring.
          </li>
        </ul>
      </section>

      <section>
        <h2 className={h2}>3. How We Use Your Information</h2>
        <p className={p}>We use the collected data strictly for operational and functional purposes:</p>
        <ul className={ul}>
          <li>To calculate optimal route matrices and provide real-time navigation to medical facilities and incident locations.</li>
          <li>To enable live telemetry and location tracking for centralized dispatching.</li>
          <li>To authenticate users and secure access to the dispatch network.</li>
          <li>To analyze transit times (e.g., reducing Ambulance Patient Offload Times) and improve our routing algorithms.</li>
          <li>To maintain compliance with internal agency protocols and system analytics.</li>
        </ul>
      </section>

      <section>
        <h2 className={h2}>4. Data Sharing and Disclosure</h2>
        <p className={p}>We do not sell your personal information. We may share data in the following circumstances:</p>
        <ul className={ul}>
          <li>
            <span className={strong}>Service Providers:</span> We share necessary data with trusted third-party cloud
            infrastructure providers (such as Amazon Web Services for database hosting, routing matrix calculations, and
            secure authentication) strictly to operate the platform.
          </li>
          <li>
            <span className={strong}>Within Your Agency:</span> Location and status data are visible to authorized
            dispatchers and administrators within your specific EMS network.
          </li>
          <li>
            <span className={strong}>Legal Requirements:</span> We may disclose information if required to do so by law
            or in response to valid requests by public authorities.
          </li>
        </ul>
      </section>

      <section>
        <h2 className={h2}>5. Data Security</h2>
        <p className={p}>
          We implement rigorous security measures to protect your data. All sensitive information and location telemetry
          are encrypted in transit (using HTTPS/TLS) and at rest (using managed key services). Access to the
          application is restricted via secure, token-based authentication. While we strive to use commercially
          acceptable means to protect your data, no method of electronic transmission or storage is 100% secure.
        </p>
      </section>

      <section>
        <h2 className={h2}>6. Data Retention and Deletion</h2>
        <p className={p}>
          We retain account information and operational logs only for as long as necessary to fulfill the purposes
          outlined in this policy or as required by agency data retention policies.
        </p>
        <p className={p}>
          <span className={strong}>Account Deletion:</span> Users can request the deletion of their account and
          associated personal data by contacting us at{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-ems-red underline underline-offset-2">
            {CONTACT_EMAIL}
          </a>{' '}
          or through the in-app account settings. Upon request, data will be safely permanently deleted or anonymized,
          excluding data required for legal or strict audit compliance.
        </p>
      </section>

      <section>
        <h2 className={h2}>7. Children&apos;s Privacy</h2>
        <p className={p}>
          {APP_NAME} is a professional tool designed exclusively for authorized EMS personnel and dispatchers. It is not
          intended for, nor do we knowingly collect personal information from, children under the age of 13.
        </p>
      </section>

      <section>
        <h2 className={h2}>8. Changes to This Privacy Policy</h2>
        <p className={p}>
          We may update this Privacy Policy from time to time. We will notify users of any material changes by updating
          the &quot;Effective Date&quot; at the top of this policy and, where appropriate, via an in-app notification.
        </p>
      </section>

      <section>
        <h2 className={h2}>9. Contact Us</h2>
        <p className={p}>
          If you have any questions, concerns, or requests regarding this Privacy Policy or our data practices, please
          contact us at:
        </p>
        <ul className={`${ul} list-none pl-0 space-y-2`}>
          <li>
            <span className={strong}>Email:</span>{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-ems-red underline underline-offset-2">
              {CONTACT_EMAIL}
            </a>
          </li>
          <li>
            <span className={strong}>Address / organization:</span> {ORG_LINE}
          </li>
          <li>
            <span className={strong}>{WEBSITE_LABEL}:</span>{' '}
            <a href="/" className="text-ems-red underline underline-offset-2">
              Home
            </a>
          </li>
        </ul>
      </section>
    </div>
  )
}
