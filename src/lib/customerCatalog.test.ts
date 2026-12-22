import { describe, expect, it } from 'vitest'
import { catalogCategories, filterCatalog, type CatalogItem } from './customerCatalog'

const item = (id: string, name: string, category: string, price: number, inStock: boolean, created: string, extra: Partial<CatalogItem> = {}): CatalogItem => ({
  id, name, category, price, in_stock: inStock, created_at: created, product_code: id.toUpperCase(), size: '', image_url: '', ...extra,
})

const catalog: CatalogItem[] = [
  item('khat-001', 'Segun Khat', 'Bed', 15250, true, '2026-12-20T10:00:00Z', { size: '6x7 ft' }),
  item('ch-01', 'arm Chair', 'Chair', 4500, false, '2026-12-22T10:00:00Z'),
  item('tb-02', 'Dining Table', 'Table', 22000, true, '2026-12-01T10:00:00Z'),
  item('new-1', 'New Sofa', 'Sofa', 0, false, '2026-12-21T10:00:00Z'),
]
const all = { search: '', category: '', sort: 'newest' as const, inStockOnly: false }
const ids = (items: CatalogItem[]) => items.map(entry => entry.id)

describe('catalogCategories', () => {
  it('lists each category once, alphabetically, without blanks', () => {
    expect(catalogCategories([...catalog, item('x', 'X', '', 1, true, '')])).toEqual(['Bed', 'Chair', 'Sofa', 'Table'])
  })
})

describe('filterCatalog', () => {
  it('matches every word typed, in any order and case', () => {
    expect(ids(filterCatalog(catalog, { ...all, search: 'khat SEGUN' }))).toEqual(['khat-001'])
    expect(ids(filterCatalog(catalog, { ...all, search: 'ch-01' }))).toEqual(['ch-01'])
    expect(ids(filterCatalog(catalog, { ...all, search: '6x7' }))).toEqual(['khat-001'])
    expect(filterCatalog(catalog, { ...all, search: 'khat chair' })).toEqual([])
  })

  it('narrows by category and to what is in stock', () => {
    expect(ids(filterCatalog(catalog, { ...all, category: 'Table' }))).toEqual(['tb-02'])
    expect(ids(filterCatalog(catalog, { ...all, inStockOnly: true })).sort()).toEqual(['khat-001', 'tb-02'])
  })

  it('sorts newest first by default, and by name ignoring case', () => {
    expect(ids(filterCatalog(catalog, all))).toEqual(['ch-01', 'new-1', 'khat-001', 'tb-02'])
    expect(filterCatalog(catalog, { ...all, sort: 'name' }).map(entry => entry.name)).toEqual(['arm Chair', 'Dining Table', 'New Sofa', 'Segun Khat'])
  })

  it('puts an unpriced product last under either price sort', () => {
    expect(ids(filterCatalog(catalog, { ...all, sort: 'priceLow' }))).toEqual(['ch-01', 'khat-001', 'tb-02', 'new-1'])
    expect(ids(filterCatalog(catalog, { ...all, sort: 'priceHigh' }))).toEqual(['tb-02', 'khat-001', 'ch-01', 'new-1'])
  })

  it('does not reorder the list it was given', () => {
    const before = ids(catalog)
    filterCatalog(catalog, { ...all, sort: 'priceHigh' })
    expect(ids(catalog)).toEqual(before)
  })
})
