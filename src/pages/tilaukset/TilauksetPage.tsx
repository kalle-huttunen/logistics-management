import { Navigate } from 'react-router-dom'
import { useAuth } from '@/lib/use-auth'
import CustomerOrderView from './CustomerOrderView'
import DriverOrderView from './DriverOrderView'

export default function TilauksetPage() {
  const { profile } = useAuth()

  if (!profile) return null

  switch (profile.role) {
    case 'customer':
      return <CustomerOrderView />
    case 'driver':
    case 'subcontractor':
      return <DriverOrderView />
    case 'admin':
    case 'dispatcher':
      return <Navigate to="/hallintapaneeli" replace />
  }
}
