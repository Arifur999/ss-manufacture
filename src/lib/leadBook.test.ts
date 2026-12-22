import { describe, expect, it } from 'vitest'
import {
  campaignCredits,
  categoryKeys,
  designationOptions,
  inDateRange,
  inTab,
  leadStatus,
  mergeRecipients,
  personalize,
  statsBy,
  statsOf,
  statusCounts,
  tabOf,
  visitFrequency,
  visitNumbers,
  type LeadNumber,
  type LeadVisit,
} from './leadBook'

const visit = (id: string, phone: string, date: string, extra: Partial<LeadVisit> = {}): LeadVisit => ({
  id, phone, date: `${date}T00:00:00.000Z`, category: 'bank', organization: '', designation: '', name: '',
  address: '', notes: '', employee_id: 'e1', employee_name: 'Jahid', created_at: `${date}T10:00:00.000Z`, ...extra,
})

describe('leadStatus (same rule as the server)', () => {
  it('goes new, offered, stopped at the limit', () => {
    expect(leadStatus(undefined, 5)).toBe('new')
    expect(leadStatus({ offer_count: 2 }, 5)).toBe('offered')
    expect(leadStatus({ offer_count: 5 }, 5)).toBe('stopped')
    expect(leadStatus({ offer_count: 0, stopped: true }, 5)).toBe('stopped')
    expect(leadStatus({ offer_count: 9, converted_at: '2026-12-01' }, 5)).toBe('converted')
  })
})

describe('tabs', () => {
  it('puts an offered lead under its offer count, four and over together', () => {
    expect(tabOf('offered', 1)).toBe('o1')
    expect(tabOf('offered', 4)).toBe('o4')
    expect(tabOf('offered', 7)).toBe('o4')
    expect(tabOf('stopped', 5)).toBe('stopped')
  })

  it('leaves converted leads out of All', () => {
    expect(inTab('', 'converted', 0)).toBe(false)
    expect(inTab('', 'stopped', 5)).toBe(true)
    expect(inTab('converted', 'converted', 0)).toBe(true)
  })
})

describe('inDateRange', () => {
  const today = '2026-12-15'
  it('reads today, yesterday and the last 7 days', () => {
    expect(inDateRange('2026-12-15', 'today', today)).toBe(true)
    expect(inDateRange('2026-12-14', 'yesterday', today)).toBe(true)
    expect(inDateRange('2026-12-09', 'last7', today)).toBe(true)
    expect(inDateRange('2026-12-08', 'last7', today)).toBe(false)
  })

  it('reads last month across a year end', () => {
    expect(inDateRange('2025-12-31', 'lastmonth', '2026-01-10')).toBe(true)
    expect(inDateRange('2026-11-30', 'lastmonth', today)).toBe(true)
    expect(inDateRange('2026-12-01', 'lastmonth', today)).toBe(false)
  })

  it('takes an open-ended custom range', () => {
    expect(inDateRange('2026-12-01', 'custom', today, '2026-11-01', '')).toBe(true)
    expect(inDateRange('2026-10-31', 'custom', today, '2026-11-01', '')).toBe(false)
  })
})

describe('visits', () => {
  const visits = [
    visit('c', '01711111111', '2026-12-10'),
    visit('a', '01711111111', '2026-11-01'),
    visit('b', '01822222222', '2026-11-05'),
    visit('d', '01711111111', '2026-12-12'),
  ]

  it('numbers each visit of a phone from its first', () => {
    const no = visitNumbers(visits)
    expect([no.get('a'), no.get('c'), no.get('d'), no.get('b')]).toEqual([1, 2, 3, 1])
  })

  it("takes the server's number for a visit whose earlier visits are someone else's", () => {
    const mine = [visit('x', '01711111111', '2026-12-12', { visit_no: 3 })]
    expect(visitNumbers(mine).get('x')).toBe(3)
  })

  it('counts places by how often they were visited', () => {
    const no = visitNumbers(visits)
    expect(visitFrequency(visits, no)).toEqual([1, 0, 1, 0])
    // Only the first two visits of the first place in these rows: it counts as visited twice.
    expect(visitFrequency([visits[1], visits[0]], no)).toEqual([0, 1, 0, 0])
  })

  it('adds up visits, places, first and repeat visits, offers and sales', () => {
    const no = visitNumbers(visits)
    const numbers = new Map<string, Partial<LeadNumber>>([
      ['01711111111', { offers_total: 3, offer_count: 3, converted_at: '2026-12-13', sale_amount: '45000' }],
      ['01822222222', { offers_total: 0, offer_count: 0 }],
    ])
    expect(statsOf(visits, no, numbers, 5)).toEqual({ entries: 4, unique: 2, fresh: 2, repeat: 2, offered: 1, conv: 1, sales: 45000 })
    expect(statusCounts(visits, numbers, 5)).toEqual({ new: 1, offered: 0, stopped: 0, converted: 1 })
  })

  it('splits the figures by category, largest group first', () => {
    const mixed = [...visits, visit('e', '01933333333', '2026-12-01', { category: 'ngo' })]
    const numbers = new Map<string, Partial<LeadNumber>>([['01711111111', { offers_total: 1, offer_count: 1 }]])
    const groups = statsBy(mixed, v => v.category, visitNumbers(mixed), numbers, 5)
    expect(groups.map(g => [g.key, g.stats.entries, g.stats.unique, g.stats.offered])).toEqual([
      ['bank', 4, 2, 1],
      ['ngo', 1, 1, 0],
    ])
  })

  it('credits a number two staff visited once, to whoever visited last', () => {
    const shared = [
      visit('p', '01711111111', '2026-12-01', { employee_id: 'rakib' }),
      visit('q', '01711111111', '2026-12-05', { employee_id: 'jahid' }),
    ]
    const numbers = new Map<string, Partial<LeadNumber>>([['01711111111', { offers_total: 2, offer_count: 2, converted_at: '2026-12-06', sale_amount: '5000' }]])
    const groups = statsBy(shared, v => v.employee_id || '', visitNumbers(shared), numbers, 5)
    const byKey = Object.fromEntries(groups.map(g => [g.key, g.stats]))
    expect([byKey.rakib.entries, byKey.rakib.conv, byKey.rakib.sales]).toEqual([1, 0, 0])
    expect([byKey.jahid.entries, byKey.jahid.conv, byKey.jahid.sales]).toEqual([1, 1, 5000])
    expect(groups.reduce((sum, g) => sum + g.stats.conv, 0)).toBe(1)
  })
})

describe('options', () => {
  it('keeps the shop\'s own categories after the built-in ones, once each', () => {
    const keys = categoryKeys([
      visit('1', '01711111111', '2026-12-01', { category: 'Insurance office' }),
      visit('2', '01711111112', '2026-12-02', { category: 'insurance office' }),
      visit('3', '01711111113', '2026-12-03', { category: 'ngo' }),
    ])
    expect(keys.slice(-1)).toEqual(['Insurance office'])
    expect(keys.filter(k => k === 'ngo')).toHaveLength(1)
  })

  it('adds typed designations to the usual ones', () => {
    const options = designationOptions([{ designation: 'Showroom Manager' }, { designation: 'manager' }, { designation: '' }])
    expect(options).toContain('Showroom Manager')
    expect(options.filter(o => o.toLowerCase() === 'manager')).toHaveLength(1)
  })
})

describe('campaign messages', () => {
  it('personalizes like the server', () => {
    expect(personalize('Dear {name}, 15% off', 'Rahim')).toBe('Dear Rahim, 15% off')
    expect(personalize('Dear {name}, 15% off', '')).toBe('Dear, 15% off')
  })

  it('sends a number once however many lists it came from', () => {
    const merged = mergeRecipients([
      { phone: '01712345678', name: 'Rahim', kind: 'customer' as const },
      { phone: '+8801712-345678', name: 'Rahim Traders', kind: 'lead' as const },
      { phone: '123', name: 'Bad', kind: 'supplier' as const },
    ])
    expect(merged).toEqual([{ phone: '01712345678', name: 'Rahim', kinds: ['customer', 'lead'] }])
  })

  it('greets a lead on the staff list by the lead name, as the server does', () => {
    const merged = mergeRecipients([
      { phone: '01712345678', name: 'Nasir Driver', kind: 'employee' as const },
      { phone: '01712345678', name: 'Nasir', kind: 'lead' as const },
    ])
    expect(merged[0].name).toBe('Nasir')
  })

  it('costs each person their own text', () => {
    const long = 'x'.repeat(150) + ' {name}'
    expect(campaignCredits(long, [{ name: 'Al' }, { name: 'Muhammad Abdur Rahman' }])).toBe(3)
  })
})
