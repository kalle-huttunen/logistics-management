import { useState } from 'react'
import { AlertCircle, Archive, FileText, Send } from 'lucide-react'
import type { Kirjaus } from '@/types/database'
import { KIRJAUS_TYYPPI_LABELS } from '@/types/database'
import Avatar from '@/components/Avatar'
import Button from '@/components/Button'
import StatusPill from '@/components/StatusPill'
import { createFennoaInvoice, approveFennoaInvoice } from '@/lib/fennoa'
import { logAction } from '@/lib/audit'
import { formatDate, formatEuro, formatRoute, routeTitle } from '@/lib/format'

export interface KirjausItemProps {
  kirjaus: Kirjaus
  onRequestToggleApproval: (k: Kirjaus) => void
  onRefresh: () => void
  onArchive: (orderId: string) => void
  onEdit: (k: Kirjaus) => void
  onShowToast: (msg: string) => void
}

function useFennoaActions(
  kirjausId: string,
  onRefresh: () => void,
  onShowToast: (msg: string) => void,
) {
  const [fennoaLoading, setFennoaLoading] = useState(false)

  async function handleCreateInvoice() {
    setFennoaLoading(true)
    try {
      await createFennoaInvoice(kirjausId)
      logAction('create_invoice', 'fennoa', kirjausId)
      onRefresh()
    } catch (err) {
      onShowToast(`Fennoa-laskun luonti epäonnistui: ${err}`)
    }
    setFennoaLoading(false)
  }

  async function handleApproveInvoice(send: boolean) {
    setFennoaLoading(true)
    try {
      await approveFennoaInvoice(kirjausId, send)
      logAction(send ? 'approve_and_send_invoice' : 'approve_invoice', 'fennoa', kirjausId)
      onRefresh()
    } catch (err) {
      onShowToast(`Fennoa-toiminto epäonnistui: ${err}`)
    }
    setFennoaLoading(false)
  }

  return { fennoaLoading, handleCreateInvoice, handleApproveInvoice }
}

function FennoaApprovalPills({ k }: { k: Kirjaus }) {
  return (
    <>
      {k.approved ? (
        <StatusPill tone="ok" label="Hyväksytty" />
      ) : (
        <StatusPill tone="warn" label="Odottaa" />
      )}
      {k.fennoa_status === 'sent' && (
        <StatusPill
          tone="ok"
          label={`F: Lähetetty${k.fennoa_invoice_no ? ` #${k.fennoa_invoice_no}` : ''}`}
        />
      )}
      {k.fennoa_status === 'approved' && <StatusPill tone="info" label="F: Hyväksytty" />}
      {k.fennoa_status === 'draft' && <StatusPill tone="info" label="F: Luonnos" />}
      {k.fennoa_status === 'error' && <StatusPill tone="warn" label="F: Virhe" />}
    </>
  )
}

export function KirjausCard({
  kirjaus: k,
  onRequestToggleApproval,
  onRefresh,
  onArchive,
  onEdit,
  onShowToast,
}: KirjausItemProps) {
  const { fennoaLoading, handleCreateInvoice, handleApproveInvoice } = useFennoaActions(
    k.id,
    onRefresh,
    onShowToast,
  )

  return (
    <div className="rounded-[var(--radius-card)] border border-canvas-border bg-white p-4">
      <div className="mb-2 flex items-start gap-3">
        <Avatar name={k.driver?.full_name ?? ''} size={32} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-body font-semibold text-ink">
            {routeTitle(k.order?.asiakkuus_route)}
          </div>
          <div className="text-label text-ink-3">
            {formatRoute(k.order?.asiakkuus_route)}
          </div>
          <div className="mt-0.5 text-label text-ink-3">
            {k.driver?.full_name} • {formatDate(k.paivamaara)} •{' '}
            {k.order?.asiakkuus?.name ?? '-'}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <FennoaApprovalPills k={k} />
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-2">
        <span>
          Koodi: <span className="font-mono text-ink">{k.koodi}</span>
        </span>
        <span>{KIRJAUS_TYYPPI_LABELS[k.tyyppi]}</span>
        {k.total_price != null && (
          <span className="ml-auto whitespace-nowrap font-medium tabular-nums text-ink">
            {formatEuro(k.total_price)}
          </span>
        )}
      </div>

      {k.fennoa_status === 'error' && k.fennoa_error && (
        <div className="mt-2 flex items-start gap-1.5 rounded bg-danger-bg p-2 text-label text-danger">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>{k.fennoa_error}</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant={k.approved ? 'ghost' : 'primary'}
          onClick={() => onRequestToggleApproval(k)}
        >
          {k.approved ? 'Peruuta hyväksyntä' : 'Hyväksy'}
        </Button>

        {!k.approved && (
          <Button variant="ghost" onClick={() => onEdit(k)}>
            Muokkaa
          </Button>
        )}

        {k.approved && !k.fennoa_invoice_id && (
          <Button variant="primary" onClick={handleCreateInvoice} disabled={fennoaLoading}>
            <FileText size={14} />
            {fennoaLoading ? 'Luodaan…' : 'Luo Fennoa-lasku'}
          </Button>
        )}

        {k.fennoa_status === 'draft' && (
          <>
            <Button
              variant="ghost"
              onClick={() => handleApproveInvoice(false)}
              disabled={fennoaLoading}
            >
              Hyväksy lasku
            </Button>
            <Button
              variant="primary"
              onClick={() => handleApproveInvoice(true)}
              disabled={fennoaLoading}
            >
              <Send size={14} />
              Hyväksy & lähetä
            </Button>
          </>
        )}

        {k.fennoa_status === 'error' && (
          <Button variant="primary" onClick={handleCreateInvoice} disabled={fennoaLoading}>
            {fennoaLoading ? 'Yritetään…' : 'Yritä uudelleen'}
          </Button>
        )}

        {k.approved && (
          <Button variant="ghost" onClick={() => onArchive(k.order_id)}>
            <Archive size={14} />
            Arkistoi
          </Button>
        )}
      </div>
    </div>
  )
}

export function KirjausTableRow({
  kirjaus: k,
  onRequestToggleApproval,
  onRefresh,
  onArchive,
  onEdit,
  onShowToast,
}: KirjausItemProps) {
  const { fennoaLoading, handleCreateInvoice, handleApproveInvoice } = useFennoaActions(
    k.id,
    onRefresh,
    onShowToast,
  )

  return (
    <tr className="hover:bg-canvas">
      <td className="whitespace-nowrap px-4 py-2 tabular-nums text-ink-2">
        {formatDate(k.paivamaara)}
      </td>
      <td className="px-4 py-2 text-ink">{k.order?.asiakkuus?.name ?? '-'}</td>
      <td className="px-4 py-2">
        <div className="font-medium text-ink">{routeTitle(k.order?.asiakkuus_route)}</div>
        <div className="text-label text-ink-3">{formatRoute(k.order?.asiakkuus_route)}</div>
      </td>
      <td className="px-4 py-2">
        <div className="flex items-center gap-2">
          <Avatar name={k.driver?.full_name ?? ''} size={24} />
          <span className="text-ink">{k.driver?.full_name}</span>
        </div>
      </td>
      <td className="px-4 py-2 text-ink-2">{KIRJAUS_TYYPPI_LABELS[k.tyyppi]}</td>
      <td className="whitespace-nowrap px-4 py-2 text-right font-medium tabular-nums text-ink">
        {k.total_price != null ? formatEuro(k.total_price) : '-'}
      </td>
      <td className="px-4 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <FennoaApprovalPills k={k} />
        </div>
      </td>
      <td className="px-4 py-2 text-right">
        <div className="flex flex-wrap items-center justify-end gap-1">
          <Button
            variant={k.approved ? 'ghost' : 'primary'}
            onClick={() => onRequestToggleApproval(k)}
          >
            {k.approved ? 'Peruuta' : 'Hyväksy'}
          </Button>
          {!k.approved && (
            <Button variant="ghost" onClick={() => onEdit(k)}>Muokkaa</Button>
          )}
          {k.approved && !k.fennoa_invoice_id && (
            <Button variant="primary" onClick={handleCreateInvoice} disabled={fennoaLoading}>
              {fennoaLoading ? 'Luodaan…' : 'Luo lasku'}
            </Button>
          )}
          {k.fennoa_status === 'draft' && (
            <>
              <Button
                variant="ghost"
                onClick={() => handleApproveInvoice(false)}
                disabled={fennoaLoading}
              >
                Hyväksy
              </Button>
              <Button
                variant="primary"
                onClick={() => handleApproveInvoice(true)}
                disabled={fennoaLoading}
              >
                Hyväksy & lähetä
              </Button>
            </>
          )}
          {k.fennoa_status === 'error' && (
            <Button variant="primary" onClick={handleCreateInvoice} disabled={fennoaLoading}>
              {fennoaLoading ? 'Yritetään…' : 'Yritä uudelleen'}
            </Button>
          )}
          {k.approved && (
            <Button variant="ghost" onClick={() => onArchive(k.order_id)}>Arkistoi</Button>
          )}
        </div>
      </td>
    </tr>
  )
}
