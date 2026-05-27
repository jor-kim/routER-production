import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

type Props = { children: React.ReactNode; allowedTypes?: number[] }

export function ProtectedRoute({ children, allowedTypes }: Props) {
  const { user } = useAuth()

  if (!user) return <Navigate to="/login" replace />

  if (allowedTypes && !allowedTypes.includes(user.type)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
