import { assertFalse, assertStringIncludes } from "jsr:@std/assert@1"
import { buildEmailHtml, type UserForWelcome } from "./email.ts"

const plainUser: UserForWelcome = {
  full_name: 'Maija Asiakas',
  email: 'maija@example.com',
  phone: null,
  role: 'customer',
  mfa_required: false,
}

Deno.test("notify-welcome email escapes every interpolated value", () => {
  const html = buildEmailHtml(
    { ...plainUser, full_name: '<x-name>', email: '<x-email>', role: '<x-role>' },
    'https://app.example.com/<x-url>',
    '<x-password>',
  )

  assertFalse(html.includes('<x-'), html)
  for (const field of ['name', 'email', 'role', 'url', 'password']) {
    assertStringIncludes(html, `&lt;x-${field}&gt;`)
  }
})

Deno.test("notify-welcome email keeps a quote in the login URL inside the href attribute", () => {
  // Passes isHttpUrl, so escaping is what keeps it from closing the attribute.
  const html = buildEmailHtml(plainUser, 'https://app.example.com/?a="><img src=x>', 'Salasana-1234')

  assertFalse(html.includes('"><img'))
  assertStringIncludes(
    html,
    '<a href="https://app.example.com/?a=&quot;&gt;&lt;img src=x&gt;">',
  )
})

Deno.test("notify-welcome email shows a password with markup characters exactly as typed", () => {
  const html = buildEmailHtml(plainUser, 'https://app.example.com', 'a<b>&"c\'d1234')

  assertStringIncludes(html, '>a&lt;b&gt;&amp;&quot;c&#39;d1234</td>')
})

Deno.test("notify-welcome email renders plain details, role label and login link unchanged", () => {
  const html = buildEmailHtml({ ...plainUser, role: 'driver' }, 'https://app.example.com', 'Salasana-1234')

  assertStringIncludes(html, '<p>Hei Maija Asiakas,</p>')
  assertStringIncludes(html, '<a href="https://app.example.com">https://app.example.com</a>')
  assertStringIncludes(html, '>maija@example.com</td>')
  assertStringIncludes(html, '>Salasana-1234</td>')
  assertStringIncludes(html, '>Kuljettaja</td>')
  assertFalse(html.includes('Kaksivaiheinen tunnistautuminen'))
})

Deno.test("notify-welcome email includes MFA setup steps only when MFA is required", () => {
  const html = buildEmailHtml({ ...plainUser, mfa_required: true }, 'https://app.example.com', 'Salasana-1234')

  assertStringIncludes(html, '<h3>Kaksivaiheinen tunnistautuminen (MFA)</h3>')
})
