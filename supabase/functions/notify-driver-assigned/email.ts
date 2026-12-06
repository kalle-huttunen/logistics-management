import { escapeHtml, escapeHtmlMultiline } from "../_shared/html.ts"

export type NotifyType = 'assigned' | 'unassigned'

export interface OrderData {
  id: string
  asiakkuus_route: {
    name: string
    pickup_address: string
    delivery_address: string
  } | null
  cargo_description: string
  requested_date: string
  notes: string | null
  truck: { rekisterinumero: string; merkki: string } | null
}

// Kept out of index.ts so it can be unit-tested: importing index.ts starts
// Deno.serve. Cargo and notes are typed by a customer account and land in the
// driver's inbox, so every value is escaped.
export function buildEmailHtml(
  driverName: string,
  order: OrderData,
  type: NotifyType,
): string {
  const route = order.asiakkuus_route
  const routeName = route?.name ?? ''
  const pickup = route?.pickup_address ?? '—'
  const delivery = route?.delivery_address ?? '—'
  const name = escapeHtml(driverName)

  const heading =
    type === 'unassigned'
      ? `Hei ${name}, keikka on siirretty toiselle kuljettajalle`
      : `Hei ${name}, sinulle on määritetty uusi keikka`

  const intro =
    type === 'unassigned'
      ? `<p>Tämä keikka ei enää ole sinun vastuullasi:</p>`
      : ''

  return `
    <h2>${heading}</h2>
    ${intro}
    <p><strong>Reitti:</strong> ${escapeHtml(routeName)}</p>
    <p><strong>Nouto:</strong> ${escapeHtml(pickup)}</p>
    <p><strong>Toimitus:</strong> ${escapeHtml(delivery)}</p>
    <p><strong>Rahti:</strong> ${escapeHtml(order.cargo_description)}</p>
    <p><strong>Pvm:</strong> ${escapeHtml(order.requested_date)}</p>
    ${order.truck ? `<p><strong>Auto:</strong> ${escapeHtml(order.truck.rekisterinumero)} ${escapeHtml(order.truck.merkki)}</p>` : ''}
    ${order.notes ? `<p><strong>Lisätiedot:</strong> ${escapeHtmlMultiline(order.notes)}</p>` : ''}
    <hr>
    <p><small>Example Logistics Kuljetushallinta</small></p>
  `
}
