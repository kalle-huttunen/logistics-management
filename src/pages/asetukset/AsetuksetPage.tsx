import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '@/lib/supabase'
import type {
  FennoaConfig,
  NotificationConfig,
} from '@/types/database'
import { SMS_PROVIDER_LABELS, type SmsProvider } from '@/types/database'
import PageHeader from '@/components/PageHeader'
import TabBar from '@/components/TabBar'
import Card from '@/components/Card'
import Button from '@/components/Button'
import Toggle from '@/components/Toggle'
import LoadingSpinner from '@/components/LoadingSpinner'
import ErrorMessage from '@/components/ErrorMessage'
import { FormField, fieldClass } from '@/components/FormField'
import { logAction } from '@/lib/audit'
import { useToast } from '@/lib/use-toast'

type TabKey = 'fennoa' | 'ilmoitukset'

const TABS: { value: TabKey; label: string }[] = [
  { value: 'fennoa', label: 'Fennoa' },
  { value: 'ilmoitukset', label: 'Ilmoitukset' },
]

export default function AsetuksetPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('fennoa')
  const [fennoaConfig, setFennoaConfig] = useState<FennoaConfig | null>(null)
  const [notifConfig, setNotifConfig] = useState<NotificationConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchConfigs = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [fennoaRes, notifRes] = await Promise.all([
      supabase.from('fennoa_config').select('*').limit(1).single(),
      supabase.from('notification_config').select('*').limit(1).single(),
    ])
    if (fennoaRes.error || notifRes.error) {
      setError('Asetusten haku epäonnistui')
      console.error(fennoaRes.error ?? notifRes.error)
    } else {
      if (fennoaRes.data) setFennoaConfig(fennoaRes.data as FennoaConfig)
      if (notifRes.data) setNotifConfig(notifRes.data as NotificationConfig)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(fetchConfigs)
  }, [fetchConfigs])

  return (
    <div>
      <PageHeader title="Asetukset" subtitle="Fennoa, ilmoitukset" />

      <div className="mb-4">
        <TabBar
          items={TABS}
          value={activeTab}
          onChange={setActiveTab}
          ariaLabel="Asetukset-välilehdet"
        />
      </div>

      {loading && <LoadingSpinner />}
      {error && <ErrorMessage message={error} onRetry={fetchConfigs} />}

      {!loading && !error && activeTab === 'fennoa' && fennoaConfig && (
        <FennoaConfigSection config={fennoaConfig} onSaved={fetchConfigs} />
      )}

      {!loading && !error && activeTab === 'ilmoitukset' && notifConfig && (
        <NotificationConfigSection config={notifConfig} onSaved={fetchConfigs} />
      )}
    </div>
  )
}

function FennoaConfigSection({
  config,
  onSaved,
}: {
  config: FennoaConfig
  onSaved: () => void
}) {
  const { showToast } = useToast()
  const [vatPercent, setVatPercent] = useState(String(config.vat_percent))
  const [paymentTermDays, setPaymentTermDays] = useState(
    String(config.payment_term_days),
  )
  const [accountCode, setAccountCode] = useState(config.account_code ?? '')
  const [defaultUnit, setDefaultUnit] = useState(config.default_unit)
  const [autoApprove, setAutoApprove] = useState(config.auto_approve)
  const [autoSend, setAutoSend] = useState(config.auto_send)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setSuccess(false)

    const { error } = await supabase
      .from('fennoa_config')
      .update({
        vat_percent: parseFloat(vatPercent),
        payment_term_days: parseInt(paymentTermDays, 10),
        auto_approve: autoApprove,
        auto_send: autoSend,
        account_code: accountCode || null,
        default_unit: defaultUnit,
      })
      .eq('id', config.id)

    setSaving(false)
    if (error) {
      console.error('Fennoa config update failed:', error)
      showToast({ message: 'Fennoa-asetusten tallennus epäonnistui.' })
      return
    }

    logAction('update', 'config', config.id, { section: 'fennoa' })
    onSaved()
    setSuccess(true)
    setTimeout(() => setSuccess(false), 2000)
  }

  return (
    <Card className="max-w-[560px]">
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div>
          <div className="text-sm font-semibold text-ink">Fennoa-integraatio</div>
          <div className="mt-0.5 text-xs text-ink-3">
            Laskutuksen oletusarvot ja automaation tila
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="ALV-%">
            <input
              type="number"
              step="0.5"
              value={vatPercent}
              onChange={(e) => setVatPercent(e.target.value)}
              className={`${fieldClass} tabular-nums`}
            />
          </FormField>
          <FormField label="Maksuaika (pv)">
            <input
              type="number"
              value={paymentTermDays}
              onChange={(e) => setPaymentTermDays(e.target.value)}
              className={`${fieldClass} tabular-nums`}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Tilikoodi">
            <input
              value={accountCode}
              onChange={(e) => setAccountCode(e.target.value)}
              placeholder="Esim. 3000"
              className={fieldClass}
            />
          </FormField>
          <FormField label="Oletusyksikkö">
            <input
              value={defaultUnit}
              onChange={(e) => setDefaultUnit(e.target.value)}
              className={fieldClass}
            />
          </FormField>
        </div>

        <div className="border-t border-canvas-border pt-2">
          <Toggle
            checked={autoApprove}
            onChange={setAutoApprove}
            label="Automaattihyväksyntä"
            description="Hyväksy laskut Fennoassa heti luonnin jälkeen"
          />
          <div className="border-t border-canvas-border">
            <Toggle
              checked={autoSend}
              onChange={setAutoSend}
              label="Automaattilähetys Fennoaan"
              description="Lähetä lasku asiakkaalle hyväksynnän jälkeen"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Tallennetaan…' : 'Tallenna Fennoa-asetukset'}
          </Button>
          {success && (
            <span className="text-sm text-success">Tallennettu</span>
          )}
        </div>
      </form>
    </Card>
  )
}

function NotificationConfigSection({
  config,
  onSaved,
}: {
  config: NotificationConfig
  onSaved: () => void
}) {
  const { showToast } = useToast()
  const [emailEnabled, setEmailEnabled] = useState(config.email_enabled)
  const [smsEnabled, setSmsEnabled] = useState(config.sms_enabled)
  const [notifyOnAssign, setNotifyOnAssign] = useState(config.notify_on_assign)
  const [smsProvider, setSmsProvider] = useState<SmsProvider>(config.sms_provider)
  const [smsSender, setSmsSender] = useState(config.sms_sender)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setSuccess(false)

    const { error } = await supabase
      .from('notification_config')
      .update({
        email_enabled: emailEnabled,
        sms_enabled: smsEnabled,
        sms_provider: smsProvider,
        sms_sender: smsSender,
        notify_on_assign: notifyOnAssign,
      })
      .eq('id', config.id)

    setSaving(false)
    if (error) {
      console.error('Notification config update failed:', error)
      showToast({ message: 'Ilmoitusasetusten tallennus epäonnistui.' })
      return
    }

    logAction('update', 'config', config.id, { section: 'notifications' })
    onSaved()
    setSuccess(true)
    setTimeout(() => setSuccess(false), 2000)
  }

  return (
    <Card className="max-w-[560px]">
      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div>
          <div className="text-sm font-semibold text-ink">Ilmoitukset</div>
          <div className="mt-0.5 text-xs text-ink-3">
            Sähköposti- ja SMS-ilmoitusten kanavat
          </div>
        </div>

        <div>
          <Toggle
            checked={emailEnabled}
            onChange={setEmailEnabled}
            label="Sähköposti"
            description="Kuljettajille ja asiakkaille"
          />
          <div className="border-t border-canvas-border">
            <Toggle
              checked={smsEnabled}
              onChange={setSmsEnabled}
              label="SMS"
              description="Kuljettajille keikan määrityksestä"
            />
          </div>
          <div className="border-t border-canvas-border">
            <Toggle
              checked={notifyOnAssign}
              onChange={setNotifyOnAssign}
              label="Ilmoita kuskille keikan määrityksestä"
              description="Lähetä viesti heti, kun keikka on kohdistettu"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-canvas-border pt-3">
          <FormField label="SMS-palveluntarjoaja">
            <select
              value={smsProvider}
              onChange={(e) => setSmsProvider(e.target.value as SmsProvider)}
              className={fieldClass}
            >
              {Object.entries(SMS_PROVIDER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Lähettäjän nimi">
            <input
              value={smsSender}
              onChange={(e) => setSmsSender(e.target.value)}
              placeholder="Example Logistics"
              className={fieldClass}
            />
          </FormField>
        </div>

        <p className="text-xs text-ink-3">
          SMS-palvelun API-avaimet asetetaan Supabase-ympäristömuuttujissa
          (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN). Kuskin puhelinnumero haetaan
          käyttäjäprofiilista.
        </p>

        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Tallennetaan…' : 'Tallenna ilmoitusasetukset'}
          </Button>
          {success && (
            <span className="text-sm text-success">Tallennettu</span>
          )}
        </div>
      </form>
    </Card>
  )
}

