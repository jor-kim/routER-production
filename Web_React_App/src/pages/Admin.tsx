import { useAuth } from '../context/AuthContext'
import { useSearchParams } from 'react-router-dom'
import { AdminSetup } from './AdminSetup'
import { AdminContracts } from './AdminContracts'
import { AdminDatabaseTables } from './AdminDatabaseTables'

type Tab = 'users' | 'contracts' | 'database'

export function Admin() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()

  const tab = (searchParams.get('tab') as Tab) || 'users'

  if (user?.type !== 0) return null

  return (
    <div className="p-4 md:px-8 max-w-7xl mx-auto w-full">
      {tab === 'users' && <AdminSetupWrapper />}
      {tab === 'contracts' && <AdminContracts />}
      {tab === 'database' && <AdminDatabaseTables />}
    </div>
  )
}

function AdminSetupWrapper() {
  return <AdminSetup />
}
