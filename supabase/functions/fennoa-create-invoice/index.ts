// Supabase Edge Function: Create Fennoa sales invoice from approved kirjaus
// Looks up the kirjaus, its order, customer/asiakkuus, and Fennoa config,
// then creates a draft sales invoice in Fennoa.
//
// POST body: { kirjaus_id: string }
//
// Deploy: supabase functions deploy fennoa-create-invoice
// Secrets: FENNOA_USER, FENNOA_API_KEY, FENNOA_BASE_URL (optional), ALLOWED_ORIGINS

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { fennoaPostForm } from "../_shared/fennoa.ts"
import {
  corsHeaders,
  handlePreflight,
  jsonError,
  jsonOk,
  parseJsonBody,
  requireAdmin,
} from "../_shared/auth.ts"
import { serveWithErrors } from "../_shared/errors.ts"

const TYYPPI_UNITS: Record<string, string> = {
  tonni: 'tn',
  kuutio: 'm³',
  keikka: 'kpl',
}

interface OrderJoin {
  asiakkuus_route: {
    name: string
    pickup_address: string
    delivery_address: string
  } | null
  cargo_description: string | null
  customer: { id: string; full_name: string; email: string } | null
  asiakkuus: {
    id: string
    name: string
    fennoa_customer_no: string | null
    address: string | null
    contact_email: string | null
    y_tunnus: string | null
  } | null
}

interface KirjausWithJoins {
  id: string
  koodi: string
  tyyppi: string
  paivamaara: string
  unit_price: number | null
  fennoa_invoice_id: number | null
  order: OrderJoin | null
  driver: { id: string; full_name: string } | null
}

serveWithErrors('fennoa-create-invoice', async (req) => {
  const preflight = handlePreflight(req)
  if (preflight) return preflight

  const headers = corsHeaders(req)

  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed', headers)
  }

  const auth = await requireAdmin(req)
  if (!auth.ok) return jsonError(auth.status, auth.error, headers)

  const payload = await parseJsonBody<{ kirjaus_id?: string }>(req, headers)
  if (payload instanceof Response) return payload
  const { kirjaus_id } = payload
  if (!kirjaus_id) {
    return jsonError(400, 'kirjaus_id required', headers)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const { data: kirjaus, error: fetchError } = await supabase
    .from('kirjaukset')
    .select(`
      *,
      order:orders(
        *,
        asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address),
        customer:profiles!orders_customer_id_fkey(id, full_name, email),
        asiakkuus:asiakkuudet(id, name, fennoa_customer_no, address, contact_email, y_tunnus)
      ),
      driver:profiles!kirjaukset_driver_id_fkey(id, full_name)
    `)
    .eq('id', kirjaus_id)
    .single<KirjausWithJoins>()

  if (fetchError || !kirjaus) {
    return jsonError(404, 'Kirjaus not found', headers)
  }

  if (kirjaus.fennoa_invoice_id) {
    return jsonError(409, 'Already synced', headers, {
      fennoa_invoice_id: kirjaus.fennoa_invoice_id,
    })
  }

  const { data: config } = await supabase
    .from('fennoa_config')
    .select('*')
    .limit(1)
    .single()

  if (!config) {
    return jsonError(500, 'Fennoa config not found', headers)
  }

  const order = kirjaus.order
  const asiakkuus = order?.asiakkuus ?? null
  const customer = order?.customer ?? null
  const driver = kirjaus.driver

  const invoiceDate = kirjaus.paivamaara
  const dueDate = addDays(invoiceDate, config.payment_term_days)

  const formData: Record<string, string> = {
    ...(asiakkuus?.fennoa_customer_no
      ? { customer_no: asiakkuus.fennoa_customer_no }
      : {
          name: asiakkuus?.name ?? customer?.full_name ?? 'Tuntematon asiakas',
          address: asiakkuus?.address ?? '',
          postalcode: '',
          city: '',
          country: 'FI',
        }),

    invoice_date: invoiceDate,
    due_date: dueDate,

    our_reference: driver?.full_name ?? '',
    your_reference: kirjaus.koodi,
  }

  if (config.invoice_series_id) {
    formData.sales_invoice_series_id = String(config.invoice_series_id)
  }

  const route = order?.asiakkuus_route ?? null
  const routeName = route
    ? `${route.name} (${route.pickup_address} → ${route.delivery_address})`
    : ''
  const rowName = `Kuljetus: ${routeName}`
  const unit = TYYPPI_UNITS[kirjaus.tyyppi] ?? config.default_unit

  formData['row[0][name]'] = rowName
  formData['row[0][description]'] = [
    `Koodi: ${kirjaus.koodi}`,
    `Rahti: ${order?.cargo_description ?? ''}`,
    `Pvm: ${kirjaus.paivamaara}`,
  ].join(' | ')
  formData['row[0][price]'] = String(kirjaus.unit_price ?? 0)
  formData['row[0][quantity]'] = '1'
  formData['row[0][unit]'] = unit
  formData['row[0][vatpercent]'] = String(config.vat_percent)

  if (config.account_code) {
    formData['row[0][account_code]'] = config.account_code
  }

  const result = await fennoaPostForm('/sales_api/add', formData)

  if (!result.ok) {
    await supabase
      .from('kirjaukset')
      .update({
        fennoa_status: 'error',
        fennoa_error: result.error?.substring(0, 500) ?? 'Unknown error',
      })
      .eq('id', kirjaus_id)

    return jsonError(502, `Fennoa invoice creation failed: ${result.error}`, headers)
  }

  const fennoaInvoiceId = (result.data?.id as number) ?? null
  const fennoaInvoiceNo = result.data?.invoice_no
    ? String(result.data.invoice_no)
    : null

  await supabase
    .from('kirjaukset')
    .update({
      fennoa_invoice_id: fennoaInvoiceId,
      fennoa_invoice_no: fennoaInvoiceNo,
      fennoa_status: 'draft',
      fennoa_synced_at: new Date().toISOString(),
      fennoa_error: null,
    })
    .eq('id', kirjaus_id)

  if (config.auto_approve && fennoaInvoiceId) {
    const approveResult = await fennoaPostForm(
      `/sales_api/do/approve/${fennoaInvoiceId}`,
      {}
    )
    if (approveResult.ok) {
      await supabase
        .from('kirjaukset')
        .update({ fennoa_status: 'approved' })
        .eq('id', kirjaus_id)

      if (config.auto_send) {
        const sendResult = await fennoaPostForm(
          `/sales_api/do/send/${fennoaInvoiceId}`,
          {}
        )
        if (sendResult.ok) {
          await supabase
            .from('kirjaukset')
            .update({ fennoa_status: 'sent' })
            .eq('id', kirjaus_id)
        }
      }
    }
  }

  return jsonOk(
    {
      success: true,
      fennoa_invoice_id: fennoaInvoiceId,
      fennoa_invoice_no: fennoaInvoiceNo,
    },
    headers,
  )
})

function addDays(dateStr: string, days: number): string {
  const date = new Date(dateStr)
  date.setDate(date.getDate() + days)
  return date.toISOString().split('T')[0]
}
