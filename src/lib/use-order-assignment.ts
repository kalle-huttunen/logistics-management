import { useEffect, useState } from 'react'
import type { Profile, Truck } from '@/types/database'
import {
  assignDriver as assignDriverLib,
  assignOrderTruck,
  clearDriver as clearDriverLib,
  fetchAssignment,
} from '@/lib/orders'
import { findTruckConflicts } from '@/lib/trucks'
import { useToast } from '@/lib/use-toast'

export interface DriverConfirmState {
  orderId: string
  driverId: string
  message: string
}

export interface TruckConflictState {
  orderId: string
  truckId: string
  codes: string
  conflictIds: string[]
  settle: () => void
}

interface UseOrderAssignmentOptions {
  drivers: Profile[]
  trucks: Truck[]
  onChanged: () => Promise<void> | void
  toastOnSuccess?: boolean
}

/**
 * Shared driver and truck assignment state and confirmation flows for
 * HallintapaneeliPage and KalenteriPage. Always reads the stored order row via
 * fetchAssignment before prompting or writing so stale UI copies never notify
 * or audit the wrong driver or truck.
 */
export function useOrderAssignment({
  drivers,
  trucks,
  onChanged,
  toastOnSuccess = false,
}: UseOrderAssignmentOptions) {
  const { showToast } = useToast()
  const [driverConfirm, setDriverConfirm] = useState<DriverConfirmState | null>(null)
  const [truckConflict, setTruckConflict] = useState<TruckConflictState | null>(null)
  const [driverJustAssigned, setDriverJustAssigned] = useState<string | null>(null)

  useEffect(() => {
    if (!driverJustAssigned) return
    const id = window.setTimeout(() => setDriverJustAssigned(null), 1500)
    return () => window.clearTimeout(id)
  }, [driverJustAssigned])

  async function executeDriverAssign(orderId: string, driverId: string) {
    const knownName = drivers.find((d) => d.id === driverId)?.full_name
    const res = await assignDriverLib(orderId, driverId, knownName)
    if (!res.ok) {
      showToast({ message: 'Kuskin määritys epäonnistui.' })
      return
    }
    if (toastOnSuccess) {
      showToast({ message: 'Kuski päivitetty.' })
    }
    setDriverJustAssigned(orderId)
    await onChanged()
  }

  async function requestDriverAssign(orderId: string, driverId: string) {
    const stored = await fetchAssignment(orderId)
    if (!stored) {
      showToast({ message: 'Kuskin määritys epäonnistui.' })
      return
    }
    if (stored.driver_id === driverId) return

    const newName = drivers.find((d) => d.id === driverId)?.full_name ?? 'uusi kuski'
    if (stored.driver_id) {
      const oldName = drivers.find((d) => d.id === stored.driver_id)?.full_name ?? 'nykyinen kuski'
      setDriverConfirm({
        orderId,
        driverId,
        message: `Vaihdetaanko kuski? Nykyinen kuski (${oldName}) saa ilmoituksen poistosta ja uusi kuski (${newName}) saa ilmoituksen uudesta keikasta.`,
      })
      return
    }

    await executeDriverAssign(orderId, driverId)
  }

  async function clearDriver(orderId: string) {
    const res = await clearDriverLib(orderId)
    if (!res.ok) {
      showToast({ message: 'Kuskin poisto epäonnistui.' })
      return
    }
    showToast({ message: 'Kuski poistettu.' })
    await onChanged()
  }

  async function executeTruckAssign(
    orderId: string,
    newTruckId: string | null,
    warnedConflictWith: string[],
  ) {
    const res = await assignOrderTruck(
      orderId,
      newTruckId,
      (id) => (id ? trucks.find((t) => t.id === id)?.rekisterinumero : undefined),
      warnedConflictWith,
    )
    if (!res.ok) {
      showToast({ message: 'Auton tallennus epäonnistui.' })
      return
    }
    if (res.unchanged) return
    if (toastOnSuccess) {
      showToast({ message: newTruckId ? 'Auto päivitetty.' : 'Auto poistettu.' })
    }
    await onChanged()
  }

  async function requestTruckAssign(
    orderId: string,
    requestedDate: string,
    newTruckId: string | null,
  ) {
    const stored = await fetchAssignment(orderId)
    if (!stored) {
      showToast({ message: 'Auton tallennus epäonnistui.' })
      return
    }
    if (stored.truck_id === newTruckId) return

    if (newTruckId) {
      try {
        const conflicts = await findTruckConflicts({
          truckId: newTruckId,
          requestedDate,
          excludeOrderId: orderId,
        })
        if (conflicts.length > 0) {
          await new Promise<void>((settle) => {
            setTruckConflict({
              orderId,
              truckId: newTruckId,
              codes: conflicts.map((c) => c.code).join(', '),
              conflictIds: conflicts.map((c) => c.id),
              settle,
            })
          })
          return
        }
      } catch (e) {
        console.error('Truck conflict check failed:', e)
        showToast({ message: 'Päällekkäisyystarkistus epäonnistui, auto määritetty silti.' })
      }
    }

    await executeTruckAssign(orderId, newTruckId, [])
  }

  function confirmDriverDialog() {
    if (!driverConfirm) return
    const { orderId, driverId } = driverConfirm
    setDriverConfirm(null)
    void executeDriverAssign(orderId, driverId)
  }

  function cancelDriverDialog() {
    setDriverConfirm(null)
  }

  function confirmTruckDialog() {
    if (!truckConflict) return
    const { orderId, truckId, conflictIds, settle } = truckConflict
    setTruckConflict(null)
    void executeTruckAssign(orderId, truckId, conflictIds).finally(settle)
  }

  function cancelTruckDialog() {
    if (truckConflict) truckConflict.settle()
    setTruckConflict(null)
  }

  return {
    driverJustAssigned,
    driverConfirm,
    truckConflict,
    requestDriverAssign,
    clearDriver,
    requestTruckAssign,
    confirmDriverDialog,
    cancelDriverDialog,
    confirmTruckDialog,
    cancelTruckDialog,
  }
}

export type OrderAssignmentController = ReturnType<typeof useOrderAssignment>
