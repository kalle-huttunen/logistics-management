import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/use-auth'
import type { Order } from '@/types/database'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import PageHeader from '@/components/PageHeader'
import {
  DriverKirjausCard,
  NewKirjausForm,
  type DriverKirjausWithOrder,
} from './DriverKirjausForms'

export default function DriverKirjausView() {
  const { user } = useAuth()
  const [orders, setOrders] = useState<Order[]>([])
  const [kirjaukset, setKirjaukset] = useState<DriverKirjausWithOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)

    const [ordersRes, kirjauksetRes] = await Promise.all([
      supabase
        .from('orders')
        .select<string, Order>(
          '*, customer:profiles!orders_customer_id_fkey(id, full_name), asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), truck:trucks(id, rekisterinumero, merkki)',
        )
        .eq('driver_id', user!.id)
        .eq('archived', false)
        .is('deleted_at', null)
        .eq('status', 'purettu')
        .order('requested_date', { ascending: false }),
      supabase
        .from('kirjaukset')
        .select<string, DriverKirjausWithOrder>(
          '*, order:orders(asiakkuus_route_id, asiakkuus_route:asiakkuus_routes(name, pickup_address, delivery_address), customer:profiles!orders_customer_id_fkey(full_name)), truck:trucks(id, rekisterinumero, merkki)',
        )
        .eq('driver_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(30),
    ])

    if (ordersRes.error || kirjauksetRes.error) {
      setError('Tietojen haku epäonnistui')
      console.error(ordersRes.error || kirjauksetRes.error)
    } else {
      setOrders(ordersRes.data ?? [])
      setKirjaukset(kirjauksetRes.data ?? [])
    }
    setLoading(false)
  }, [user])

  useEffect(() => {
    Promise.resolve().then(fetchData)
  }, [fetchData])

  return (
    <div>
      <PageHeader
        title="Kirjaus"
        subtitle={
          loading
            ? undefined
            : `${orders.length} kirjattavaa · ${kirjaukset.length} omaa kirjausta`
        }
      />

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchData} />}

      {!loading && !error && (
        <>
          <section className="mb-6">
            <h2 className="mb-3 font-display text-small font-semibold text-ink-3">
              Kirjattavat keikat
            </h2>
            {orders.length === 0 ? (
              <p className="py-4 text-small text-ink-3">
                Ei kirjattavia keikkoja. Merkitse ensin keikka puretuksi Tilaukset-välilehdellä.
              </p>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => (
                  <NewKirjausForm key={order.id} order={order} onSaved={fetchData} />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 font-display text-small font-semibold text-ink-3">
              Omat kirjaukset
            </h2>
            <p className="mb-3 text-label text-ink-3">
              Voit muokata omaa kirjaustasi kunnes ylläpito hyväksyy sen.
            </p>
            {kirjaukset.length === 0 ? (
              <p className="py-4 text-small text-ink-3">Ei vielä kirjauksia.</p>
            ) : (
              <div className="space-y-2">
                {kirjaukset.map((k) => (
                  <DriverKirjausCard key={k.id} kirjaus={k} onUpdated={fetchData} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
