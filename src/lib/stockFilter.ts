// ---------------------------------------------------------------------------
// Which products the New Sale picker shows.
//
// The picker lists every active product, and a shop with two thousand of them
// spends the sale scrolling past things it cannot sell. The four choices are
// the ones somebody writing an invoice actually asks for:
//
//   available   - on the shelf now, sell it today
//   upcoming    - not here, but ordered and on its way
//   both        - anything that can be promised at all
//   out         - nothing here and nothing coming, so stop offering it
//
// "Upcoming" is read the way the Inventory page and the backend's stock list
// read it - nothing on the shelf AND something on order - rather than merely
// "something on order". One word must not answer two questions: a sofa with
// fifty in the showroom and two on a pending order is Available, and a
// salesperson asking what has not arrived yet does not want the showroom
// listed back at them. So available, upcoming and out are three separate
// groups with nothing in common, and "Available & Upcoming" is the first two
// put together - everything that can be promised at all.
//
// Kept here, not in the page, because vitest runs without a DOM in this
// project and a filter that quietly stops matching is invisible until a sale
// goes wrong.
// ---------------------------------------------------------------------------

export type StockFilter = 'all' | 'available' | 'upcoming' | 'availableUpcoming' | 'out'

/** The locale key each choice reads under, in the order the menu offers them. */
export const STOCK_FILTER_KEYS: Record<StockFilter, string> = {
  all: 'stockFilter_all',
  available: 'stockFilter_available',
  upcoming: 'stockFilter_upcoming',
  availableUpcoming: 'stockFilter_availableUpcoming',
  out: 'stockFilter_out',
}

/**
 * The menu, taken from the labels rather than listed again.
 *
 * Written out twice, a choice added later compiled, passed its tests and
 * still never appeared in the menu, because only one of the two lists had
 * grown.
 */
export const STOCK_FILTERS = Object.keys(STOCK_FILTER_KEYS) as readonly StockFilter[]

const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/**
 * Whether one product belongs in the list under this choice.
 *
 * Both quantities are read defensively: the picker reads stock out of a map
 * that has no entry for a product nobody has ever counted, and upcoming out of
 * another that only carries the products with something on order.
 */
export function matchesStockFilter(
  filter: StockFilter,
  stock: unknown,
  upcoming: unknown,
): boolean {
  const onHand = num(stock)
  const coming = num(upcoming)
  switch (filter) {
    case 'available': return onHand > 0
    case 'upcoming': return onHand <= 0 && coming > 0
    case 'availableUpcoming': return onHand > 0 || coming > 0
    case 'out': return onHand <= 0 && coming <= 0
    default: return true
  }
}

/**
 * Whether a choice needs the upcoming quantities to answer.
 *
 * Those come from a separate request that may fail (a network blip, a role
 * the endpoint refuses). An empty map then reads as "nothing is on order",
 * which turns "Out of Stock" into a list of products a delivery is already
 * bringing and "Upcoming" into nothing - so the picker must not filter on these
 * choices without the data behind them.
 */
export function needsUpcoming(filter: StockFilter): boolean {
  return filter === 'upcoming' || filter === 'availableUpcoming' || filter === 'out'
}

/**
 * The choice the picker can honestly apply: the one picked, or every product
 * while the upcoming quantities it would need could not be loaded.
 */
export function effectiveStockFilter(filter: StockFilter, upcomingLoaded: boolean): StockFilter {
  return !upcomingLoaded && needsUpcoming(filter) ? 'all' : filter
}
