import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

/**
 * The figure card of the Campaign and Leads pages: a square icon tile on the
 * left, then the title, the figure and a one-line caption.
 */
export default function MarketingStat({ icon, tone, title, value, caption }: {
  icon: ReactNode
  /** Tile colours, e.g. 'bg-gray-900 text-white'. */
  tone: string
  title: string
  value: ReactNode
  caption: ReactNode
}) {
  return (
    <div className="card flex min-w-0 items-center gap-3.5 px-[18px] py-5">
      <span className={cn('flex h-11 w-11 flex-none items-center justify-center rounded-[10px]', tone)}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[11.5px] font-semibold text-gray-700">{title}</p>
        <p className="mt-0.5 text-[22px] font-bold leading-tight text-gray-900">{value}</p>
        <p className="mt-0.5 truncate text-[11.5px] text-gray-600">{caption}</p>
      </div>
    </div>
  )
}
