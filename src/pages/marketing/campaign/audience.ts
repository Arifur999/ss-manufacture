import { normalizeBdPhone } from '../../../lib/bdPhone'
import { leadStatus, dayOf, type LeadStatus, type RecipientKind } from '../../../lib/leadBook'
import { supabase } from '../../../lib/supabase'
import { supplierRows } from '../../../lib/supplierBook'
import { getLeadBook } from '../../../services/lead.services'
import { loadCustomerDashboardDataset } from '../../customers/customerDashboardData'

export const RECIPIENT_KINDS: RecipientKind[] = ['customer', 'supplier', 'employee', 'lead']

/** One person the Campaign page can send to. */
export type AudienceRow = {
  key: string
  kind: RecipientKind
  name: string
  /** What {name} becomes in the SMS when that differs from the list's label. */
  smsName?: string
  phone: string
  sub: string
  /** Customers and suppliers: what is owed, 0 for none, null when it could not be worked out. */
  due: number | null
  /** Employees. */
  designation: string
  /** Leads. */
  lead?: {
    status: LeadStatus
    offerCount: number
    /** The latest visit's category, shown beside the row. */
    category: string
    categories: string[]
    employeeIds: string[]
    days: string[]
  }
}

export type Audience = {
  rows: AudienceRow[]
  offerLimit: number
  /** Who collected the leads, for the Reference filter. */
  references: { id: string; name: string }[]
  /** Whether the due filter can be offered: the figures behind it loaded. */
  customerDueKnown: boolean
  supplierDueKnown: boolean
}

async function customers(withDue: boolean): Promise<{ rows: AudienceRow[]; dueKnown: boolean }> {
  const [list, dataset] = await Promise.all([
    supabase.from('customers').select('id, name, phone, address').eq('is_active', true).order('name'),
    // Due needs every sale and payment; if that is refused the list still sends.
    withDue ? loadCustomerDashboardDataset().catch(() => null) : Promise.resolve(null),
  ])
  const dueById = new Map((dataset?.customerList ?? []).map(row => [String(row.id), row.currentDue]))
  const rows = ((list.data || []) as any[]).map((item): AudienceRow => ({
    key: `customer:${item.id}`,
    kind: 'customer',
    name: item.name || '',
    phone: item.phone || '',
    sub: item.address || '',
    due: dataset ? Math.max(0, Math.round(dueById.get(String(item.id)) ?? 0)) : null,
    designation: '',
  }))
  return { rows, dueKnown: Boolean(dataset) }
}

async function suppliers(withDue: boolean): Promise<{ rows: AudienceRow[]; dueKnown: boolean }> {
  const none = Promise.resolve({ data: [] as any[], error: { message: 'skipped' } })
  const [list, purchases, payments, incomes] = await Promise.all([
    supabase.from('suppliers').select('*').eq('is_active', true),
    withDue ? supabase.from('purchases').select('id, si_no, date, supplier_id, paid_amount, purchase_items(*)') : none,
    withDue ? supabase.from('supplier_payments').select('id, supplier_id, amount, date, account_name, notes') : none,
    withDue ? supabase.from('other_incomes').select('id, supplier_id, income_type, amount, date, account_id, account_name, notes, damage_entry_id') : none,
  ])
  const supplierList = (list.data || []) as any[]
  // Any one of the three refused and the balance would be wrong, not just incomplete.
  const dueKnown = !purchases.error && !payments.error && !incomes.error
  // Negative balance: the shop owes the supplier. That is the supplier's due.
  const balanceById = new Map(
    dueKnown
      ? supplierRows({ suppliers: supplierList, purchases: purchases.data || [], payments: payments.data || [], incomes: incomes.data || [] })
        .map(row => [row.id, row.balance])
      : [],
  )
  const rows = supplierList.map((item): AudienceRow => ({
    key: `supplier:${item.id}`,
    kind: 'supplier',
    name: item.company_name || item.name || '',
    phone: item.phone || '',
    sub: item.company_name && item.name ? item.name : '',
    due: dueKnown ? Math.max(0, Math.round(-(balanceById.get(String(item.id)) ?? 0))) : null,
    designation: '',
  }))
  return { rows, dueKnown }
}

async function employees(): Promise<AudienceRow[]> {
  const { data } = await supabase.from('employees').select('*').order('name')
  return ((data || []) as any[])
    .filter(item => item.is_active !== false && !item.resign_date)
    .map((item): AudienceRow => ({
      key: `employee:${item.id}`,
      kind: 'employee',
      name: item.name || '',
      phone: item.phone || '',
      sub: item.designation || '',
      due: null,
      designation: item.designation || '',
    }))
}

/**
 * One row per lead NUMBER, named after its latest visit. A number that is
 * already a customer's is left to the customer list - unless it became one
 * through a lead, in which case it stays here as Converted.
 */
async function leads(customerPhones: Set<string>): Promise<{ rows: AudienceRow[]; offerLimit: number; references: { id: string; name: string }[] }> {
  const book = await getLeadBook()
  const references = new Map<string, string>()
  for (const visit of book.visits) if (visit.employee_id) references.set(visit.employee_id, visit.employee_name || '-')
  const numbers = new Map(book.numbers.map(n => [n.phone, n]))
  const byPhone = new Map<string, typeof book.visits>()
  for (const visit of book.visits) {
    const list = byPhone.get(visit.phone)
    if (list) list.push(visit)
    else byPhone.set(visit.phone, [visit])
  }
  const rows: AudienceRow[] = []
  for (const [phone, visits] of byPhone) {
    const number = numbers.get(phone)
    const status = leadStatus(number, book.offer_limit)
    if (status !== 'converted' && customerPhones.has(phone)) continue
    const latest = [...visits].sort((a, b) => dayOf(b.date).localeCompare(dayOf(a.date)) || String(b.created_at).localeCompare(String(a.created_at)))[0]
    rows.push({
      key: `lead:${phone}`,
      kind: 'lead',
      name: latest.name && latest.organization ? `${latest.name} (${latest.organization})` : latest.name || latest.organization || '',
      smsName: latest.name || latest.organization || '',
      phone,
      sub: latest.address || '',
      due: null,
      designation: '',
      lead: {
        status,
        offerCount: Number(number?.offer_count || 0),
        category: latest.category || '',
        categories: [...new Set(visits.map(v => v.category).filter(Boolean))],
        employeeIds: [...new Set(visits.map(v => v.employee_id || '').filter(Boolean))],
        days: visits.map(v => dayOf(v.date)),
      },
    })
  }
  return {
    rows,
    offerLimit: book.offer_limit,
    references: [...references].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/**
 * Everyone the Campaign page can reach. Each source stands alone: one that
 * fails (a permission the user lacks, a slow table) empties only its own tick.
 *
 * Dues are read only for someone who may see them (customerDue: the Customer
 * Dashboard, supplierDue: the Supplier Dashboard); for anyone else the due
 * filter is not offered, rather than asking for tables the server will refuse.
 */
export async function loadAudience(may: { customerDue: boolean; supplierDue: boolean }): Promise<Audience> {
  const [customerPart, supplierPart, employeeRows] = await Promise.all([
    customers(may.customerDue).catch(() => ({ rows: [] as AudienceRow[], dueKnown: false })),
    suppliers(may.supplierDue).catch(() => ({ rows: [] as AudienceRow[], dueKnown: false })),
    employees().catch(() => [] as AudienceRow[]),
  ])
  const customerPhones = new Set(customerPart.rows.map(row => normalizeBdPhone(row.phone)).filter(Boolean))
  const leadPart = await leads(customerPhones).catch(() => ({ rows: [] as AudienceRow[], offerLimit: 5, references: [] }))
  return {
    rows: [...customerPart.rows, ...supplierPart.rows, ...employeeRows, ...leadPart.rows],
    offerLimit: leadPart.offerLimit,
    references: leadPart.references,
    customerDueKnown: customerPart.dueKnown,
    supplierDueKnown: supplierPart.dueKnown,
  }
}
