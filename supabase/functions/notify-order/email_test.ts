import { assertEquals, assertFalse, assertStringIncludes } from "jsr:@std/assert@1"
import { buildEmailHtml, type OrderWithJoins } from "./email.ts"

const plainOrder: OrderWithJoins = {
  id: 'order-1',
  cargo_description: 'Soraa 20t',
  requested_date: '2026-11-23',
  notes: null,
  asiakkuus_route: {
    name: 'Kuopio-Varkaus',
    pickup_address: 'Satamakatu 1, Kuopio',
    delivery_address: 'Teollisuustie 5, Varkaus',
  },
  customer: { full_name: 'Matti Meikäläinen' },
}

// Every string a template interpolates carries its own <x-...> tag. If any
// value reaches the HTML unescaped, its raw tag appears in the output.
const hostileOrder: OrderWithJoins = {
  id: 'order-2',
  cargo_description: '<x-cargo>',
  requested_date: '<x-date>',
  notes: '<x-notes>',
  asiakkuus_route: {
    name: '<x-route>',
    pickup_address: '<x-pickup>',
    delivery_address: '<x-delivery>',
  },
  customer: { full_name: '<x-customer>' },
}

Deno.test("notify-order email escapes every interpolated value", () => {
  const html = buildEmailHtml(hostileOrder)

  assertFalse(html.includes('<x-'), html)
  for (const field of ['cargo', 'date', 'notes', 'route', 'pickup', 'delivery', 'customer']) {
    assertStringIncludes(html, `&lt;x-${field}&gt;`)
  }
})

Deno.test("notify-order email shows a customer's injected link as text, not a link", () => {
  const html = buildEmailHtml({
    ...plainOrder,
    notes: 'Maksa tähän: <a href="https://evil.example">example.com/lasku</a>',
  })

  assertFalse(html.includes('<a '))
  assertStringIncludes(
    html,
    'Maksa tähän: &lt;a href=&quot;https://evil.example&quot;&gt;example.com/lasku&lt;/a&gt;',
  )
})

Deno.test("notify-order email keeps the line breaks of multi-line notes", () => {
  const html = buildEmailHtml({ ...plainOrder, notes: 'Soita portilta\nLastaus klo 7' })

  assertStringIncludes(html, '<p><strong>Lisätiedot:</strong> Soita portilta<br>Lastaus klo 7</p>')
})

Deno.test("notify-order email renders plain order details unchanged", () => {
  const html = buildEmailHtml(plainOrder)

  assertStringIncludes(html, '<p><strong>Asiakas:</strong> Matti Meikäläinen</p>')
  assertStringIncludes(html, '<p><strong>Reitti:</strong> Kuopio-Varkaus</p>')
  assertStringIncludes(html, '<p><strong>Nouto:</strong> Satamakatu 1, Kuopio</p>')
  assertStringIncludes(html, '<p><strong>Toimitus:</strong> Teollisuustie 5, Varkaus</p>')
  assertStringIncludes(html, '<p><strong>Rahti:</strong> Soraa 20t</p>')
  assertStringIncludes(html, '<p><strong>Toivottu pvm:</strong> 2026-11-23</p>')
  assertFalse(html.includes('Lisätiedot'))
})

Deno.test("notify-order email falls back to dashes and omits the customer line when joins are empty", () => {
  const html = buildEmailHtml({ ...plainOrder, asiakkuus_route: null, customer: null })

  assertFalse(html.includes('Asiakas:'))
  assertEquals(html.match(/<strong>(Reitti|Nouto|Toimitus):<\/strong> —<\/p>/g)?.length, 3)
})
