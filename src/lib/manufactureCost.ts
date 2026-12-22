import { roundTaka } from './utils'

// ---------------------------------------------------------------------------
// What a build costs, and what to sell it for.
//
// A line-for-line copy of ss-manufacture-backend/src/app/shared/manufactureCost.ts,
// with the same tests. The New Build page previews these figures; the server
// computes them again from the stock it actually draws and stores its own.
// If the two ever disagreed, the screen would promise a price that is not the
// one that lands in inventory - so change both or neither.
//
// Whole taka throughout, like everything else the app stores.
// ---------------------------------------------------------------------------

/** One raw material in a build. */
export interface MaterialCostLine {
  qty: unknown
  /** Cost of one unit. Used when totalCost is not given. */
  unitCost?: unknown
  /** What the whole line cost, when it is already known exactly (FIFO). */
  totalCost?: unknown
  category?: string | null
}

/** Labour, transport, or anything else paid to make the product. */
export interface ChargeLine {
  amount: unknown
}

export interface ManufactureTotals {
  outputQty: number
  materialCost: number
  extraCost: number
  totalCost: number
  /** totalCost / outputQty - what one finished unit cost. */
  unitCost: number
  profitPct: number
  /** unitCost plus the markup, per unit. */
  sellingPrice: number
  profitPerUnit: number
}

/** A count: whole, and never below zero. */
export const wholeQty = (value: unknown): number => {
  const numeric = Math.trunc(Number(value) || 0)
  return numeric > 0 ? numeric : 0
}

/** A percentage to two decimals; anything unreadable is 0. */
export const cleanPct = (value: unknown): number => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 0
  return Math.round(numeric * 100) / 100 || 0
}

/** What one raw-material line costs. */
export const materialLineCost = (line: MaterialCostLine): number => {
  if (line.totalCost !== undefined && line.totalCost !== null && line.totalCost !== '') {
    return roundTaka(Number(line.totalCost))
  }
  return roundTaka(wholeQty(line.qty) * roundTaka(Number(line.unitCost)))
}

/**
 * The selling price for a unit cost and a markup. Multiplies by (100 + pct)
 * and divides once, so 12,200 at 25% is exactly 15,250.
 */
export const priceFromProfitPct = (unitCost: unknown, profitPct: unknown): number =>
  roundTaka((roundTaka(Number(unitCost)) * (100 + cleanPct(profitPct))) / 100)

/** The markup a typed selling price works out to, to two decimals. */
export const profitPctFromPrice = (unitCost: unknown, price: unknown): number => {
  const cost = roundTaka(Number(unitCost))
  if (cost <= 0) return 0
  return cleanPct(((roundTaka(Number(price)) - cost) / cost) * 100)
}

/** Everything a build's summary shows. */
export const manufactureTotals = (input: {
  materials: MaterialCostLine[]
  charges?: ChargeLine[]
  outputQty: unknown
  profitPct: unknown
}): ManufactureTotals => {
  const outputQty = wholeQty(input.outputQty)
  const materialCost = input.materials.reduce((sum, line) => sum + materialLineCost(line), 0)
  const extraCost = (input.charges ?? []).reduce((sum, charge) => sum + Math.max(0, roundTaka(Number(charge.amount))), 0)
  const totalCost = materialCost + extraCost
  const unitCost = outputQty > 0 ? roundTaka(totalCost / outputQty) : 0
  const profitPct = cleanPct(input.profitPct)
  const sellingPrice = outputQty > 0 ? priceFromProfitPct(unitCost, profitPct) : 0

  return {
    outputQty,
    materialCost,
    extraCost,
    totalCost,
    unitCost,
    profitPct,
    sellingPrice,
    profitPerUnit: sellingPrice - unitCost,
  }
}

export interface CategorySubtotal {
  /** As typed on the material; '' when it has none. */
  category: string
  lines: number
  total: number
}

/** Material cost per category, in the order each category first appears. */
export const categorySubtotals = (materials: MaterialCostLine[]): CategorySubtotal[] => {
  const order: string[] = []
  const byCategory = new Map<string, CategorySubtotal>()
  for (const line of materials) {
    const category = (line.category ?? '').trim()
    let entry = byCategory.get(category.toLowerCase())
    if (!entry) {
      entry = { category, lines: 0, total: 0 }
      byCategory.set(category.toLowerCase(), entry)
      order.push(category.toLowerCase())
    }
    entry.lines += 1
    entry.total += materialLineCost(line)
  }
  return order.map(key => byCategory.get(key) as CategorySubtotal)
}

/** The units a raw material can be counted in. Whole numbers only, so pick a small enough one. */
export const MATERIAL_UNITS = ['pcs', 'kg', 'gram', 'cft', 'sqft', 'ft', 'inch', 'meter', 'liter', 'ml', 'set', 'box', 'roll', 'sheet'] as const
