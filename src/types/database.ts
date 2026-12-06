export type UserRole = 'admin' | 'dispatcher' | 'customer' | 'driver' | 'subcontractor'

export type OrderStatus = 'tilattu' | 'kuski_maaritetty' | 'lastattu' | 'purettu' | 'kirjattu'

export type KirjausTyyppi = 'tonni' | 'kuutio' | 'keikka'

export type TruckStatus = 'kaytossa' | 'huollossa' | 'poistettu'

export type FennoaStatus = 'draft' | 'approved' | 'sent' | 'error'

export interface Asiakkuus {
  id: string
  name: string
  y_tunnus: string | null
  address: string | null
  contact_email: string | null
  contact_phone: string | null
  notes: string | null
  active: boolean
  km_rate: number | null
  pricing_notes: string | null
  fennoa_customer_id: number | null
  fennoa_customer_no: string | null
  fennoa_synced_at: string | null
  created_at: string
  updated_at: string
}

// Narrow join shapes — what the UI queries actually select on relations.
// Kept separate from the full row types so TS matches the real shape rather
// than pretending every Supabase `select('*, customer:profiles(full_name)')`
// returned a full Profile/Asiakkuus.
export interface ProfileRef {
  id?: string
  full_name: string
}

export interface AsiakkuusRef {
  id?: string
  name: string
}

export interface AsiakkuusRoute {
  id: string
  asiakkuus_id: string
  name: string
  pickup_address: string
  delivery_address: string
  notes: string | null
  active: boolean
  created_at: string
  updated_at: string
  // Joined
  asiakkuus?: AsiakkuusRef
  prices?: AsiakkuusRoutePrice[]
}

export interface AsiakkuusRoutePrice {
  id: string
  asiakkuus_route_id: string
  tyyppi: KirjausTyyppi
  unit_price: number
  active: boolean
  created_at: string
  updated_at: string
}

export interface AsiakkuusRouteRef {
  id?: string
  name: string
  pickup_address: string
  delivery_address: string
}

export interface TruckRef {
  id?: string
  rekisterinumero: string
  merkki: string
}

export interface Truck {
  id: string
  rekisterinumero: string
  merkki: string
  malli: string | null
  vuosi: number | null
  hyotykuorma_kg: number | null
  status: TruckStatus
  last_known_odometer: number | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface FennoaConfig {
  id: string
  vat_percent: number
  payment_term_days: number
  auto_approve: boolean
  auto_send: boolean
  account_code: string | null
  invoice_series_id: number | null
  default_unit: string
  updated_at: string
}

export interface Profile {
  id: string
  email: string
  full_name: string
  role: UserRole
  phone: string | null
  asiakkuus_id: string | null
  active: boolean
  mfa_required: boolean
  must_change_password: boolean
  created_at: string
  updated_at: string
  // Joined
  asiakkuus?: AsiakkuusRef
}

export interface Order {
  id: string
  code: string
  customer_id: string
  driver_id: string | null
  truck_id: string | null
  assigned_by: string | null
  asiakkuus_route_id: string
  cargo_description: string
  weight_kg: number | null
  requested_date: string
  pickup_time: string | null
  notes: string | null
  asiakkuus_id: string | null
  status: OrderStatus
  archived: boolean
  deleted_at: string | null
  deleted_by: string | null
  created_at: string
  updated_at: string
  // Joined fields
  customer?: ProfileRef
  driver?: ProfileRef
  asiakkuus?: AsiakkuusRef
  asiakkuus_route?: AsiakkuusRouteRef
  truck?: TruckRef
}

export interface Kirjaus {
  id: string
  order_id: string
  driver_id: string
  truck_id: string | null
  odometer_start: number | null
  odometer_end: number | null
  koodi: string
  tyyppi: KirjausTyyppi
  paivamaara: string
  unit_price: number | null
  total_price: number | null
  approved: boolean
  fennoa_invoice_id: number | null
  fennoa_invoice_no: string | null
  fennoa_status: FennoaStatus | null
  fennoa_synced_at: string | null
  fennoa_error: string | null
  created_at: string
  // Joined fields
  order?: Order
  driver?: ProfileRef
  truck?: TruckRef
}

export type SmsProvider = 'twilio'

export interface NotificationConfig {
  id: string
  email_enabled: boolean
  sms_enabled: boolean
  sms_provider: SmsProvider
  sms_sender: string
  notify_on_assign: boolean
  updated_at: string
}

export const SMS_PROVIDER_LABELS: Record<SmsProvider, string> = {
  twilio: 'Twilio',
}

export interface AuditLogEntry {
  id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  metadata: Record<string, unknown>
  created_at: string
  // Joined
  actor?: ProfileRef
}

export interface Tyoaikakirjaus {
  id: string
  driver_id: string
  paivamaara: string
  start_time: string
  end_time: string
  break_minutes: number
  total_km: number | null
  notes: string | null
  approved: boolean
  approved_by: string | null
  approved_at: string | null
  fennoa_synced_at: string | null
  fennoa_error: string | null
  created_at: string
  updated_at: string
  // Joined fields
  driver?: ProfileRef
}

/** Lifecycle order of the statuses (kanban columns, route-line stops). */
export const ORDER_STATUS_SEQUENCE: OrderStatus[] = [
  'tilattu',
  'kuski_maaritetty',
  'lastattu',
  'purettu',
  'kirjattu',
]

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  tilattu: 'Tilattu',
  kuski_maaritetty: 'Kuski määritetty',
  lastattu: 'Lastattu',
  purettu: 'Purettu',
  kirjattu: 'Kirjattu',
}

/**
 * Status dot colours (used by `<StatusPill />` and `<RouteLine />`).
 * Defined as `--color-status-*` in `src/index.css`, which Tailwind v4
 * exposes as `bg-status-*` utilities. The legacy pastel pill map
 * (ORDER_STATUS_COLORS) is gone; every status pill is a StatusPill.
 */
export const ORDER_STATUS_DOT: Record<OrderStatus, string> = {
  tilattu: 'bg-status-tilattu',
  kuski_maaritetty: 'bg-status-kuski-maaritetty',
  lastattu: 'bg-status-lastattu',
  purettu: 'bg-status-purettu',
  kirjattu: 'bg-status-kirjattu',
}

/** 3 px left edge in the stage colour (kanban cards, calendar blocks). */
export const ORDER_STATUS_EDGE: Record<OrderStatus, string> = {
  tilattu: 'border-l-status-tilattu',
  kuski_maaritetty: 'border-l-status-kuski-maaritetty',
  lastattu: 'border-l-status-lastattu',
  purettu: 'border-l-status-purettu',
  kirjattu: 'border-l-status-kirjattu',
}

export const KIRJAUS_TYYPPI_LABELS: Record<KirjausTyyppi, string> = {
  tonni: 'Tonni',
  kuutio: 'Kuutio',
  keikka: 'Keikka',
}

export const TRUCK_STATUS_LABELS: Record<TruckStatus, string> = {
  kaytossa: 'Käytössä',
  huollossa: 'Huollossa',
  poistettu: 'Poistettu',
}

export const TRUCK_STATUS_COLORS: Record<TruckStatus, string> = {
  kaytossa: 'bg-success-bg text-success',
  huollossa: 'bg-warning-bg text-warning',
  poistettu: 'bg-canvas text-ink-2',
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Ylläpitäjä',
  dispatcher: 'Ajojärjestelijä',
  customer: 'Asiakas',
  driver: 'Kuljettaja',
  subcontractor: 'Alihankkija',
}
