import { Navigate, Outlet } from 'react-router-dom'
import { useAuthStore } from './authStore'

export default function ProtectedRoute() {
  const session = useAuthStore((state) => state.session)
  return session?.accessToken ? <Outlet /> : <Navigate to="/login" replace />
}
