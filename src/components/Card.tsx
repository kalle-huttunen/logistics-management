import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode
}

export default function Card({ className, children, ...rest }: CardProps) {
  const cls =
    'rounded-[var(--radius-card)] border border-canvas-border bg-white shadow-card' +
    (className ? ' ' + className : '')
  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  )
}
