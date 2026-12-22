import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  ArrowsClockwiseIcon as Resume, CalendarBlankIcon as Calendar, EyeIcon as Eye, FileTextIcon as FileText, GearSixIcon as Gear,
  LockSimpleIcon as Lock, PaperPlaneTiltIcon as Send, PencilSimpleIcon as Edit,
  MagnifyingGlassIcon as Search, TagIcon as Tag, UserIcon as User,
  TrashIcon as Trash, UserCheckIcon as UserCheck,
  UserPlusIcon as UserPlus, UsersIcon as Users, XCircleIcon as XCircle, XIcon as X,
} from '@phosphor-icons/react'
import PageHeader from '../../components/PageHeader'
import TableSkeleton from '../../components/TableSkeleton'
import { ShowMore } from '../../components/ShowMore'
import { confirmAction } from '../../components/ConfirmDialog'
import { useLang } from '../../context/LanguageContext'
import { supabase } from '../../lib/supabase'
import { useShowMore } from '../../lib/useShowMore'
import { todayISO, cn } from '../../lib/utils'
import {
  LEAD_TABS, LIST_RANGES, categoryKeys, dayOf, inDateRange, inTab, isOfferable, leadStatus, tabOf, visitNumbers,
  type DateRange, type LeadNumber, type LeadTab, type LeadVisit,
} from '../../lib/leadBook'
import {
  deleteLead, getLeadBook, markLeadCustomer, resumeLeadOffers, stopLeadOffers, type LeadBook,
} from '../../services/lead.services'
import LeadFormModal, { type LeadEmployee } from './leads/LeadFormModal'
import LeadViewModal from './leads/LeadViewModal'
import LeadReportModal from './leads/LeadReportModal'
import OfferLimitModal from './leads/OfferLimitModal'
import RowMenu, { type RowMenuItem } from './leads/RowMenu'
import { CategoryPill, StatusPill } from './leads/LeadPills'
import { fill, formatPhone, useLeadWords } from './leads/leadWords'
import MarketingStat from './MarketingStat'

/** Short taka for a card caption: 1.2L, 45K. */
function shortTaka(amount: number, lang: string, formatNum: (n: number) => string) {
  const sign = lang === 'bn' ? '৳' : 'Tk '
  if (amount >= 100_000) return `${sign}${formatNum(Number((amount / 100_000).toFixed(1)))}L`
  if (amount >= 1_000) return `${sign}${formatNum(Number((amount / 1_000).toFixed(1)))}K`
  return `${sign}${formatNum(Math.round(amount))}`
}

/**
 * Leads: every place the team visited - banks, offices, NGOs, showroom
 * walk-ins - and what became of each number since.
 *
 * Managers see everyone's leads and can send them offers; field staff see and
 * add only their own. The server enforces both; this page only follows.
 */
export default function Leads() {
  const navigate = useNavigate()
  const { monthName } = useLang()
  const { t, lang, formatNum, formatDay, categoryLabel, statusLabel, statusNote, visitLabel } = useLeadWords()
  const today = todayISO()

  const [book, setBook] = useState<LeadBook | null>(null)
  const [employees, setEmployees] = useState<LeadEmployee[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [staff, setStaff] = useState('')
  const [range, setRange] = useState<DateRange>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [tab, setTab] = useState<LeadTab>('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<LeadVisit | null>(null)
  const [viewing, setViewing] = useState<LeadVisit | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [limitOpen, setLimitOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const next = await getLeadBook()
      setBook(next)
      setLoadError(false)
    } catch (error: any) {
      setLoadError(true)
      toast.error(error?.message || t('mk_loadFailed'))
    }
  }, [t])

  useEffect(() => {
    Promise.all([
      load(),
      supabase.from('employees').select('*').then(({ data }: { data: any[] | null }) => setEmployees((data || []) as LeadEmployee[])),
    ]).finally(() => setLoading(false))
  }, [load])

  const manager = book?.me.manager ?? false
  const limit = book?.offer_limit ?? 5
  const visits = useMemo(() => book?.visits ?? [], [book])
  const numbers = useMemo(() => new Map<string, Partial<LeadNumber>>((book?.numbers ?? []).map(n => [n.phone, n])), [book])
  const visitNo = useMemo(() => visitNumbers(visits), [visits])
  const categories = useMemo(() => categoryKeys(visits), [visits])
  const statusOf = useCallback((phone: string) => leadStatus(numbers.get(phone), limit), [numbers, limit])

  // Everyone who has collected a lead, whether or not they are still on the employee list.
  const staffOptions = useMemo(() => {
    const list: LeadEmployee[] = [...employees]
    for (const visit of visits) {
      if (visit.employee_id && !list.some(e => e.id === visit.employee_id)) {
        list.push({ id: visit.employee_id, name: visit.employee_name || '-', is_active: false })
      }
    }
    return list.sort((a, b) => Number(Boolean(b.is_active)) - Number(Boolean(a.is_active)) || a.name.localeCompare(b.name))
  }, [employees, visits])

  // ---- the cards: over every lead this person can see, not the filters ----
  const cards = useMemo(() => {
    const phones = [...new Set(visits.map(v => v.phone))]
    const month = today.slice(0, 7)
    const converted = phones.filter(p => statusOf(p) === 'converted')
    const sales = converted.reduce((sum, p) => sum + Number(numbers.get(p)?.sale_amount || 0), 0)
    return {
      active: phones.length - converted.length,
      month: visits.filter(v => dayOf(v.date).slice(0, 7) === month).length,
      // A place first visited this month - by this person, for field staff.
      fresh: visits.filter(v => visitNo.get(v.id) === 1 && dayOf(v.date).slice(0, 7) === month).length,
      converted: converted.length,
      convPct: phones.length ? ((converted.length / phones.length) * 100).toFixed(1) : '0.0',
      sales,
      stopped: phones.filter(p => statusOf(p) === 'stopped').length,
    }
  }, [visits, visitNo, numbers, statusOf, today])

  // ---- filters, then the tab ----
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    const digits = query.replace(/\D/g, '')
    return visits.filter(v => {
      if (category && v.category !== category) return false
      if (staff && v.employee_id !== staff) return false
      if (!inDateRange(dayOf(v.date), range, today, from, to)) return false
      if (!query) return true
      if ([v.address, v.organization, v.name].some(field => String(field || '').toLowerCase().includes(query))) return true
      return digits.length >= 3 && v.phone.includes(digits)
    })
  }, [visits, search, category, staff, range, today, from, to])

  const tabCounts = useMemo(() => {
    const counts = Object.fromEntries(LEAD_TABS.map(key => [key, 0])) as Record<LeadTab, number>
    for (const visit of filtered) {
      const status = statusOf(visit.phone)
      if (status !== 'converted') counts[''] += 1
      counts[tabOf(status, Number(numbers.get(visit.phone)?.offer_count || 0))] += 1
    }
    return counts
  }, [filtered, statusOf, numbers])

  const rows = useMemo(() => filtered
    .filter(v => inTab(tab, statusOf(v.phone), Number(numbers.get(v.phone)?.offer_count || 0)))
    .sort((a, b) => dayOf(b.date).localeCompare(dayOf(a.date)) || String(b.created_at).localeCompare(String(a.created_at))),
  [filtered, tab, statusOf, numbers])
  const { visible, remaining, showMore, step } = useShowMore(rows, 50)

  const filtersOn = Boolean(search || category || staff || range !== 'all')
  function clearFilters() {
    setSearch('')
    setCategory('')
    setStaff('')
    setRange('all')
    setFrom('')
    setTo('')
  }

  // ---- selection, by number: a campaign reaches numbers, not visits ----
  const selectablePhones = useMemo(
    () => [...new Set(rows.filter(v => isOfferable(statusOf(v.phone))).map(v => v.phone))],
    [rows, statusOf],
  )
  const allSelected = selectablePhones.length > 0 && selectablePhones.every(p => selected.has(p))
  function toggle(phone: string) {
    setSelected(current => {
      const next = new Set(current)
      if (next.has(phone)) next.delete(phone)
      else next.add(phone)
      return next
    })
  }
  function toggleAll() {
    setSelected(current => {
      const next = new Set(current)
      if (allSelected) selectablePhones.forEach(p => next.delete(p))
      else selectablePhones.forEach(p => next.add(p))
      return next
    })
  }
  // A number that stops being offerable (stopped, bought) drops out of the selection.
  useEffect(() => {
    setSelected(current => {
      const next = new Set([...current].filter(phone => isOfferable(statusOf(phone))))
      return next.size === current.size ? current : next
    })
  }, [statusOf])

  function sendOffer() {
    navigate('/marketing', { state: { leadPhones: [...selected] } })
  }

  // ---- row actions ----
  async function run(action: () => Promise<unknown>, done: string) {
    try {
      await action()
      toast.success(done)
      await load()
    } catch (error: any) {
      toast.error(error?.message || t('common_error'))
    }
  }

  async function remove(visit: LeadVisit) {
    const confirmed = await confirmAction({
      title: t('mk_deleteLeadQ'),
      message: fill(t('mk_deleteLeadInfo'), {
        who: visit.organization || visit.name || formatPhone(visit.phone),
        date: formatDay(visit.date),
        emp: visit.employee_name || '-',
      }),
      confirmText: t('mk_delete'),
      cancelText: t('common_cancel'),
    })
    if (confirmed) await run(() => deleteLead(visit.id), t('mk_leadDeleted'))
  }

  function menuFor(visit: LeadVisit): RowMenuItem[] {
    const status = statusOf(visit.phone)
    const items: RowMenuItem[] = [
      { label: t('mk_view'), icon: <Eye size={15} />, onClick: () => setViewing(visit) },
      { label: t('mk_edit'), icon: <Edit size={15} />, onClick: () => { setEditing(visit); setFormOpen(true) } },
    ]
    if (!manager) return items
    if (status !== 'converted') {
      items.push({ label: t('mk_markCustomer'), icon: <UserCheck size={15} />, success: true, divider: true, onClick: () => run(() => markLeadCustomer(visit.phone), t('mk_markedCustomer')) })
    }
    if (isOfferable(status)) {
      items.push({ label: t('mk_stopOffers'), icon: <XCircle size={15} />, onClick: () => run(() => stopLeadOffers(visit.phone), t('mk_offersStopped')) })
    }
    if (status === 'stopped') {
      items.push({ label: t('mk_resumeOffers'), icon: <Resume size={15} />, onClick: () => run(() => resumeLeadOffers(visit.phone), t('mk_offersResumed')) })
    }
    items.push({ label: t('mk_delete'), icon: <Trash size={15} />, danger: true, divider: true, onClick: () => remove(visit) })
    return items
  }

  const lim = formatNum(limit)
  const tabLabel = (key: LeadTab) => {
    if (!key) return t('mk_tab_all')
    if (key === 'stopped') return fill(t('mk_tab_stopped'), { lim })
    if (key === 'converted') return t('mk_tab_customer')
    return t(`mk_tab_${key}`)
  }
  const colCount = 11

  return (
    <div className="p-6 pb-28">
      <PageHeader
        title={t('mk_ldTitle')}
        subtitle={t('mk_ldSub')}
        actions={
          <div className="flex flex-wrap gap-2">
            {manager && (
              <button type="button" onClick={() => setLimitOpen(true)} className="btn-secondary">
                <Gear size={16} /> {fill(t('mk_limBtn'), { n: lim })}
              </button>
            )}
            {manager && (
              <button type="button" onClick={() => setReportOpen(true)} className="btn-secondary">
                <FileText size={16} /> {t('mk_report')}
              </button>
            )}
            <button type="button" onClick={() => { setEditing(null); setFormOpen(true) }} className="btn-primary">
              <UserPlus size={16} /> {t('mk_addLead')}
            </button>
          </div>
        }
      />

      <div className="mb-[22px] grid grid-cols-2 gap-3.5 min-[1101px]:grid-cols-5">
        <MarketingStat title={t('mk_ldUnique')} value={formatNum(cards.active)} caption={t('mk_ldUniqueCap')} icon={<Users size={19} />} tone="bg-gray-900 text-white" />
        <MarketingStat
          title={t('mk_ldMonth')}
          value={formatNum(cards.month)}
          caption={fill(t('mk_ldMonthCap'), { m: monthName(Number(today.slice(5, 7))) })}
          icon={<Calendar size={19} />}
          tone="border border-gray-200 bg-white text-gray-700"
        />
        <MarketingStat title={t('mk_ldNew')} value={formatNum(cards.fresh)} caption={t('mk_ldNewCap')} icon={<UserPlus size={19} />} tone="bg-blue-50 text-blue-500" />
        <MarketingStat
          title={t('mk_ldConv')}
          value={formatNum(cards.converted)}
          caption={fill(t('mk_ldConvCap'), { p: formatNum(Number(cards.convPct)), tk: shortTaka(cards.sales, lang, formatNum) })}
          icon={<UserCheck size={19} />}
          tone="bg-green-50 text-green-600"
        />
        <MarketingStat title={t('mk_ldStopped')} value={formatNum(cards.stopped)} caption={fill(t('mk_ldStoppedCap'), { lim })} icon={<XCircle size={19} />} tone="bg-red-50 text-red-600" />
      </div>

      {book && !manager && (
        <p className="mb-[22px] flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-[13px] text-blue-800">
          <Lock size={15} className="flex-none" />
          <span>{book.me.employee ? fill(t('mk_staffNote'), { name: book.me.employee.name }) : t('mk_notLinked')}</span>
        </p>
      )}

      <div className="card mb-[22px] p-4">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="relative min-w-0 flex-[1_1_260px]">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              className="input h-10 rounded-[10px] pl-9"
              aria-label={t('common_search')}
              placeholder={t('mk_leadSearchPh')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <FilterSelect icon={<Tag size={16} />} label={t('common_category')} value={category} onChange={setCategory}>
            <option value="">{t('mk_allCategories')}</option>
            {categories.map(key => <option key={key} value={key}>{categoryLabel(key)}</option>)}
          </FilterSelect>
          {manager && (
            <FilterSelect icon={<User size={16} />} label={t('mk_entryBy')} value={staff} onChange={setStaff}>
              <option value="">{t('mk_allStaff')}</option>
              {staffOptions.map(e => <option key={e.id} value={e.id}>{e.name}{e.is_active === false ? ` (${t('mk_leftJob')})` : ''}</option>)}
            </FilterSelect>
          )}
          <FilterSelect icon={<Calendar size={16} />} label={t('mk_dateRange')} value={range} onChange={value => setRange(value as DateRange)}>
            {LIST_RANGES.map(option => <option key={option} value={option}>{t(`mk_range_${option}`)}</option>)}
          </FilterSelect>
          {range === 'custom' && (
            <>
              <div className="flex w-[150px] flex-none flex-col gap-[5px]">
                <label className="text-[11.5px] text-gray-600" htmlFor="leads-from">{t('mk_fromDate')}</label>
                <input id="leads-from" type="date" className="input h-10 rounded-[10px]" value={from} onChange={e => setFrom(e.target.value)} />
              </div>
              <div className="flex w-[150px] flex-none flex-col gap-[5px]">
                <label className="text-[11.5px] text-gray-600" htmlFor="leads-to">{t('mk_toDate')}</label>
                <input id="leads-to" type="date" className="input h-10 rounded-[10px]" value={to} onChange={e => setTo(e.target.value)} />
              </div>
            </>
          )}
          {filtersOn && (
            <button type="button" onClick={clearFilters} className="btn-secondary h-10 px-3.5 text-[13.5px]">
              <X size={14} /> {t('mk_clearFilters')}
            </button>
          )}
        </div>
      </div>

      <section className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 className="text-[15.5px] font-bold text-gray-900">
            {t('mk_leadList')} <span className="font-medium text-gray-500">({formatNum(rows.length)})</span>
          </h2>
          <div role="tablist" aria-label={t('mk_leadStatus')} className="flex flex-wrap gap-1.5 rounded-xl border border-[#eceef1] bg-white p-1">
            {LEAD_TABS.map(key => {
              const on = tab === key
              return (
                <button
                  key={key || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(key)}
                  className={cn(
                    'inline-flex h-[34px] items-center gap-[7px] whitespace-nowrap rounded-[9px] px-3 text-[13px] font-semibold',
                    on ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-50',
                  )}
                >
                  {tabLabel(key)}
                  <span
                    className={cn(
                      'min-w-5 rounded-full px-1.5 py-px text-center text-[11.5px]',
                      on ? 'bg-white/20 text-white'
                        : key === 'stopped' ? 'bg-red-100 text-red-700'
                          : key === 'converted' ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-700',
                    )}
                  >
                    {formatNum(tabCounts[key])}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] text-[13px]">
            <thead className="table-header">
              <tr>
                <th className="w-[34px] px-4 py-3 text-left">
                  {manager ? (
                    <input type="checkbox" aria-label={t('mk_selectAllLeads')} checked={allSelected} disabled={selectablePhones.length === 0} onChange={toggleAll} className="h-4 w-4 cursor-pointer accent-green-500" />
                  ) : '#'}
                </th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('mk_reference')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('common_date')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('common_category')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('mk_organization')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('mk_contactPerson')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('common_phone')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('mk_leadStatus')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('mk_areaAddress')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-left">{t('mk_note')}</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">{t('mk_action')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((visit, index) => {
                const status = statusOf(visit.phone)
                const number = numbers.get(visit.phone)
                const no = visitNo.get(visit.id) ?? 1
                return (
                  <tr key={visit.id} className={cn('border-t border-[#ececec] text-gray-900 transition-colors hover:bg-white/60', selected.has(visit.phone) && 'bg-blue-50/50')}>
                    <td className="px-4 py-3">
                      {!manager ? (
                        <span className="text-gray-400">{formatNum(index + 1)}</span>
                      ) : isOfferable(status) ? (
                        <input type="checkbox" aria-label={t('mk_selectLead')} checked={selected.has(visit.phone)} onChange={() => toggle(visit.phone)} className="h-4 w-4 cursor-pointer accent-green-500" />
                      ) : (
                        <span title={status === 'converted' ? t('mk_lockCustomer') : fill(t('mk_lockStopped'), { lim })} className="inline-flex text-gray-300">
                          <Lock size={14} />
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold">{visit.employee_name || '-'}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div>{formatDay(visit.date)}</div>
                      {no > 1 && <div className="mt-0.5 text-[11.5px] font-semibold text-amber-700">{visitLabel(no)}</div>}
                    </td>
                    <td className="px-4 py-3">{visit.category ? <CategoryPill category={visit.category}>{categoryLabel(visit.category)}</CategoryPill> : '-'}</td>
                    <td className="px-4 py-3 font-semibold">{visit.organization || '-'}</td>
                    <td className="px-4 py-3">
                      <div>{visit.name || '-'}</div>
                      {visit.designation && <div className="text-[11.5px] text-gray-500">{visit.designation}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{formatPhone(visit.phone)}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={status}>{statusLabel(status, number)}</StatusPill>
                      <div className="mt-[3px] max-w-[110px] text-[11px] text-gray-500">{statusNote(status, number, limit)}</div>
                    </td>
                    <td className="px-4 py-3 text-gray-700">{visit.address || '-'}</td>
                    <td className="px-4 py-3 text-[12.5px] text-gray-600">
                      <div className="max-w-[84px] truncate" title={visit.notes || ''}>{visit.notes || '-'}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <RowMenu label={t('mk_moreActions')} items={menuFor(visit)} />
                    </td>
                  </tr>
                )
              })}
              {loading && <TableSkeleton rows={6} cols={colCount} />}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="py-10 text-center text-slate-400">{loadError ? t('mk_loadFailed') : t('mk_noLeads')}</td>
                </tr>
              )}
              <ShowMore remaining={remaining} step={step} onClick={showMore} colSpan={colCount} />
            </tbody>
          </table>
        </div>
      </section>

      {manager && selected.size > 0 && (
        <div role="region" aria-label={t('mk_selectedLeads')} className="fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
          <div className="flex items-center gap-3.5 rounded-[14px] bg-gray-900 py-2.5 pl-[18px] pr-2.5 text-white shadow-[0_18px_40px_rgba(0,0,0,0.28)]">
            <span className="whitespace-nowrap text-sm font-semibold">
              {selected.size === 1 ? t('mk_leadsSelected1') : fill(t('mk_leadsSelected'), { n: formatNum(selected.size) })}
            </span>
            <button type="button" onClick={() => setSelected(new Set())} className="h-[38px] rounded-[10px] border border-white/25 px-3.5 text-[13.5px] font-semibold hover:bg-white/10">
              {t('mk_clearSel')}
            </button>
            <button type="button" onClick={sendOffer} className="inline-flex h-[38px] items-center gap-2 whitespace-nowrap rounded-[10px] bg-green-500 px-4 text-[13.5px] font-bold text-white hover:bg-green-600">
              <Send size={15} /> {t('mk_sendOfferBtn')}
            </button>
          </div>
        </div>
      )}

      {book && (
        <LeadFormModal
          isOpen={formOpen}
          onClose={() => { setFormOpen(false); setEditing(null) }}
          editing={editing}
          employees={staffOptions}
          categories={categories}
          me={book.me}
          today={today}
          onSaved={load}
        />
      )}

      <LeadViewModal
        visit={viewing}
        visitNo={viewing ? visitNo.get(viewing.id) ?? 1 : 1}
        status={viewing ? statusOf(viewing.phone) : 'new'}
        number={viewing ? numbers.get(viewing.phone) : undefined}
        limit={limit}
        onClose={() => setViewing(null)}
        onEdit={visit => { setViewing(null); setEditing(visit); setFormOpen(true) }}
      />

      {manager && (
        <>
          <LeadReportModal
            isOpen={reportOpen}
            onClose={() => setReportOpen(false)}
            visits={visits}
            visitNo={visitNo}
            numbers={numbers}
            limit={limit}
            employees={staffOptions}
            categories={categories}
            today={today}
          />
          <OfferLimitModal
            isOpen={limitOpen}
            onClose={() => setLimitOpen(false)}
            limit={limit}
            numbers={book?.numbers ?? []}
            onSaved={offerLimit => setBook(current => (current ? { ...current, offer_limit: offerLimit } : current))}
          />
        </>
      )}
    </div>
  )
}

/** A 172px filter select with an icon on its left, as in the design's filter row. */
function FilterSelect({ icon, label, value, onChange, children }: {
  icon: ReactNode
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <div className="relative w-[172px] flex-none">
      <span className="pointer-events-none absolute left-3 top-1/2 flex -translate-y-1/2 text-gray-500">{icon}</span>
      <select className="input h-10 cursor-pointer rounded-[10px] pl-[38px] font-medium" aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
        {children}
      </select>
    </div>
  )
}
