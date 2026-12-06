import ConfirmDialog from './ConfirmDialog'
import type { OrderAssignmentController } from '@/lib/use-order-assignment'

export function AssignmentDialogs({
  assignment,
}: {
  assignment: Pick<
    OrderAssignmentController,
    | 'driverConfirm'
    | 'truckConflict'
    | 'confirmDriverDialog'
    | 'cancelDriverDialog'
    | 'confirmTruckDialog'
    | 'cancelTruckDialog'
  >
}) {
  return (
    <>
      <ConfirmDialog
        open={!!assignment.driverConfirm}
        title="Vaihda kuski"
        message={assignment.driverConfirm?.message ?? ''}
        confirmLabel="Vaihda"
        onConfirm={assignment.confirmDriverDialog}
        onCancel={assignment.cancelDriverDialog}
      />

      <ConfirmDialog
        open={!!assignment.truckConflict}
        title="Auto on jo varattu"
        message={
          assignment.truckConflict
            ? `Tämä auto on jo merkitty toiseen tilaukseen samana päivänä: ${assignment.truckConflict.codes}. Jatka silti?`
            : ''
        }
        confirmLabel="Määritä silti"
        onConfirm={assignment.confirmTruckDialog}
        onCancel={assignment.cancelTruckDialog}
      />
    </>
  )
}
