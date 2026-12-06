import { escapeHtml } from "../_shared/html.ts"

export interface UserForWelcome {
  full_name: string
  email: string
  phone: string | null
  role: string
  mfa_required: boolean
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Ylläpitäjä',
  dispatcher: 'Ajojärjestelijä',
  customer: 'Asiakas',
  driver: 'Kuljettaja',
  subcontractor: 'Alihankkija',
}

// Kept out of index.ts so it can be unit-tested: importing index.ts starts
// Deno.serve. Every value is escaped (names and passwords may contain markup
// characters). loginUrl lands in an href, so the caller must have checked it
// with isHttpUrl first; escaping does not stop a `javascript:` URL.
export function buildEmailHtml(
  user: UserForWelcome,
  loginUrl: string,
  password: string,
): string {
  const roleName = ROLE_LABELS[user.role] ?? user.role
  const url = escapeHtml(loginUrl)

  const mfaSection = user.mfa_required
    ? `
    <h3>Kaksivaiheinen tunnistautuminen (MFA)</h3>
    <p>Tiliisi on asetettu kaksivaiheinen tunnistautuminen. Ensimmäisellä kirjautumiskerralla:</p>
    <ol>
      <li>Asenna puhelimeesi Authenticator-sovellus (esim. Google Authenticator tai Microsoft Authenticator)</li>
      <li>Kirjaudu sisään sähköpostilla ja salasanalla</li>
      <li>Skannaa näytölle ilmestyvä QR-koodi Authenticator-sovelluksella</li>
      <li>Syötä sovelluksen antama 6-numeroinen koodi</li>
    </ol>
    <p>Jatkossa tarvitset kirjautuessa aina Authenticator-sovelluksen koodin salasanan lisäksi.</p>
    `
    : ''

  return `
    <h2>Tervetuloa Example Logistics Kuljetushallintaan!</h2>
    <p>Hei ${escapeHtml(user.full_name)},</p>
    <p>Sinulle on luotu käyttäjätili Example Logistics Kuljetushallintaan. Alla kirjautumistietosi:</p>
    <table style="border-collapse: collapse; margin: 16px 0;">
      <tr>
        <td style="padding: 6px 12px; font-weight: bold; color: #555;">Kirjautumissivu</td>
        <td style="padding: 6px 12px;"><a href="${url}">${url}</a></td>
      </tr>
      <tr>
        <td style="padding: 6px 12px; font-weight: bold; color: #555;">Sähköposti</td>
        <td style="padding: 6px 12px;">${escapeHtml(user.email)}</td>
      </tr>
      <tr>
        <td style="padding: 6px 12px; font-weight: bold; color: #555;">Salasana</td>
        <td style="padding: 6px 12px; font-family: monospace;">${escapeHtml(password)}</td>
      </tr>
      <tr>
        <td style="padding: 6px 12px; font-weight: bold; color: #555;">Rooli</td>
        <td style="padding: 6px 12px;">${escapeHtml(roleName)}</td>
      </tr>
    </table>
    <p><strong>Vaihda salasanasi ensimmäisen kirjautumisen jälkeen.</strong></p>
    ${mfaSection}
    <hr>
    <p><small>Example Logistics Kuljetushallinta</small></p>
  `
}
