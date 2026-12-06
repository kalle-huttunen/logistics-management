import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1"
import { escapeHtml, escapeHtmlMultiline, isHttpUrl } from "./html.ts"

Deno.test("escapeHtml turns injected markup into inert text", () => {
  assertEquals(
    escapeHtml(`<a href="https://evil.example" title='x'>Tom & Jerry</a>`),
    '&lt;a href=&quot;https://evil.example&quot; title=&#39;x&#39;&gt;Tom &amp; Jerry&lt;/a&gt;',
  )
})

Deno.test("escapeHtml escapes & first, so an entity the user typed shows literally", () => {
  assertEquals(escapeHtml('&lt;b&gt;'), '&amp;lt;b&amp;gt;')
})

Deno.test("escapeHtml leaves ordinary Finnish text unchanged", () => {
  const text = 'Soraa 20t, Äänekoski → Varkaus (klo 7.00)'
  assertEquals(escapeHtml(text), text)
})

Deno.test("escapeHtmlMultiline keeps every line-break style as <br>", () => {
  assertEquals(
    escapeHtmlMultiline('rivi 1\nrivi 2\r\nrivi 3\rrivi 4'),
    'rivi 1<br>rivi 2<br>rivi 3<br>rivi 4',
  )
})

Deno.test("escapeHtmlMultiline escapes before adding <br>, so only its own tags survive", () => {
  assertEquals(escapeHtmlMultiline('<br>\n<b>'), '&lt;br&gt;<br>&lt;b&gt;')
})

Deno.test("isHttpUrl accepts absolute http and https URLs", () => {
  assert(isHttpUrl('https://app.example.com'))
  assert(isHttpUrl('https://app.example.com/login?next=%2F'))
  assert(isHttpUrl('http://localhost:5173'))
})

Deno.test("isHttpUrl rejects script, data and other non-http links", () => {
  for (
    const url of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      ' javascript:alert(1)',
      'java\tscript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'mailto:someone@example.com',
      'ftp://example.com/file',
    ]
  ) {
    assertFalse(isHttpUrl(url), url)
  }
})

Deno.test("isHttpUrl rejects relative and empty values", () => {
  assertFalse(isHttpUrl('/login'))
  assertFalse(isHttpUrl('app.example.com'))
  assertFalse(isHttpUrl(''))
})
