/**
 * The Manufacture Dashboard's period choices and the figures it derives from
 * the server's totals. The server adds up the builds; this decides what the
 * page says about them.
 */

export type DashRange = 'thisMonth' | 'lastMonth' | 'last3' | 'thisYear' | 'all' | 'custom'

export const DASH_RANGES: { value: DashRange; key: string; label: string }[] = [
  { value: 'thisMonth', key: 'mfgd_rangeThisMonth', label: 'This Month' },
  { value: 'lastMonth', key: 'mfgd_rangeLastMonth', label: 'Last Month' },
  { value: 'last3', key: 'mfgd_rangeLast3', label: 'Last 3 Months' },
  { value: 'thisYear', key: 'mfgd_rangeThisYear', label: 'This Year' },
  { value: 'all', key: 'mfgd_rangeAll', label: 'All Time' },
  { value: 'custom', key: 'mfgd_rangeCustom', label: 'Custom' },
]

/** A local date as YYYY-MM-DD - the shop's own calendar, as the other dashboards use. */
export function toDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * The dates a choice covers. "All time" sends neither end; a custom range
 * sends whichever ends were filled in, the earlier one first.
 */
export function dashRangeDates(
  type: DashRange,
  custom: { from: string; to: string },
  today: Date = new Date(),
): { from?: string; to?: string } {
  const year = today.getFullYear()
  const month = today.getMonth()
  switch (type) {
    case 'thisMonth':
      return { from: toDay(new Date(year, month, 1)), to: toDay(today) }
    case 'lastMonth':
      return { from: toDay(new Date(year, month - 1, 1)), to: toDay(new Date(year, month, 0)) }
    case 'last3':
      return { from: toDay(new Date(year, month - 2, 1)), to: toDay(today) }
    case 'thisYear':
      return { from: toDay(new Date(year, 0, 1)), to: toDay(today) }
    case 'all':
      return {}
    case 'custom': {
      const from = custom.from || undefined
      const to = custom.to || undefined
      // The server refuses a range that ends before it starts; turning it
      // round is what the person meant.
      if (from && to && from > to) return { from: to, to: from }
      return { from, to }
    }
  }
}

export type BuildTotals = {
  units: number
  material_cost: number
  extra_cost: number
  total_cost: number
  sales_value: number
  units_out: number
}

/**
 * What the period's totals mean. A figure that cannot be worked out - cost per
 * unit with nothing made - is null, so the page shows a dash, not a Tk 0
 * that reads as "free".
 */
export function buildFigures(totals: BuildTotals) {
  const expectedProfit = totals.sales_value - totals.total_cost
  return {
    /** Average over every unit made, labour and other charges included. */
    unitCost: totals.units > 0 ? totals.total_cost / totals.units : null,
    /** At the selling price each build was given, if all of it sells. */
    expectedProfit,
    profitPct: totals.total_cost > 0 ? Math.round((expectedProfit / totals.total_cost) * 1000) / 10 : null,
    /** Of the units made in the period, the share sold or used since. */
    soldPct: totals.units > 0 ? Math.min(100, Math.round((totals.units_out / totals.units) * 100)) : null,
    /** The share of the cost that was labour, transport and the like. */
    extraPct: totals.total_cost > 0 ? Math.round((totals.extra_cost / totals.total_cost) * 100) : null,
  }
}
