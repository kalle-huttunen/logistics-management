import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'ghost' | 'icon' | 'quiet' | 'danger'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  children?: ReactNode
}

// min-h-11 keeps the 44 px touch target on phones and tablets (Safety Rule
// 11). Only a fine pointer (mouse/trackpad) at lg+ shrinks to 32 px, so an
// iPad in landscape (1180 px, coarse pointer) keeps full-size targets.
const BASE =
  'inline-flex items-center justify-center gap-2 min-h-11 lg:pointer-fine:min-h-8 rounded-[var(--radius-button)] text-body lg:pointer-fine:text-small font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-800 disabled:cursor-not-allowed disabled:opacity-50'

const PAD = 'px-4 py-2 lg:pointer-fine:px-3 lg:pointer-fine:py-1'
const SQUARE = 'h-11 w-11 lg:pointer-fine:h-8 lg:pointer-fine:w-8'

const STYLES: Record<Variant, string> = {
  primary: `${PAD} bg-brand-800 text-white hover:bg-brand-900`,
  ghost: `${PAD} border border-canvas-border bg-white text-ink-2 hover:border-canvas-border-strong hover:bg-canvas hover:text-ink`,
  danger: `${PAD} bg-danger text-white hover:bg-danger/90`,
  // Bordered square, icon only (refresh, settings…).
  icon: `${SQUARE} border border-canvas-border bg-white text-ink-2 hover:border-canvas-border-strong hover:bg-canvas`,
  // Borderless square, icon only, for low-emphasis inline actions on cards.
  quiet: `${SQUARE} text-ink-3 hover:bg-canvas hover:text-ink`,
}

export default function Button({
  variant = 'primary',
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const cls = `${BASE} ${STYLES[variant]}${className ? ' ' + className : ''}`
  return (
    <button type={type} className={cls} {...rest}>
      {children}
    </button>
  )
}
