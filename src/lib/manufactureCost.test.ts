import { describe, expect, it } from 'vitest'
import {
  categorySubtotals,
  manufactureTotals,
  materialLineCost,
  priceFromProfitPct,
  profitPctFromPrice,
  wholeQty,
} from './manufactureCost'

// The same cases as ss-manufacture-backend/src/app/shared/manufactureCost.test.ts. The
// screen previews these figures and the server stores them; they must agree.

const khat = {
  materials: [
    { qty: 20, unitCost: 1_000, category: 'Wood' },
    { qty: 200, unitCost: 2, category: 'Hardware' },
    { qty: 2, unitCost: 500, category: 'Polish' },
  ],
  charges: [{ amount: 3_000 }],
  outputQty: 2,
  profitPct: 25,
}

describe('manufactureTotals', () => {
  it('prices two khats from wood, nails, polish and labour', () => {
    expect(manufactureTotals(khat)).toEqual({
      outputQty: 2,
      materialCost: 21_400,
      extraCost: 3_000,
      totalCost: 24_400,
      unitCost: 12_200,
      profitPct: 25,
      sellingPrice: 15_250,
      profitPerUnit: 3_050,
    })
  })

  it('works with no extra charges', () => {
    const totals = manufactureTotals({ ...khat, charges: undefined })
    expect(totals.extraCost).toBe(0)
    expect(totals.totalCost).toBe(21_400)
    expect(totals.unitCost).toBe(10_700)
  })

  it('prices nothing when no units are being made', () => {
    const totals = manufactureTotals({ ...khat, outputQty: 0 })
    expect(totals.totalCost).toBe(24_400)
    expect(totals.unitCost).toBe(0)
    expect(totals.sellingPrice).toBe(0)
  })

  it('rounds the unit cost to the whole taka', () => {
    const totals = manufactureTotals({ materials: [{ qty: 1, unitCost: 1_000 }], outputQty: 3, profitPct: 0 })
    expect(totals.unitCost).toBe(333)
    expect(totals.sellingPrice).toBe(333)
  })

  it("prefers a line's known total over qty x unit cost", () => {
    const totals = manufactureTotals({ materials: [{ qty: 3, unitCost: 100, totalCost: 301 }], outputQty: 1, profitPct: 0 })
    expect(totals.materialCost).toBe(301)
  })

  it('ignores a negative charge rather than lowering the cost', () => {
    const totals = manufactureTotals({ ...khat, charges: [{ amount: -500 }, { amount: 3_000 }] })
    expect(totals.extraCost).toBe(3_000)
  })

  it('treats a fractional or junk quantity as a whole count', () => {
    expect(wholeQty(2.9)).toBe(2)
    expect(wholeQty('abc')).toBe(0)
    expect(wholeQty(-4)).toBe(0)
    expect(materialLineCost({ qty: '2.5', unitCost: 100 })).toBe(200)
  })
})

describe('profit % and selling price', () => {
  it('adds the markup to the cost', () => {
    expect(priceFromProfitPct(12_200, 25)).toBe(15_250)
    expect(priceFromProfitPct(1_000, 0)).toBe(1_000)
    expect(priceFromProfitPct(999, 12.5)).toBe(1_124)
  })

  it('works the markup back out of a typed price', () => {
    expect(profitPctFromPrice(12_200, 15_250)).toBe(25)
    expect(profitPctFromPrice(1_000, 1_333)).toBe(33.3)
    expect(profitPctFromPrice(0, 500)).toBe(0)
  })

  it('round-trips: the % from a price gives the price back', () => {
    for (const [cost, price] of [[12_200, 15_250], [999, 1_250], [3_333, 4_000]]) {
      expect(priceFromProfitPct(cost, profitPctFromPrice(cost, price))).toBe(price)
    }
  })
})

describe('categorySubtotals', () => {
  it('adds up each category in the order it first appears', () => {
    const lines = [
      { qty: 20, unitCost: 1_000, category: 'Wood' },
      { qty: 200, unitCost: 2, category: 'Hardware' },
      { qty: 5, unitCost: 300, category: 'wood ' },
      { qty: 1, unitCost: 50, category: null },
    ]
    expect(categorySubtotals(lines)).toEqual([
      { category: 'Wood', lines: 2, total: 21_500 },
      { category: 'Hardware', lines: 1, total: 400 },
      { category: '', lines: 1, total: 50 },
    ])
  })
})
