import { useAuth } from '@/lib/use-auth'
import DriverTyoaikaView from './DriverTyoaikaView'
import AdminTyoaikaView from './AdminTyoaikaView'

export default function TyoaikaPage() {
  const { profile } = useAuth()

  if (profile?.role === 'driver') {
    return <DriverTyoaikaView />
  }

  // admin and dispatcher see admin view
  return <AdminTyoaikaView />
}
