import { supabase } from './supabase'

export async function syncCustomerToFennoa(asiakkuusId: string) {
  const { data, error } = await supabase.functions.invoke('fennoa-sync-customer', {
    body: { asiakkuus_id: asiakkuusId },
  })

  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}

export async function createFennoaInvoice(kirjausId: string) {
  const { data, error } = await supabase.functions.invoke('fennoa-create-invoice', {
    body: { kirjaus_id: kirjausId },
  })

  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}

export async function approveFennoaInvoice(kirjausId: string, send = false) {
  const { data, error } = await supabase.functions.invoke('fennoa-approve-invoice', {
    body: { kirjaus_id: kirjausId, send },
  })

  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}
