import { useAuth } from '@/lib/use-auth'
import DriverKirjausView from './DriverKirjausView'
import AdminKirjausView from './AdminKirjausView'

export default function KirjauksetPage() {
  const { profile } = useAuth()

  if (!profile) return null

  switch (profile.role) {
    case 'driver':
    case 'subcontractor':
      return <DriverKirjausView />
    case 'admin':
    case 'dispatcher':
      return <AdminKirjausView />
    default:
      return null
  }
}
