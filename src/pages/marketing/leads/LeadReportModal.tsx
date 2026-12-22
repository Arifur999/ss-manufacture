import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftIcon as ArrowLeft, EyeIcon as Eye, FilePdfIcon as FilePdf, FileXlsIcon as FileXls } from '@phosphor-icons/react'
import Modal from '../../../components/Modal'
import { useLang } from '../../../context/LanguageContext'
import { useBusinessBrandName } from '../../../lib/businessBrand'
import {
  REPORT_RANGES, dayOf, inDateRange, leadStatus, percent, statsBy, statsOf, statusCounts, visitFrequency,
  type DateRange, type LeadNumber, type LeadStats, type LeadVisit,
} from '../../../lib/leadBook'
import { openPrintDialog } from '../../../lib/printTable'
import { downloadXlsxSheets } from '../../../lib/spreadsheet'
import { cn, formatDate } from '../../../lib/utils'
import type { LeadEmployee } from './LeadFormModal'
import { fill, formatPhone, useLeadWords } from './leadWords'

const esc = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;')

/** Value colours of the six figures, in order. */
const SUMMARY_TONE = ['text-gray-900', 'text-gray-900', 'text-green-600', 'text-amber-700', 'text-green-600', 'text-green-600']
/** Bar colours: once, twice, three times, four or more. */
const FREQ_BAR = ['bg-gray-400', 'bg-blue-500', 'bg-amber-500', 'bg-red-500']
/** Bar colours: no offer, offered, stopped, customer. */
const OFFER_BAR = ['bg-gray-400', 'bg-blue-500', 'bg-red-500', 'bg-green-500']
/** Entry columns that keep to one line, the offers count and the note. */
const NOWRAP_COLS = [0, 1, 5, 6, 8]
const OFFERS_COL = 7
const NOTE_COL = 10

/**
 * The lead report: pick who, what kind of place and when, look at it, then
 * take it away as Excel or PDF. For owners and managers only.
 */
export default function LeadReportModal({ isOpen, onClose, visits, visitNo, numbers, limit, employees, categories, today }: {
  isOpen: boolean
  onClose: () => void
  visits: readonly LeadVisit[]
  visitNo: Map<string, number>
  numbers: Map<string, Partial<LeadNumber>>
  limit: number
  employees: readonly LeadEmployee[]
  categories: readonly string[]
  today: string
}) {
  const { formatCurr } = useLang()
  const { t, formatNum, formatDay, formatWhen, categoryLabel, statusLabel, visitLabel } = useLeadWords()
  const businessName = useBusinessBrandName()
  const [step, setStep] = useState<'form' | 'preview'>('form')
  const [employee, setEmployee] = useState('')
  const [category, setCategory] = useState('')
  const [range, setRange] = useState<DateRange>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState('')
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null)

  useEffect(() => {
    if (isOpen) {
      setStep('form')
      setError('')
    }
  }, [isOpen])

  const employeeName = (id: string) => employees.find(e => e.id === id)?.name
    ?? visits.find(v => v.employee_id === id)?.employee_name ?? '-'

  const rows = useMemo(() => visits
    .filter(v => (!employee || v.employee_id === employee)
      && (!category || v.category === category)
      && inDateRange(dayOf(v.date), range, today, from, to))
    .sort((a, b) => dayOf(b.date).localeCompare(dayOf(a.date)) || String(b.created_at).localeCompare(String(a.created_at))),
  [visits, employee, category, range, today, from, to])

  const stats = useMemo(() => statsOf(rows, visitNo, numbers, limit), [rows, visitNo, numbers, limit])
  const freq = useMemo(() => visitFrequency(rows, visitNo), [rows, visitNo])
  const counts = useMemo(() => statusCounts(rows, numbers, limit), [rows, numbers, limit])
  const byCategory = useMemo(() => statsBy(rows, v => v.category || '', visitNo, numbers, limit), [rows, visitNo, numbers, limit])
  const byStaff = useMemo(() => statsBy(rows, v => v.employee_id || '', visitNo, numbers, limit), [rows, visitNo, numbers, limit])

  const periodText = range === 'custom'
    ? `${formatDay(from)} ${t('mk_toWord')} ${formatDay(to)}`
    : t(`mk_range_${range}`)
  const filterLines: [string, string][] = [
    [t('mk_employee'), employee ? employeeName(employee) : t('mk_allEmployees')],
    [t('common_category'), category ? categoryLabel(category) : t('mk_allCategories')],
    [t('mk_period'), periodText],
  ]

  const summary: [string, string][] = [
    [t('mk_visitsTotal'), formatNum(stats.entries)],
    [t('mk_placesW'), formatNum(stats.unique)],
    [t('mk_newVisitsW'), formatNum(stats.fresh)],
    [t('mk_repeatVisits'), formatNum(stats.repeat)],
    [t('mk_convertedW'), formatNum(stats.conv)],
    [t('mk_salesFromLeads'), formatCurr(stats.sales)],
  ]
  const freqRows: [string, number][] = [
    [t('mk_freq1'), freq[0]], [t('mk_freq2'), freq[1]], [t('mk_freq3'), freq[2]], [t('mk_freq4'), freq[3]],
  ]
  const lim = formatNum(limit)
  const offerRows: [string, number][] = [
    [t('mk_os_new'), counts.new],
    [t('mk_os_offered'), counts.offered],
    [fill(t('mk_os_stopped'), { lim }), counts.stopped],
    [t('mk_os_customer'), counts.converted],
  ]

  const groupHeaders = [t('mk_visitsTotal'), t('mk_placesW'), t('mk_newVisitsW'), t('mk_repeatVisits'), t('mk_gotOfferW'), t('mk_convertedW'), t('mk_salesW')]
  const groupCells = (s: LeadStats) => [s.entries, s.unique, s.fresh, s.repeat, s.offered, s.conv]
  const entryHeaders = [t('mk_reference'), t('common_date'), t('common_category'), t('mk_organization'), t('mk_contactPerson'), t('common_phone'), t('mk_visitCol'), t('mk_offersCol'), t('mk_leadStatus'), t('mk_areaAddress'), t('mk_note')]
  const entryCells = (v: LeadVisit) => {
    const number = numbers.get(v.phone)
    return [
      v.employee_name, formatDay(v.date), categoryLabel(v.category), v.organization, [v.name, v.designation].filter(Boolean).join(', '),
      formatPhone(v.phone), visitLabel(visitNo.get(v.id) ?? 1), formatNum(Number(number?.offer_count || 0)),
      statusLabel(leadStatus(number, limit), number), v.address, v.notes,
    ]
  }

  function preview() {
    if (range === 'custom') {
      if (!from || !to) return setError(t('mk_errRange'))
      if (from > to) return setError(t('mk_errRangeOrder'))
    }
    setError('')
    setGeneratedAt(new Date())
    setStep('preview')
  }

  const fileStem = `lead-report-${today}`

  function downloadExcel() {
    void downloadXlsxSheets(`${fileStem}.xlsx`, [
      { name: t('common_summary'), headers: [businessName, t('mk_reportTitle')], rows: [...filterLines, ...summary, ...freqRows, ...offerRows] },
      { name: t('mk_categoryWise'), headers: [t('common_category'), ...groupHeaders], rows: byCategory.map(g => [categoryLabel(g.key) || '-', ...groupCells(g.stats), g.stats.sales]) },
      { name: t('mk_staffSummary'), headers: [t('mk_reference'), ...groupHeaders], rows: byStaff.map(g => [employeeName(g.key), ...groupCells(g.stats), g.stats.sales]) },
      { name: t('mk_leadEntries'), headers: entryHeaders, rows: rows.map(entryCells) },
    ])
  }

  function downloadPdf() {
    const table = (headers: string[], body: (string | number)[][]) =>
      `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${
        body.length ? body.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${headers.length}">${esc(t('mk_noReportRows'))}</td></tr>`
      }</tbody></table>`
    const now = new Date()
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t('mk_reportTitle'))}</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 24px; }
      .letterhead { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin: 0 0 12px; }
      .shop { font-size: 18px; font-weight: 700; margin: 0; }
      h1 { font-size: 17px; margin: 0 0 4px; }
      h2 { font-size: 13px; margin: 18px 0 6px; }
      .meta { color: #64748b; font-size: 11px; margin: 0 0 2px; }
      .boxes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 12px 0; }
      .box { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; }
      .box b { display: block; font-size: 16px; margin-top: 2px; }
      .box span { font-size: 11px; color: #64748b; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
      thead th { background: #f1f5f9; border-bottom: 2px solid #cbd5e1; font-size: 10px; text-transform: uppercase; }
      @media print { body { margin: 0; } }
    </style></head><body>
      <div class="letterhead"><p class="shop">${esc(businessName)}</p></div>
      <h1>${esc(t('mk_reportTitle'))}</h1>
      ${filterLines.map(([k, v]) => `<p class="meta">${esc(k)}: ${esc(v)}</p>`).join('')}
      <p class="meta">${esc(t('mk_generatedOn'))}: ${esc(formatDate(now))} ${esc(now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))}</p>
      <div class="boxes">${summary.map(([k, v]) => `<div class="box"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
      <h2>${esc(t('mk_visitsPerPlace'))}</h2>${table([t('mk_visitsPerPlace'), t('mk_placesW')], freqRows.map(([k, v]) => [k, formatNum(v)]))}
      <h2>${esc(t('mk_offerStatusTitle'))}</h2>${table([t('mk_leadStatus'), t('mk_placesW')], offerRows.map(([k, v]) => [k, formatNum(v)]))}
      <h2>${esc(t('mk_categoryWise'))}</h2>${table([t('common_category'), ...groupHeaders], byCategory.map(g => [categoryLabel(g.key) || '-', ...groupCells(g.stats).map(formatNum), formatCurr(g.stats.sales)]))}
      <h2>${esc(t('mk_staffSummary'))}</h2>${table([t('mk_reference'), ...groupHeaders], byStaff.map(g => [employeeName(g.key), ...groupCells(g.stats).map(formatNum), formatCurr(g.stats.sales)]))}
      <h2>${esc(t('mk_leadEntries'))} (${esc(formatNum(rows.length))})</h2>${table(entryHeaders, rows.map(entryCells))}
    </body></html>`
    const win = window.open('', '_blank', 'width=1000,height=700')
    if (!win) return
    win.document.open()
    win.document.write(html)
    win.document.close()
    openPrintDialog(win)
  }

  const headCell = 'whitespace-nowrap border-b border-gray-200 bg-gray-100 px-2.5 py-2 text-left text-[11px] font-bold uppercase tracking-[0.03em] text-gray-700'
  const bodyCell = 'border-b border-[#f1f2f4] px-2.5 py-2 align-top text-gray-900'

  // One row per bucket: its name, a bar against every place, and the count with its share.
  const bars = (list: [string, number][], colors: readonly string[]) => (
    <ul className="mt-2.5 flex flex-col gap-[9px]">
      {list.map(([label, value], index) => (
        <li key={label} className="grid grid-cols-[150px_1fr_70px] items-center gap-2.5 text-[12.5px]">
          <span className="text-gray-700">{label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-[#f1f2f4]">
            <span className={cn('block h-full rounded-full', colors[index])} style={{ width: `${percent(value, stats.unique)}%` }} />
          </span>
          <span className="text-right text-gray-900">
            <b>{formatNum(value)}</b> <span className="text-gray-500">({formatNum(percent(value, stats.unique))}%)</span>
          </span>
        </li>
      ))}
    </ul>
  )

  const groupTable = (title: string, firstHeader: string, groups: { key: string; stats: LeadStats }[], labelOf: (key: string) => string) => (
    <section>
      <h4 className="mb-2 text-[13.5px] font-bold text-gray-900">{title}</h4>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr>
              <th className={headCell}>{firstHeader}</th>
              {groupHeaders.map(h => <th key={h} className={cn(headCell, 'text-right')}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map(g => (
              <tr key={g.key}>
                <td className={cn(bodyCell, 'font-semibold')}>{labelOf(g.key) || '-'}</td>
                {groupCells(g.stats).map((cell, index) => (
                  <td key={index} className={cn(bodyCell, 'text-right', index === 5 && 'font-semibold text-green-600')}>{formatNum(cell)}</td>
                ))}
                <td className={cn(bodyCell, 'whitespace-nowrap text-right')}>{g.stats.sales ? formatCurr(g.stats.sales) : '-'}</td>
              </tr>
            ))}
            {groups.length === 0 && <tr><td colSpan={8} className="px-2.5 py-6 text-center text-gray-500">{t('mk_noReportRows')}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  )

  const field = 'input h-10 cursor-pointer rounded-[10px] px-3.5 py-0'
  const fieldBox = 'flex flex-col gap-[7px]'
  const labelText = 'text-[12.5px] font-medium text-gray-800'

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('mk_reportTitle')}
      width={step === 'form' ? 'max-w-[480px]' : 'max-w-[1000px]'}
      closeLabel={t('common_close')}
    >
      {step === 'form' ? (
        <div className="flex flex-col gap-3.5">
          <p className="text-[13.5px] text-gray-600">{t('mk_repFormSub')}</p>
          <div className={fieldBox}>
            <label className={labelText} htmlFor="lead-report-employee">{t('mk_employee')}</label>
            <select id="lead-report-employee" className={field} value={employee} onChange={e => setEmployee(e.target.value)}>
              <option value="">{t('mk_allEmployees')}</option>
              {employees.map(e => <option key={e.id} value={e.id}>{e.name}{e.is_active === false ? ` (${t('mk_leftJob')})` : ''}</option>)}
            </select>
          </div>
          <div className={fieldBox}>
            <label className={labelText} htmlFor="lead-report-category">{t('common_category')}</label>
            <select id="lead-report-category" className={field} value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">{t('mk_allCategories')}</option>
              {categories.map(key => <option key={key} value={key}>{categoryLabel(key)}</option>)}
            </select>
          </div>
          <div className={fieldBox}>
            <label className={labelText} htmlFor="lead-report-period">{t('mk_period')}</label>
            <select id="lead-report-period" className={field} value={range} onChange={e => setRange(e.target.value as DateRange)}>
              {REPORT_RANGES.map(option => <option key={option} value={option}>{t(`mk_range_${option}`)}</option>)}
            </select>
          </div>
          {range === 'custom' && (
            <div className="grid grid-cols-2 gap-3">
              <div className={fieldBox}>
                <label className={labelText} htmlFor="lead-report-from">{t('mk_fromDate')}</label>
                <input id="lead-report-from" type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} />
              </div>
              <div className={fieldBox}>
                <label className={labelText} htmlFor="lead-report-to">{t('mk_toDate')}</label>
                <input id="lead-report-to" type="date" className={field} value={to} onChange={e => setTo(e.target.value)} />
              </div>
            </div>
          )}
          {error && <p role="alert" className="rounded-[10px] bg-red-50 px-3 py-[9px] text-[13px] text-red-700">{error}</p>}
          <div className="mt-1 flex gap-2.5">
            <button type="button" onClick={onClose} className="btn-secondary h-[42px] flex-1 justify-center px-3">{t('common_cancel')}</button>
            <button type="button" onClick={preview} className="btn-primary h-[42px] flex-1 justify-center px-3"><Eye size={16} /> {t('mk_generatePreview')}</button>
          </div>
        </div>
      ) : (
        <div>
          <div className="flex flex-col gap-4 rounded-xl border border-[#eceef1] px-[18px] py-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.04em] text-gray-500">{businessName}</div>
                <div className="mt-0.5 text-[19px] font-bold text-gray-900">{t('mk_reportTitle')}</div>
              </div>
              <div className="text-right text-[12.5px] leading-[1.7] text-gray-700">
                {filterLines.map(([k, v]) => <div key={k}>{k}: <b>{v}</b></div>)}
                <div>{t('mk_generatedOn')}: {formatWhen(generatedAt)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {summary.map(([label, value], index) => (
                <div key={label} className="rounded-[10px] border border-[#eceef1] px-3.5 py-3">
                  <div className="text-[11.5px] text-gray-500">{label}</div>
                  <div className={cn('mt-0.5 text-xl font-bold', SUMMARY_TONE[index])}>{value}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <section className="rounded-xl border border-[#eceef1] px-4 py-3.5">
                <h4 className="text-[13.5px] font-bold text-gray-900">{t('mk_visitsPerPlace')}</h4>
                <p className="mt-0.5 text-[11.5px] text-gray-500">{t('mk_visitsPerPlaceSub')}</p>
                {bars(freqRows, FREQ_BAR)}
              </section>
              <section className="rounded-xl border border-[#eceef1] px-4 py-3.5">
                <h4 className="text-[13.5px] font-bold text-gray-900">{t('mk_offerStatusTitle')}</h4>
                <p className="mt-0.5 text-[11.5px] text-gray-500">
                  {fill(t('mk_offerLine'), { a: formatNum(stats.offered), b: formatNum(Math.max(0, stats.unique - stats.offered)) })}
                </p>
                {bars(offerRows, OFFER_BAR)}
              </section>
            </div>

            {groupTable(t('mk_categoryWise'), t('common_category'), byCategory, categoryLabel)}
            {groupTable(t('mk_staffSummary'), t('mk_reference'), byStaff, employeeName)}

            <section>
              <h4 className="mb-2 text-[13.5px] font-bold text-gray-900">{t('mk_leadEntries')}</h4>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1060px] border-collapse text-[12.5px]">
                  <thead>
                    <tr>
                      <th className={headCell}>#</th>
                      {entryHeaders.map((h, index) => <th key={h} className={cn(headCell, index === OFFERS_COL && 'text-right')}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((v, row) => (
                      <tr key={v.id}>
                        <td className={cn(bodyCell, 'text-gray-500')}>{formatNum(row + 1)}</td>
                        {entryCells(v).map((cell, index) => (
                          <td
                            key={index}
                            className={cn(
                              bodyCell,
                              NOWRAP_COLS.includes(index) && 'whitespace-nowrap',
                              index === OFFERS_COL && 'text-right',
                              index === NOTE_COL && 'text-gray-600',
                            )}
                          >
                            {cell || '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {rows.length === 0 && <tr><td colSpan={entryHeaders.length + 1} className="px-2.5 py-[22px] text-center text-gray-500">{t('mk_noReportRows')}</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          <div className="-mx-6 mt-4 flex flex-wrap gap-2.5 border-t border-[#eef0f3] px-6 pt-3.5">
            <button type="button" onClick={() => setStep('form')} className="btn-secondary h-[42px] px-[18px]"><ArrowLeft size={15} /> {t('mk_back')}</button>
            <span className="flex-1" />
            <button type="button" onClick={downloadExcel} className="btn-secondary h-[42px] px-[18px]"><FileXls size={16} /> {t('mk_downloadExcel')}</button>
            <button type="button" onClick={downloadPdf} className="btn-primary h-[42px] px-[18px]"><FilePdf size={16} /> {t('mk_downloadPdf')}</button>
          </div>
        </div>
      )}
    </Modal>
  )
}
