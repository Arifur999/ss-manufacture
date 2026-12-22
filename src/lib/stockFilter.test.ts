import { describe, expect, it } from 'vitest'
import EN from '../locales/en.json'
import BN from '../locales/bn.json'
import { STOCK_FILTERS, STOCK_FILTER_KEYS, effectiveStockFilter, matchesStockFilter, needsUpcoming } from './stockFilter'

describe('matchesStockFilter', () => {
  it('shows everything until a choice is made', () => {
    expect(matchesStockFilter('all', 0, 0)).toBe(true)
    expect(matchesStockFilter('all', 5, 2)).toBe(true)
  })

  it('"available" is what is on the shelf now, however much is coming', () => {
    expect(matchesStockFilter('available', 3, 0)).toBe(true)
    expect(matchesStockFilter('available', 3, 9)).toBe(true)
    expect(matchesStockFilter('available', 0, 9)).toBe(false)
  })

  it('"upcoming" is what has not arrived, the way Inventory reads the word', () => {
    expect(matchesStockFilter('upcoming', 0, 4)).toBe(true)
    // Fifty in the showroom and two on order is Available, not Upcoming:
    // somebody asking what has not arrived does not want the showroom back.
    expect(matchesStockFilter('upcoming', 7, 4)).toBe(false)
    expect(matchesStockFilter('upcoming', 7, 0)).toBe(false)
  })

  it('leaves no product in two groups at once', () => {
    // available, upcoming and out are three separate shelves, so a product
    // can never be listed under two of them or under none.
    for (const stock of [-2, 0, 3]) {
      for (const coming of [0, 5]) {
        const groups = (['available', 'upcoming', 'out'] as const)
          .filter(filter => matchesStockFilter(filter, stock, coming))
        expect(groups.length, `stock ${stock}, coming ${coming} landed in ${groups.join(' + ') || 'nothing'}`).toBe(1)
      }
    }
  })

  it('"available & upcoming" is the two groups together', () => {
    expect(matchesStockFilter('availableUpcoming', 2, 0)).toBe(true)
    expect(matchesStockFilter('availableUpcoming', 0, 2)).toBe(true)
    expect(matchesStockFilter('availableUpcoming', 2, 2)).toBe(true)
    expect(matchesStockFilter('availableUpcoming', 0, 0)).toBe(false)
  })

  it('"out of stock" means nothing here and nothing coming', () => {
    expect(matchesStockFilter('out', 0, 0)).toBe(true)
    expect(matchesStockFilter('out', 0, 1)).toBe(false)
    expect(matchesStockFilter('out', 1, 0)).toBe(false)
  })

  it('treats a missing or unreadable quantity as none', () => {
    // The picker's stock map has no entry for a product nobody has counted,
    // and its upcoming map only carries what is on order.
    expect(matchesStockFilter('out', undefined, undefined)).toBe(true)
    expect(matchesStockFilter('available', null, null)).toBe(false)
    expect(matchesStockFilter('available', '4', 0)).toBe(true)
    expect(matchesStockFilter('available', 'four', 0)).toBe(false)
  })

  it('counts a negative stock as nothing to sell, not as stock', () => {
    // Advance sales can take a line below zero.
    expect(matchesStockFilter('available', -3, 0)).toBe(false)
    expect(matchesStockFilter('out', -3, 0)).toBe(true)
  })
})

describe('the menu can be labelled', () => {
  it('has a name for every choice in both languages', () => {
    for (const filter of STOCK_FILTERS) {
      const key = STOCK_FILTER_KEYS[filter]
      expect(typeof (EN as Record<string, string>)[key], `${key} missing from en.json`).toBe('string')
      expect(typeof (BN as Record<string, string>)[key], `${key} missing from bn.json`).toBe('string')
    }
  })
})

describe('when the upcoming quantities could not be loaded', () => {
  it('knows which choices depend on them', () => {
    expect(needsUpcoming('all')).toBe(false)
    expect(needsUpcoming('available')).toBe(false)
    expect(needsUpcoming('upcoming')).toBe(true)
    expect(needsUpcoming('availableUpcoming')).toBe(true)
    expect(needsUpcoming('out')).toBe(true)
  })

  it('shows every product rather than filter on an empty map', () => {
    // An empty map reads as "nothing on order": Out of Stock would list
    // products already on their way, and Upcoming would list nothing.
    expect(effectiveStockFilter('out', false)).toBe('all')
    expect(effectiveStockFilter('upcoming', false)).toBe('all')
    expect(effectiveStockFilter('availableUpcoming', false)).toBe('all')
    expect(effectiveStockFilter('available', false)).toBe('available')
  })

  it('applies the choice as picked once they are loaded', () => {
    for (const filter of STOCK_FILTERS) expect(effectiveStockFilter(filter, true)).toBe(filter)
  })
})
