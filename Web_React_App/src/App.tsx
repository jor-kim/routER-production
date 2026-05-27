import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Start } from './pages/Start'
import { Login } from './pages/Login'
import { SignUp } from './pages/SignUp'
import { VerifyEmail } from './pages/VerifyEmail'
import { NewPasswordRequired } from './pages/NewPasswordRequired'
import { ForgotPassword } from './pages/ForgotPassword'
import { ResetPassword } from './pages/ResetPassword'
import { WaitTimes } from './pages/WaitTimes'
import { ManagerDashboard } from './pages/ManagerDashboard'
import { HospitalDiversion } from './pages/HospitalDiversion'
import { Profile } from './pages/Profile'
import { ChangePassword } from './pages/ChangePassword'
import { Privacy } from './pages/Privacy'
import { Admin } from './pages/Admin'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Start />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="login" element={<Login />} />
        <Route path="signup" element={<SignUp />} />
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="new-password" element={<NewPasswordRequired />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route
          path="wait-times"
          element={
            <ProtectedRoute allowedTypes={[0, 1, 2]}>
              <WaitTimes />
            </ProtectedRoute>
          }
        />
        <Route
          path="manager"
          element={
            <ProtectedRoute allowedTypes={[0, 1]}>
              <ManagerDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="profile"
          element={
            <ProtectedRoute allowedTypes={[0, 1, 2, 3]}>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="change-password"
          element={
            <ProtectedRoute allowedTypes={[0, 1, 2, 3]}>
              <ChangePassword />
            </ProtectedRoute>
          }
        />
        <Route
          path="hospital"
          element={
            <ProtectedRoute allowedTypes={[3]}>
              <HospitalDiversion />
            </ProtectedRoute>
          }
        />
        <Route
          path="admin"
          element={
            <ProtectedRoute allowedTypes={[0]}>
              <Admin />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default App
