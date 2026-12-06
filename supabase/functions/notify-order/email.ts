import { escapeHtml, escapeHtmlMultiline } from "../_shared/html.ts"

// Both embeds follow many-to-one FKs, so PostgREST returns an object (or
// null), not the array the untyped client infers.
export interface OrderWithJoins {
  id: string
  cargo_description: string
  requested_date: string
  notes: string | null
  asiakkuus_route: {
    name: string
    pickup_address: string
    delivery_address: string
  } | null
  customer: { full_name: string } | null
}

// Kept out of index.ts so it can be unit-tested: importing index.ts starts
// Deno.serve. Cargo, notes and the customer's name are typed by a customer
// account and land in admin/dispatcher inboxes, so every value is escaped.
export function buildEmailHtml(order: OrderWithJoins): string {
  const customerName = order.customer?.full_name ?? ''

  const route = order.asiakkuus_route
  const routeName = route?.name ?? '—'
  const pickup = route?.pickup_address ?? '—'
  const delivery = route?.delivery_address ?? '—'

  return `
    <h2>Uusi tilaus vastaanotettu</h2>
    ${customerName ? `<p><strong>Asiakas:</strong> ${escapeHtml(customerName)}</p>` : ''}
    <p><strong>Reitti:</strong> ${escapeHtml(routeName)}</p>
    <p><strong>Nouto:</strong> ${escapeHtml(pickup)}</p>
    <p><strong>Toimitus:</strong> ${escapeHtml(delivery)}</p>
    <p><strong>Rahti:</strong> ${escapeHtml(order.cargo_description)}</p>
    <p><strong>Toivottu pvm:</strong> ${escapeHtml(order.requested_date)}</p>
    ${order.notes ? `<p><strong>Lisätiedot:</strong> ${escapeHtmlMultiline(order.notes)}</p>` : ''}
    <hr>
    <p><small>Example Logistics Kuljetushallinta</small></p>
  `
}
