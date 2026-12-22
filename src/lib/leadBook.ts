// ---------------------------------------------------------------------------
// Leads: the rules the Leads and Campaign pages work from.
//
// A lead is one VISIT; what happened to its number (offers, stopped, bought)
// is kept once per number. Status is worked out from the number and the
// shop's offer limit, exactly as the server does in
// ss-manufacture-backend/src/app/shared/leadStatus.ts - keep the two agreeing.
// ---------------------------------------------------------------------------

import { normalizeBdPhone } from './bdPhone'
import { segmentsFor } from './smsTemplates'

export const LEAD_CATEGORIES = ['bank', 'ngo', 'showroom', 'govt', 'edu', 'hospital', 'corporate', 'shop', 'other'] as const

/** What the offer limit can be set to. */
export const OFFER_LIMIT_OPTIONS = [3, 4, 5, 6, 7, 8, 9, 10]
export const OFFER_LIMIT_DEFAULT = 5

/** The usual titles; a shop may type its own. Kept in English, as the design does. */
export const DESIGNATIONS = [
  'Manager', 'Sales Executive', 'Marketing Officer', 'Field Officer',
  'Showroom Staff', 'Accountant', 'Carpenter', 'Delivery Man',
]

export type LeadVisit = {
  id: string
  date: string
  category: string
  organization: string
  designation: string
  name: string
  phone: string
  address: string
  notes: string
  employee_id: string | null
  employee_name: string
  created_by?: string | null
  created_at: string
  /** Its place among every visit to its number, from the server - field staff cannot count the visits they do not see. */
  visit_no?: number
}

export type LeadStatus = 'new' | 'offered' | 'stopped' | 'converted'

export type LeadNumber = {
  phone: string
  offer_count: number
  offers_total: number
  last_offer_at: string | null
  stopped: boolean
  converted_at: string | null
  converted_via: string
  invoice_no: string
  sale_amount: number | string
  campaign_id: string | null
  customer_id: string | null
}

export function clampOfferLimit(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return OFFER_LIMIT_DEFAULT
  return Math.min(10, Math.max(3, n))
}

/** Same rule as the server: bought beats everything, then stopped or at the limit, then offered. */
export function leadStatus(state: Partial<LeadNumber> | null | undefined, limit: number): LeadStatus {
  if (!state) return 'new'
  if (state.converted_at) return 'converted'
  const offers = Math.max(0, Number(state.offer_count || 0))
  if (state.stopped || offers >= clampOfferLimit(limit)) return 'stopped'
  return offers > 0 ? 'offered' : 'new'
}

export function isOfferable(status: LeadStatus): boolean {
  return status === 'new' || status === 'offered'
}

/** The status tabs above the lead list. '' is All, which leaves out converted leads. */
export type LeadTab = '' | 'new' | 'o1' | 'o2' | 'o3' | 'o4' | 'stopped' | 'converted'
export const LEAD_TABS: LeadTab[] = ['', 'new', 'o1', 'o2', 'o3', 'o4', 'stopped', 'converted']

export function tabOf(status: LeadStatus, offerCount: number): Exclude<LeadTab, ''> {
  if (status !== 'offered') return status
  return `o${Math.min(4, Math.max(1, offerCount))}` as Exclude<LeadTab, ''>
}

export function inTab(tab: LeadTab, status: LeadStatus, offerCount: number): boolean {
  if (!tab) return status !== 'converted'
  return tabOf(status, offerCount) === tab
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export type DateRange = 'all' | 'today' | 'yesterday' | 'last7' | 'month' | 'lastmonth' | 'year' | 'custom'
export const LIST_RANGES: DateRange[] = ['all', 'today', 'yesterday', 'month', 'lastmonth', 'year', 'custom']
export const REPORT_RANGES: DateRange[] = ['all', 'today', 'last7', 'month', 'lastmonth', 'year', 'custom']

const pad = (n: number) => String(n).padStart(2, '0')
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** A stored date as YYYY-MM-DD. The API sends a lead's date as midnight UTC. */
export function dayOf(value: string | null | undefined): string {
  return String(value || '').slice(0, 10)
}

/** Whether a YYYY-MM-DD day falls in the range, counted from `today` (YYYY-MM-DD). */
export function inDateRange(day: string, range: DateRange, today: string, from = '', to = ''): boolean {
  if (!day) return range === 'all'
  const [y, m, d] = today.split('-').map(Number)
  switch (range) {
    case 'today': return day === today
    case 'yesterday': return day === isoOf(new Date(y, m - 1, d - 1))
    case 'last7': return day >= isoOf(new Date(y, m - 1, d - 6)) && day <= today
    case 'month': return day.slice(0, 7) === today.slice(0, 7)
    case 'lastmonth': return day.slice(0, 7) === isoOf(new Date(y, m - 2, 1)).slice(0, 7)
    case 'year': return day.slice(0, 4) === today.slice(0, 4)
    case 'custom': return (!from || day >= from) && (!to || day <= to)
    default: return true
  }
}

// ---------------------------------------------------------------------------
// Visits
// ---------------------------------------------------------------------------

const byVisitOrder = (a: LeadVisit, b: LeadVisit) =>
  dayOf(a.date).localeCompare(dayOf(b.date)) || String(a.created_at).localeCompare(String(b.created_at))

/**
 * Each visit's number among the visits of its phone: 1 is the first. The
 * server's visit_no wins when it is there: field staff hold only their own
 * visits, so counting what is here would call a third visit a first.
 */
export function visitNumbers(visits: readonly LeadVisit[]): Map<string, number> {
  const byPhone = new Map<string, LeadVisit[]>()
  for (const visit of [...visits].sort(byVisitOrder)) {
    const list = byPhone.get(visit.phone)
    if (list) list.push(visit)
    else byPhone.set(visit.phone, [visit])
  }
  const out = new Map<string, number>()
  for (const list of byPhone.values()) list.forEach((visit, index) => out.set(visit.id, visit.visit_no ?? index + 1))
  return out
}

/** The visits of one number, oldest first. */
export function visitsOf(visits: readonly LeadVisit[], phone: string): LeadVisit[] {
  return visits.filter(v => v.phone === phone).sort(byVisitOrder)
}

/** Built-in categories, then the shop's own in the order first used. */
export function categoryKeys(visits: readonly LeadVisit[]): string[] {
  const builtIn = new Set<string>(LEAD_CATEGORIES)
  const custom: string[] = []
  for (const visit of [...visits].sort(byVisitOrder)) {
    const value = String(visit.category || '').trim()
    if (!value || builtIn.has(value)) continue
    if (!custom.some(c => c.toLowerCase() === value.toLowerCase())) custom.push(value)
  }
  return [...LEAD_CATEGORIES, ...custom]
}

/** The usual designations, then the shop's own. */
export function designationOptions(employees: readonly { designation?: string | null }[]): string[] {
  const out = [...DESIGNATIONS]
  for (const employee of employees) {
    const value = String(employee.designation || '').trim()
    if (value && !out.some(d => d.toLowerCase() === value.toLowerCase())) out.push(value)
  }
  return out
}

/** Whether a typed category or designation is already one of the options, whatever its case. */
export function findOption(options: readonly string[], typed: string): string | null {
  const wanted = typed.trim().toLowerCase()
  return options.find(option => option.toLowerCase() === wanted) ?? null
}

// ---------------------------------------------------------------------------
// The figures on the cards and in the report
// ---------------------------------------------------------------------------

export type LeadStats = {
  /** Visits. */
  entries: number
  /** Distinct numbers (places). */
  unique: number
  /** First visits. */
  fresh: number
  repeat: number
  /** Numbers that got at least one offer. */
  offered: number
  conv: number
  sales: number
}

export function statsOf(
  rows: readonly LeadVisit[],
  visitNo: Map<string, number>,
  numbers: Map<string, Partial<LeadNumber>>,
  limit: number,
): LeadStats {
  const phones = [...new Set(rows.map(r => r.phone))]
  const fresh = rows.filter(r => visitNo.get(r.id) === 1).length
  const converted = phones.filter(p => leadStatus(numbers.get(p), limit) === 'converted')
  return {
    entries: rows.length,
    unique: phones.length,
    fresh,
    repeat: rows.length - fresh,
    offered: phones.filter(p => Number(numbers.get(p)?.offers_total || 0) > 0).length,
    conv: converted.length,
    sales: converted.reduce((sum, p) => sum + Number(numbers.get(p)?.sale_amount || 0), 0),
  }
}

/**
 * How many places were visited once, twice, three times, four or more -
 * counting each place's visits up to the last one in these rows.
 */
export function visitFrequency(rows: readonly LeadVisit[], visitNo: Map<string, number>): [number, number, number, number] {
  const highest = new Map<string, number>()
  for (const row of rows) highest.set(row.phone, Math.max(highest.get(row.phone) ?? 0, visitNo.get(row.id) ?? 1))
  const buckets: [number, number, number, number] = [0, 0, 0, 0]
  for (const n of highest.values()) buckets[Math.min(4, Math.max(1, n)) - 1] += 1
  return buckets
}

export function statusCounts(
  rows: readonly LeadVisit[],
  numbers: Map<string, Partial<LeadNumber>>,
  limit: number,
): Record<LeadStatus, number> {
  const counts: Record<LeadStatus, number> = { new: 0, offered: 0, stopped: 0, converted: 0 }
  for (const phone of new Set(rows.map(r => r.phone))) counts[leadStatus(numbers.get(phone), limit)] += 1
  return counts
}

/**
 * The same figures split by something - category, or who collected the lead -
 * for the report's tables. Groups come back largest first.
 *
 * Visits count in their own group. A number visited under two groups - by two
 * staff, under two categories - counts once, as a place, an offer and a
 * purchase, in the group of its latest visit here, so the groups add up to the
 * report's totals instead of a sale counting for everyone who called.
 */
export function statsBy(
  rows: readonly LeadVisit[],
  keyOf: (visit: LeadVisit) => string,
  visitNo: Map<string, number>,
  numbers: Map<string, Partial<LeadNumber>>,
  limit: number,
): { key: string; stats: LeadStats }[] {
  const groups = new Map<string, LeadVisit[]>()
  for (const row of rows) {
    const key = keyOf(row)
    const list = groups.get(key)
    if (list) list.push(row)
    else groups.set(key, [row])
  }
  const latest = new Map<string, LeadVisit>()
  for (const row of [...rows].sort(byVisitOrder)) latest.set(row.phone, row)
  return [...groups.entries()]
    .map(([key, list]) => {
      const stats = statsOf(list, visitNo, numbers, limit)
      const own = statsOf(list.filter(row => keyOf(latest.get(row.phone) ?? row) === key), visitNo, numbers, limit)
      return { key, stats: { ...stats, unique: own.unique, offered: own.offered, conv: own.conv, sales: own.sales } }
    })
    .sort((a, b) => b.stats.entries - a.stats.entries || a.key.localeCompare(b.key))
}

export function percent(n: number, of: number): number {
  return of ? Math.round((n / of) * 100) : 0
}

// ---------------------------------------------------------------------------
// Campaign messages
// ---------------------------------------------------------------------------

/** Same rule as the server: {name} becomes theirs; with no name nothing hangs. */
export function personalize(template: string, name: string | null | undefined): string {
  const who = String(name ?? '').trim()
  const text = String(template ?? '').replace(/\{\s*name\s*\}/gi, who)
  if (who) return text
  return text.replace(/[ \t]+([,.!?;:])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim()
}

export type RecipientKind = 'customer' | 'supplier' | 'employee' | 'lead'

/** Whose name a merged number is greeted by, best first - the server's order. */
const NAME_ORDER: readonly RecipientKind[] = ['customer', 'lead', 'supplier', 'employee']

/**
 * One entry per number, as the server will send it; numbers that are not BD
 * mobiles are dropped. The name is the customer's, else the lead's, the
 * supplier's, the employee's.
 */
export function mergeRecipients<T extends { phone: string; name: string; kind: RecipientKind }>(list: readonly T[]) {
  const byPhone = new Map<string, { phone: string; name: string; kinds: RecipientKind[] }>()
  const nameRank = new Map<string, number>()
  for (const entry of list) {
    const phone = normalizeBdPhone(entry.phone)
    if (!phone) continue
    const name = entry.name.trim()
    const rank = name ? NAME_ORDER.indexOf(entry.kind) : NAME_ORDER.length
    const existing = byPhone.get(phone)
    if (!existing) {
      byPhone.set(phone, { phone, name, kinds: [entry.kind] })
      nameRank.set(phone, rank)
      continue
    }
    if (rank < (nameRank.get(phone) ?? NAME_ORDER.length)) {
      existing.name = name
      nameRank.set(phone, rank)
    }
    if (!existing.kinds.includes(entry.kind)) existing.kinds.push(entry.kind)
  }
  return [...byPhone.values()]
}

/** Credits a campaign will cost: each person's own text in SMS parts. */
export function campaignCredits(template: string, recipients: readonly { name: string }[]): number {
  return recipients.reduce((sum, r) => sum + segmentsFor(personalize(template, r.name)), 0)
}
