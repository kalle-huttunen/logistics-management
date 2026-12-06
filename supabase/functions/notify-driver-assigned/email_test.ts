import { assertFalse, assertStringIncludes } from "jsr:@std/assert@1"
import { buildEmailHtml, type OrderData } from "./email.ts"

const plainOrder: OrderData = {
  id: 'order-1',
  asiakkuus_route: {
    name: 'Kuopio-Varkaus',
    pickup_address: 'Satamakatu 1, Kuopio',
    delivery_address: 'Teollisuustie 5, Varkaus',
  },
  cargo_description: 'Soraa 20t',
  requested_date: '2026-11-23',
  notes: null,
  truck: null,
}

// Every string a template interpolates carries its own <x-...> tag. If any
// value reaches the HTML unescaped, its raw tag appears in the output.
const hostileOrder: OrderData = {
  id: 'order-2',
  asiakkuus_route: {
    name: '<x-route>',
    pickup_address: '<x-pickup>',
    delivery_address: '<x-delivery>',
  },
  cargo_description: '<x-cargo>',
  requested_date: '<x-date>',
  notes: '<x-notes>',
  truck: { rekisterinumero: '<x-plate>', merkki: '<x-make>' },
}

for (const type of ['assigned', 'unassigned'] as const) {
  Deno.test(`notify-driver-assigned ${type} email escapes every interpolated value`, () => {
    const html = buildEmailHtml('<x-driver>', hostileOrder, type)

    assertFalse(html.includes('<x-'), html)
    for (
      const field of ['driver', 'route', 'pickup', 'delivery', 'cargo', 'date', 'notes', 'plate', 'make']
    ) {
      assertStringIncludes(html, `&lt;x-${field}&gt;`)
    }
  })
}

Deno.test("notify-driver-assigned email shows a customer's injected link as text, not a link", () => {
  const html = buildEmailHtml('Kalle Kuljettaja', {
    ...plainOrder,
    cargo_description: 'Soraa <a href="https://evil.example">kuittaa tästä</a>',
  }, 'assigned')

  assertFalse(html.includes('<a '))
  assertStringIncludes(
    html,
    '<p><strong>Rahti:</strong> Soraa &lt;a href=&quot;https://evil.example&quot;&gt;kuittaa tästä&lt;/a&gt;</p>',
  )
})

Deno.test("notify-driver-assigned email keeps the line breaks of multi-line notes", () => {
  const html = buildEmailHtml('Kalle', { ...plainOrder, notes: 'Soita portilta\nLastaus klo 7' }, 'assigned')

  assertStringIncludes(html, '<p><strong>Lisätiedot:</strong> Soita portilta<br>Lastaus klo 7</p>')
})

Deno.test("notify-driver-assigned email renders plain details and the truck line unchanged", () => {
  const html = buildEmailHtml('Kalle Kuljettaja', {
    ...plainOrder,
    truck: { rekisterinumero: 'ABC-123', merkki: 'Volvo' },
  }, 'assigned')

  assertStringIncludes(html, '<h2>Hei Kalle Kuljettaja, sinulle on määritetty uusi keikka</h2>')
  assertStringIncludes(html, '<p><strong>Reitti:</strong> Kuopio-Varkaus</p>')
  assertStringIncludes(html, '<p><strong>Nouto:</strong> Satamakatu 1, Kuopio</p>')
  assertStringIncludes(html, '<p><strong>Toimitus:</strong> Teollisuustie 5, Varkaus</p>')
  assertStringIncludes(html, '<p><strong>Rahti:</strong> Soraa 20t</p>')
  assertStringIncludes(html, '<p><strong>Pvm:</strong> 2026-11-23</p>')
  assertStringIncludes(html, '<p><strong>Auto:</strong> ABC-123 Volvo</p>')
  assertFalse(html.includes('Lisätiedot'))
  assertFalse(html.includes('ei enää ole sinun vastuullasi'))
})

Deno.test("notify-driver-assigned unassigned email says the job moved and has no truck line without a truck", () => {
  const html = buildEmailHtml('Kalle Kuljettaja', plainOrder, 'unassigned')

  assertStringIncludes(html, '<h2>Hei Kalle Kuljettaja, keikka on siirretty toiselle kuljettajalle</h2>')
  assertStringIncludes(html, '<p>Tämä keikka ei enää ole sinun vastuullasi:</p>')
  assertFalse(html.includes('Auto:'))
})
