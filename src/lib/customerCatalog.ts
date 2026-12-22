/**
 * The shop's public product page (/shop/<token>): how a customer searches,
 * narrows and sorts it. What a customer may see at all is decided on the
 * server (shared/publicCatalog.ts in the backend); these rows are already only
 * that - name, code, category, size, picture, selling price, in stock.
 */

export type CatalogSort = 'newest' | 'name' | 'priceLow' | 'priceHigh'

export const CATALOG_SORTS: { value: CatalogSort; key: string; label: string }[] = [
  { value: 'newest', key: 'cat_sortNewest', label: 'Newest first' },
  { value: 'name', key: 'cat_sortName', label: 'Name (A-Z)' },
  { value: 'priceLow', key: 'cat_sortPriceLow', label: 'Price: low to high' },
  { value: 'priceHigh', key: 'cat_sortPriceHigh', label: 'Price: high to low' },
]

export type CatalogItem = {
  id: string
  product_code: string
  name: string
  category: string
  size: string
  image_url: string
  /** The selling price (MRP) - the price on the printed tag and the one a sale starts from. */
  price: number
  in_stock: boolean
  created_at: string
}

/** Every category in use, once, in alphabetical order. */
export function catalogCategories(items: CatalogItem[]): string[] {
  return [...new Set(items.map(item => item.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

const byName = (a: CatalogItem, b: CatalogItem) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })

/**
 * Narrow and sort the catalog.
 *
 * Search matches every word typed, each anywhere in the name, code, category
 * or size, so "khat segun" finds "Segun Khat". A product with no price yet
 * goes last under either price sort - it is not the cheapest thing in the shop.
 */
export function filterCatalog(
  items: CatalogItem[],
  options: { search: string; category: string; sort: CatalogSort; inStockOnly: boolean },
): CatalogItem[] {
  const terms = options.search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = items.filter(item => {
    if (options.category && item.category !== options.category) return false
    if (options.inStockOnly && !item.in_stock) return false
    if (terms.length === 0) return true
    const haystack = `${item.name} ${item.product_code} ${item.category} ${item.size}`.toLowerCase()
    return terms.every(term => haystack.includes(term))
  })

  const priced = (direction: 1 | -1) => (a: CatalogItem, b: CatalogItem) => {
    if ((a.price > 0) !== (b.price > 0)) return a.price > 0 ? -1 : 1
    return (a.price - b.price) * direction || byName(a, b)
  }

  switch (options.sort) {
    case 'name':
      return shown.sort(byName)
    case 'priceLow':
      return shown.sort(priced(1))
    case 'priceHigh':
      return shown.sort(priced(-1))
    case 'newest':
    default:
      return shown.sort((a, b) => b.created_at.localeCompare(a.created_at) || byName(a, b))
  }
}
