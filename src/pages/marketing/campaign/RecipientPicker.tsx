import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { MagnifyingGlassIcon as Search } from '@phosphor-icons/react'
import { useLang } from '../../../context/LanguageContext'
import { LEAD_CATEGORIES, REPORT_RANGES, inDateRange, type DateRange, type LeadStatus, type RecipientKind } from '../../../lib/leadBook'
import { fill, formatPhone, useLeadWords } from '../leads/leadWords'
import { RECIPIENT_KINDS, type AudienceRow } from './audience'

type DueFilter = 'all' | 'due' | 'nodue'
type LeadStatusFilter = 'active' | 'all' | 'new' | 'offered' | 'stopped' | 'converted'
const LEAD_STATUS_FILTERS: LeadStatusFilter[] = ['active', 'all', 'new', 'offered', 'stopped', 'converted']

function leadStatusMatches(filter: LeadStatusFilter, status: LeadStatus) {
  if (filter === 'all') return true
  if (filter === 'active') return status === 'new' || status === 'offered'
  return filter === status
}

function dueMatches(filter: DueFilter, due: number | null) {
  return filter === 'all' || due === null || (filter === 'due' ? due > 0 : due <= 0)
}

/**
 * Step 1 of a campaign: tick who it goes to.
 *
 * Each kind brings its own filter - dues for customers and suppliers,
 * designation for staff, and for leads who collected them, what kind of
 * place, their offer status and when. Leads that bought or ran out of offers
 * stay out unless asked for, and the panel says how many that is.
 */
export default function RecipientPicker({ rows, loading, kinds, onKinds, selected, onSelected, references, offerLimit, customerDueKnown, supplierDueKnown, today }: {
  rows: readonly AudienceRow[]
  loading: boolean
  kinds: Record<RecipientKind, boolean>
  onKinds: (next: Record<RecipientKind, boolean>) => void
  selected: ReadonlySet<string>
  onSelected: (next: Set<string>) => void
  references: readonly { id: string; name: string }[]
  offerLimit: number
  customerDueKnown: boolean
  supplierDueKnown: boolean
  today: string
}) {
  const { formatCurr } = useLang()
  const { t, formatNum, categoryLabel } = useLeadWords()
  const [customerDue, setCustomerDue] = useState<DueFilter>('all')
  const [supplierDue, setSupplierDue] = useState<DueFilter>('all')
  const [designation, setDesignation] = useState('')
  const [reference, setReference] = useState('')
  const [category, setCategory] = useState('')
  const [leadState, setLeadState] = useState<LeadStatusFilter>('active')
  const [range, setRange] = useState<DateRange>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState('')
  const [phoneOnly, setPhoneOnly] = useState(false)

  const lim = formatNum(offerLimit)

  const designations = useMemo(
    () => [...new Set(rows.filter(r => r.kind === 'employee' && r.designation).map(r => r.designation))].sort(),
    [rows],
  )
  const leadCategories = useMemo(() => {
    const custom = new Set<string>()
    for (const row of rows) for (const c of row.lead?.categories ?? []) if (!(LEAD_CATEGORIES as readonly string[]).includes(c)) custom.add(c)
    return [...LEAD_CATEGORIES, ...custom]
  }, [rows])

  // Every filter except the lead status one: the hidden-lead notice counts against this.
  const inKinds = useMemo(() => rows.filter(row => {
    if (!kinds[row.kind]) return false
    switch (row.kind) {
      case 'customer': return dueMatches(customerDue, row.due)
      case 'supplier': return dueMatches(supplierDue, row.due)
      case 'employee': return !designation || row.designation === designation
      case 'lead': {
        const lead = row.lead
        if (!lead) return false
        if (reference && !lead.employeeIds.includes(reference)) return false
        if (category && !lead.categories.includes(category)) return false
        return range === 'all' || lead.days.some(day => inDateRange(day, range, today, from, to))
      }
    }
  }), [rows, kinds, customerDue, supplierDue, designation, reference, category, range, from, to, today])

  const hiddenLeads = leadState === 'active'
    ? inKinds.filter(row => row.kind === 'lead' && row.lead && !leadStatusMatches('active', row.lead.status)).length
    : 0

  // Everyone the campaign may go to under the ticked kinds and their filters.
  const eligible = useMemo(
    () => inKinds.filter(row => row.kind !== 'lead' || !row.lead || leadStatusMatches(leadState, row.lead.status)),
    [inKinds, leadState],
  )

  // Ticked but no longer shown - a kind switched off, a filter narrowed - is
  // unticked, so the SMS goes only to people on screen. The search box and
  // the phone filter only help find rows, so they untick nothing.
  useEffect(() => {
    if (loading) return
    const keys = new Set(eligible.map(row => row.key))
    const kept = [...selected].filter(key => keys.has(key))
    if (kept.length !== selected.size) onSelected(new Set(kept))
  }, [eligible, selected, loading, onSelected])

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    const digits = query.replace(/\D/g, '')
    return eligible.filter(row => {
      if (phoneOnly && !row.phone) return false
      if (!query) return true
      return row.name.toLowerCase().includes(query) || (digits.length >= 3 && row.phone.replace(/\D/g, '').includes(digits))
    })
  }, [eligible, phoneOnly, search])

  const total = rows.length
  const allVisibleOn = visible.length > 0 && visible.every(row => selected.has(row.key))

  function toggleRow(key: string) {
    const next = new Set(selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onSelected(next)
  }

  function toggleVisible() {
    const next = new Set(selected)
    if (allVisibleOn) visible.forEach(row => next.delete(row.key))
    else visible.forEach(row => next.add(row.key))
    onSelected(next)
  }

  const offerText = (count: number) => count === 1 ? t('mk_offersShort1') : fill(t('mk_offersShort'), { n: formatNum(count) })

  // What the row is, on its right: a lead's kind of place, a staff member's post.
  const kindLabel = (row: AudienceRow) => {
    const kind = t(`mk_type_${row.kind}`)
    if (row.kind === 'lead' && row.lead?.category) return `${kind} · ${categoryLabel(row.lead.category)}`
    if (row.kind === 'employee' && row.designation) return `${kind} · ${row.designation}`
    return kind
  }

  const filterBox = (title: string, children: ReactNode) => (
    <div className="flex flex-col gap-2 rounded-[10px] border border-[#ececec] bg-white p-3">
      <div className="text-[11.5px] font-bold uppercase tracking-[0.04em] text-gray-600">{title}</div>
      {children}
    </div>
  )

  const field = 'input h-10 cursor-pointer rounded-[10px] px-3.5 py-0'
  const hidden = 'sr-only'

  return (
    <section className="card flex flex-col gap-3.5 self-stretch px-4 py-5">
      <h2 className="text-[15.5px] font-bold text-gray-900">{t('mk_selectRecipients')}</h2>
      <div className="flex flex-wrap gap-3.5">
        {RECIPIENT_KINDS.map(kind => (
          <label key={kind} className="flex cursor-pointer items-center gap-[7px] text-sm text-gray-900">
            <input
              type="checkbox"
              checked={kinds[kind]}
              onChange={() => onKinds({ ...kinds, [kind]: !kinds[kind] })}
              className="h-4 w-4 cursor-pointer accent-green-500"
            />
            {t(`mk_type_${kind}`)}
          </label>
        ))}
      </div>

      {kinds.customer && customerDueKnown && filterBox(t('mk_type_customer'), (
        <select className={field} aria-label={t('mk_type_customer')} value={customerDue} onChange={e => setCustomerDue(e.target.value as DueFilter)}>
          <option value="all">{t('mk_allCustomers')}</option>
          <option value="due">{t('mk_hasDue')}</option>
          <option value="nodue">{t('mk_noDue')}</option>
        </select>
      ))}

      {kinds.supplier && supplierDueKnown && filterBox(t('mk_type_supplier'), (
        <select className={field} aria-label={t('mk_type_supplier')} value={supplierDue} onChange={e => setSupplierDue(e.target.value as DueFilter)}>
          <option value="all">{t('mk_allSuppliers')}</option>
          <option value="due">{t('mk_hasDue')}</option>
          <option value="nodue">{t('mk_noDue')}</option>
        </select>
      ))}

      {kinds.employee && filterBox(t('mk_type_employee'), (
        <select className={field} aria-label={t('employee_designation')} value={designation} onChange={e => setDesignation(e.target.value)}>
          <option value="">{t('mk_allDesignations')}</option>
          {designations.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      ))}

      {kinds.lead && filterBox(t('mk_type_lead'), (
        <>
          <label className={hidden} htmlFor="campaign-lead-ref">{t('mk_reference')}</label>
          <select id="campaign-lead-ref" className={field} value={reference} onChange={e => setReference(e.target.value)}>
            <option value="">{t('mk_allReferences')}</option>
            {references.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <label className={hidden} htmlFor="campaign-lead-cat">{t('common_category')}</label>
          <select id="campaign-lead-cat" className={field} value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">{t('mk_allCategories')}</option>
            {leadCategories.map(key => <option key={key} value={key}>{categoryLabel(key)}</option>)}
          </select>
          <label className={hidden} htmlFor="campaign-lead-status">{t('mk_leadStatus')}</label>
          <select id="campaign-lead-status" className={field} value={leadState} onChange={e => setLeadState(e.target.value as LeadStatusFilter)}>
            {LEAD_STATUS_FILTERS.map(option => (
              <option key={option} value={option}>{fill(t(option === 'converted' ? 'mk_lst_customer' : `mk_lst_${option}`), { lim })}</option>
            ))}
          </select>
          <label className={hidden} htmlFor="campaign-lead-range">{t('mk_dateRange')}</label>
          <select id="campaign-lead-range" className={field} value={range} onChange={e => setRange(e.target.value as DateRange)}>
            {REPORT_RANGES.map(option => <option key={option} value={option}>{t(`mk_range_${option}`)}</option>)}
          </select>
          {hiddenLeads > 0 && (
            <p className="rounded-lg bg-red-50 px-2.5 py-2 text-xs leading-[1.45] text-red-700">
              {fill(t('mk_hiddenLeads'), { n: formatNum(hiddenLeads), lim })}
            </p>
          )}
          {range === 'custom' && (
            <div className="flex gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <label className="text-[11.5px] text-gray-600" htmlFor="campaign-lead-from">{t('mk_fromDate')}</label>
                <input id="campaign-lead-from" type="date" className="input h-10 rounded-[10px] px-3.5 py-0" value={from} onChange={e => setFrom(e.target.value)} />
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <label className="text-[11.5px] text-gray-600" htmlFor="campaign-lead-to">{t('mk_toDate')}</label>
                <input id="campaign-lead-to" type="date" className="input h-10 rounded-[10px] px-3.5 py-0" value={to} onChange={e => setTo(e.target.value)} />
              </div>
            </div>
          )}
        </>
      ))}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
        <input
          type="search"
          aria-label={t('mk_searchNamePhone')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t('mk_searchNamePhone')}
          className="input h-10 rounded-[10px] py-0 pl-9"
        />
      </div>
      <select className={field} aria-label={t('mk_filter')} value={phoneOnly ? 'phone' : 'all'} onChange={e => setPhoneOnly(e.target.value === 'phone')}>
        <option value="all">{t('mk_allContacts')}</option>
        <option value="phone">{t('mk_withPhone')}</option>
      </select>

      <div className="flex items-center justify-between text-xs text-gray-700">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={allVisibleOn} onChange={toggleVisible} className="h-4 w-4 cursor-pointer accent-green-500" />
          {t('mk_selectVisible')} ({formatNum(visible.length)})
        </label>
        <span>{t('common_total')}: {formatNum(total)}</span>
      </div>

      <div className="flex max-h-[360px] flex-col overflow-y-auto border-t border-[#ececec]">
        {loading ? (
          <div className="flex h-36 items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-brand-green border-t-transparent" />
          </div>
        ) : visible.length > 0 ? (
          visible.map(row => (
            <label key={row.key} className="flex cursor-pointer items-center gap-3 py-2.5">
              <input
                type="checkbox"
                aria-label={row.name || row.phone}
                checked={selected.has(row.key)}
                onChange={() => toggleRow(row.key)}
                className="h-4 w-4 flex-none cursor-pointer accent-green-500"
              />
              <span className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-gray-100 text-[11.5px] font-bold text-gray-700">
                {initials(row.name || row.phone)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-gray-900">{row.name || row.phone || '-'}</span>
                <span className="block truncate text-[11.5px] text-gray-500">
                  {row.phone ? formatPhone(row.phone) : t('mk_noPhone')}
                  {row.due !== null && row.due > 0 && <span className="font-semibold text-red-600"> · {t('mk_dueWord')} {formatCurr(row.due)}</span>}
                  {(row.lead?.offerCount ?? 0) > 0 && <span className="font-semibold text-blue-700"> · {offerText(row.lead?.offerCount ?? 0)}</span>}
                </span>
              </span>
              <span className="max-w-[120px] text-right text-[11px] font-semibold text-gray-900">{kindLabel(row)}</span>
            </label>
          ))
        ) : (
          <div className="py-12 text-center text-sm text-gray-400">{t('common_noRecords')}</div>
        )}
      </div>

      <div className="flex items-center justify-between text-[13.5px]">
        <span className="font-semibold text-gray-900">{t('mk_selected')}: {formatNum(selected.size)}</span>
        <button type="button" onClick={() => onSelected(new Set())} className="text-[13.5px] font-semibold text-red-500 hover:text-red-700">
          {t('mk_clearAll')}
        </button>
      </div>
    </section>
  )
}

/** Up to two letters from the first two words: "Rahim Uddin" -> "RU", "Karim (Sonali Bank)" -> "KS". */
function initials(name: string) {
  const words = name.split(/\s+/).map(word => word.match(/[\p{L}\p{N}]/u)?.[0] ?? '').filter(Boolean)
  return words.slice(0, 2).join('').toUpperCase() || '?'
}
