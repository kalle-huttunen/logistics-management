// Escaping for values interpolated into email HTML.
//
// Order fields and profile names are typed by users (a customer account fills
// in cargo, notes and its own name), and the emails go to admins, dispatchers
// and drivers. Every interpolated value must pass through escapeHtml (or
// escapeHtmlMultiline) so it renders as text and cannot inject links or markup.

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

// Safe in element text and in quoted attribute values.
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch])
}

// For free text typed in a textarea: escapes first, then keeps the user's line
// breaks, which HTML would otherwise collapse into spaces.
export function escapeHtmlMultiline(value: string): string {
  return escapeHtml(value).replace(/\r\n|\r|\n/g, '<br>')
}

// Gate for any URL that ends up in an href. Escaping alone does not stop
// `javascript:` or `data:` links, so only absolute http(s) URLs pass.
export function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}
