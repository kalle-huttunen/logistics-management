import { Link } from 'react-router-dom'
import { ArrowLeft, ShieldCheck } from 'lucide-react'

// Draft tietosuojaseloste — vaatii juristin tarkistuksen ennen tuotantoa.
// Rekisterinpitäjän tiedot ja sähköpostit ovat placeholdereita (TÄYTÄ ENNEN JULKAISUA).

export default function TietosuojaPage() {
  return (
    <div className="min-h-dvh bg-canvas px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-canvas-border bg-white shadow-card">
            <ShieldCheck size={20} className="text-brand-800" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-ink">Tietosuojaseloste</h1>
        </div>

        <div className="mb-4 rounded-lg border border-warning/30 bg-warning-bg p-3 text-sm text-ink">
          <strong>LUONNOS</strong> — tämä seloste on alustava. Rekisterinpitäjän
          tiedot, yhteystiedot ja säilytysajat vahvistetaan juristin kanssa ennen
          tuotantokäyttöä.
        </div>

        <div className="space-y-6 rounded-lg bg-white p-6 text-sm text-ink-2 shadow-sm">
          <Section title="1. Rekisterinpitäjä">
            <p>
              Example Logistics Oy<br />
              Y-tunnus: <em>[TÄYDENNETTÄVÄ]</em>
              <br />
              Osoite: <em>[TÄYDENNETTÄVÄ]</em>
              <br />
              Sähköposti: <em>tietosuoja@example.com</em>
            </p>
          </Section>

          <Section title="2. Rekisterin nimi">
            <p>Example Logistics Kuljetushallinta -järjestelmän käyttäjä- ja tilausrekisteri.</p>
          </Section>

          <Section title="3. Henkilötietojen käsittelyn tarkoitus ja oikeusperuste">
            <p>Henkilötietoja käsitellään seuraaviin tarkoituksiin:</p>
            <ul className="ml-5 list-disc space-y-1">
              <li>Kuljetustilausten vastaanotto, kohdistaminen ja toteutus</li>
              <li>Asiakas-, kuljettaja- ja alihankkijasuhteiden hoitaminen</li>
              <li>Laskutus ja kirjanpito (sis. Fennoa-integraatio)</li>
              <li>Työajan seuranta työsopimuslain edellyttämässä laajuudessa</li>
              <li>Järjestelmän tietoturvan ja väärinkäytösten seuranta (audit log)</li>
            </ul>
            <p>
              Oikeusperuste: sopimuksen täyttäminen (GDPR 6 art. 1 b), lakisääteinen
              velvoite (6 art. 1 c — kirjanpito- ja työsopimuslaki) sekä oikeutettu etu
              (6 art. 1 f — järjestelmän tietoturva).
            </p>
          </Section>

          <Section title="4. Rekisterin tietosisältö">
            <ul className="ml-5 list-disc space-y-1">
              <li>
                <strong>Käyttäjät:</strong> nimi, sähköposti, puhelinnumero, rooli
                (asiakas, kuljettaja, ajojärjestelijä, ylläpitäjä, alihankkija),
                asiakkuus, MFA-vaatimus
              </li>
              <li>
                <strong>Asiakkuudet:</strong> yrityksen nimi, Y-tunnus, osoite,
                yhteystiedot, hinnoittelutiedot
              </li>
              <li>
                <strong>Tilaukset:</strong> nouto- ja toimitusosoitteet, kuorman
                tiedot, tilattu päivä, tilauksen tila
              </li>
              <li>
                <strong>Kirjaukset:</strong> toimituksen tiedot, hinta, laskutustila
              </li>
              <li>
                <strong>Työaikakirjaukset:</strong> työpäivä, työaika, tauot,
                ajetut kilometrit
              </li>
              <li>
                <strong>Audit log:</strong> kuka teki mitä ja milloin (tietoturvan
                valvontaa varten)
              </li>
            </ul>
          </Section>

          <Section title="5. Tietolähteet">
            <p>
              Tiedot saadaan rekisteröidyltä itseltään, hänen työnantajaltaan
              (asiakasyritys) tai Example Logisticsin omasta toiminnasta (ajojärjestelijän ja
              ylläpitäjän tekemät kirjaukset).
            </p>
          </Section>

          <Section title="6. Tietojen luovutukset">
            <p>
              Tietoja ei luovuteta markkinointitarkoituksiin. Tietoja käsitellään
              seuraavien alikäsittelijöiden avulla, joilla on DPA (Data Processing
              Agreement) Example Logisticsin kanssa:
            </p>
            <ul className="ml-5 list-disc space-y-1">
              <li>
                <strong>Supabase</strong> (Supabase Inc., USA → EU-serverit) —
                tietokanta, autentikointi
              </li>
              <li>
                <strong>Vercel</strong> — sovelluksen käyttöliittymä
              </li>
              <li>
                <strong>Resend</strong> — sähköposti-ilmoitukset
              </li>
              <li>
                <strong>Twilio</strong> — SMS-ilmoitukset
              </li>
              <li>
                <strong>Fennoa Oy</strong> — taloushallinto ja laskutus
              </li>
            </ul>
            <p>
              EU:n ulkopuoliset siirrot perustuvat vakiosopimuslausekkeisiin (SCC) tai
              EU–US Data Privacy Framework -järjestelyyn.
            </p>
          </Section>

          <Section title="7. Säilytysajat">
            <ul className="ml-5 list-disc space-y-1">
              <li>
                Käyttäjätilit: aktiivisen käyttösuhteen ajan + 2 vuotta viimeisestä
                kirjautumisesta
              </li>
              <li>Tilaukset ja kirjaukset: kirjanpitolain mukaisesti 6 vuotta tilikauden päättymisestä</li>
              <li>Työaikakirjaukset: työsopimuslain mukaisesti vähintään 2 vuotta</li>
              <li>Audit log: 2 vuotta, minkä jälkeen anonymisointi tai arkistointi</li>
            </ul>
          </Section>

          <Section title="8. Rekisteröidyn oikeudet">
            <p>Rekisteröidyllä on oikeus:</p>
            <ul className="ml-5 list-disc space-y-1">
              <li>Saada tieto siitä, käsitelläänkö hänen tietojaan</li>
              <li>Saada itseään koskevat tiedot</li>
              <li>Vaatia virheellisten tietojen korjaamista</li>
              <li>
                Vaatia tietojen poistamista, ellei lakisääteinen säilytysvelvoite estä
                (kirjanpitolaki 6 v)
              </li>
              <li>Vaatia käsittelyn rajoittamista</li>
              <li>Saada tiedot siirrettäväksi toiselle rekisterinpitäjälle</li>
              <li>
                Tehdä valitus tietosuojavaltuutetun toimistolle
                (tietosuoja.fi)
              </li>
            </ul>
            <p>
              Pyynnöt osoitetaan yllä olevaan rekisterinpitäjän sähköpostiin.
              Vastausaika on enintään kuukausi.
            </p>
          </Section>

          <Section title="9. Tietoturva">
            <ul className="ml-5 list-disc space-y-1">
              <li>Kaikki liikenne salattu HTTPS:llä</li>
              <li>Kaksivaiheinen tunnistautuminen (MFA) pakotettu ylläpitäjille ja asiakkaille</li>
              <li>Row-Level Security -politiikat tietokantatasolla</li>
              <li>Pääsy rajattu roolin perusteella</li>
              <li>Audit log kriittisistä toimista</li>
              <li>Säännölliset varmuuskopiot ja palautustestit</li>
            </ul>
          </Section>

          <Section title="10. Evästeet ja seuranta">
            <p>
              Sovellus käyttää vain toiminnallisia evästeitä (kirjautuminen,
              istunnonhallinta). Vercel Analytics ja Speed Insights keräävät
              anonyymejä käyttötilastoja (sivulataukset, suorituskyky-mittarit) ilman
              henkilötunnistetta tai IP-osoitetta.
            </p>
          </Section>

          <Section title="11. Muutokset tähän selosteeseen">
            <p>
              Seloste päivitetään tarvittaessa. Merkittävistä muutoksista ilmoitetaan
              sovelluksen kautta tai sähköpostitse.
            </p>
          </Section>

          <p className="text-xs text-ink-3">
            Viimeksi päivitetty: <em>[PÄIVITÄ JULKAISUN YHTEYDESSÄ]</em>
          </p>
        </div>

        <div className="mt-6">
          <Link
            to="/"
            className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-900"
          >
            <ArrowLeft size={14} />
            Takaisin kirjautumiseen
          </Link>
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  )
}
