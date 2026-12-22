import type { ReactNode } from 'react'
import type { LeadStatus } from '../../../lib/leadBook'
import { cn } from '../../../lib/utils'

const STATUS_CLASS: Record<LeadStatus, string> = {
  new: 'bg-slate-100 text-slate-700',
  offered: 'bg-blue-50 text-blue-700',
  converted: 'bg-green-100 text-green-700',
  stopped: 'bg-red-100 text-red-700',
}

export function StatusPill({ status, children }: { status: LeadStatus; children: ReactNode }) {
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', STATUS_CLASS[status])}>
      {children}
    </span>
  )
}

// One colour per built-in category, as drawn; a shop's own category is grey.
const CATEGORY_CLASS: Record<string, string> = {
  bank: 'bg-blue-50 text-blue-700',
  ngo: 'bg-green-50 text-green-700',
  showroom: 'bg-orange-50 text-orange-700',
  govt: 'bg-violet-50 text-violet-700',
  edu: 'bg-cyan-50 text-cyan-700',
  hospital: 'bg-red-50 text-red-700',
  corporate: 'bg-slate-100 text-slate-700',
  shop: 'bg-yellow-50 text-yellow-700',
}

export function CategoryPill({ category, children }: { category: string; children: ReactNode }) {
  return (
    <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold', CATEGORY_CLASS[category] ?? 'bg-gray-100 text-gray-600')}>
      {children}
    </span>
  )
}
