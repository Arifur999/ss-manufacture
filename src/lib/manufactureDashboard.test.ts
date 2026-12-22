import { describe, expect, it } from 'vitest'
import { buildFigures, dashRangeDates } from './manufactureDashboard'

const today = new Date(2026, 11, 22) // 22 Dec 2026, local time
const noCustom = { from: '', to: '' }

describe('dashRangeDates', () => {
  it('covers this month up to today', () => {
    expect(dashRangeDates('thisMonth', noCustom, today)).toEqual({ from: '2026-12-01', to: '2026-12-22' })
  })

  it('covers all of last month, to its real last day', () => {
    expect(dashRangeDates('lastMonth', noCustom, today)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(dashRangeDates('lastMonth', noCustom, new Date(2026, 2, 5))).toEqual({ from: '2026-02-01', to: '2026-02-28' })
  })

  it('takes last month across the new year', () => {
    expect(dashRangeDates('lastMonth', noCustom, new Date(2027, 0, 10))).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  })

  it('counts this month as one of the last three', () => {
    expect(dashRangeDates('last3', noCustom, today)).toEqual({ from: '2026-10-01', to: '2026-12-22' })
    expect(dashRangeDates('last3', noCustom, new Date(2027, 0, 3))).toEqual({ from: '2026-11-01', to: '2027-01-03' })
  })

  it('covers the year so far and all time', () => {
    expect(dashRangeDates('thisYear', noCustom, today)).toEqual({ from: '2026-01-01', to: '2026-12-22' })
    expect(dashRangeDates('all', noCustom, today)).toEqual({})
  })

  it('sends whichever custom ends are filled, earlier first', () => {
    expect(dashRangeDates('custom', { from: '2026-12-01', to: '' }, today)).toEqual({ from: '2026-12-01', to: undefined })
    expect(dashRangeDates('custom', { from: '2026-12-20', to: '2026-12-01' }, today)).toEqual({ from: '2026-12-01', to: '2026-12-20' })
  })
})

describe('buildFigures', () => {
  const totals = { units: 4, material_cost: 42_800, extra_cost: 6_000, total_cost: 48_800, sales_value: 61_000, units_out: 1 }

  it('works out cost per unit, expected profit and the shares', () => {
    expect(buildFigures(totals)).toEqual({
      unitCost: 12_200,
      expectedProfit: 12_200,
      profitPct: 25,
      soldPct: 25,
      extraPct: 12,
    })
  })

  it('shows nothing rather than zero when nothing was made', () => {
    const figures = buildFigures({ units: 0, material_cost: 0, extra_cost: 0, total_cost: 0, sales_value: 0, units_out: 0 })
    expect(figures.unitCost).toBeNull()
    expect(figures.profitPct).toBeNull()
    expect(figures.soldPct).toBeNull()
    expect(figures.extraPct).toBeNull()
    expect(figures.expectedProfit).toBe(0)
  })

  it('shows a loss when the prices set are below cost', () => {
    const figures = buildFigures({ ...totals, sales_value: 40_000 })
    expect(figures.expectedProfit).toBe(-8_800)
    expect(figures.profitPct).toBe(-18)
  })

  it('never says more than all of it sold', () => {
    expect(buildFigures({ ...totals, units_out: 9 }).soldPct).toBe(100)
  })
})
