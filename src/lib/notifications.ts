import { supabase } from './supabase'

// Notification helpers — fire-and-forget wrappers around Edge Functions.
// The Edge Functions derive all recipient contact info server-side from IDs
// so callers can't spoof the destination.

export async function notifyNewOrder(orderId: string) {
  await supabase.functions.invoke('notify-order', {
    body: { order_id: orderId },
  })
}

export async function notifyDriverAssigned(
  orderId: string,
  driverId: string,
  type: 'assigned' | 'unassigned' = 'assigned',
) {
  await supabase.functions.invoke('notify-driver-assigned', {
    body: { type, order_id: orderId, driver_id: driverId },
  })
}

export async function notifyNewUser(userId: string, password: string) {
  const loginUrl = window.location.origin
  await supabase.functions.invoke('notify-welcome', {
    body: { user_id: userId, password, login_url: loginUrl },
  })
}
