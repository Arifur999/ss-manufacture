import { useEffect, useState } from 'react'
import { PencilSimpleIcon as Edit } from '@phosphor-icons/react'
import Modal from '../../../components/Modal'
import { useLang } from '../../../context/LanguageContext'
import { clampOfferLimit, type LeadNumber, type LeadStatus, type LeadVisit } from '../../../lib/leadBook'
import { cn } from '../../../lib/utils'
import { getLeadNumber, type LeadNumberDetail } from '../../../services/lead.services'
import { CategoryPill, StatusPill } from './LeadPills'
import { STATUS_BOX, fill, formatPhone, useLeadWords } from './leadWords'

const heading = 'text-[11.5px] font-bold uppercase tracking-[0.04em] text-gray-600'
const HEAD_KEY: Record<LeadStatus, string> = { new: 'new', offered: 'offered', converted: 'customer', stopped: 'stopped' }

/**
 * Everything about one lead: the visit, what has happened to its number,
 * every visit and offer SMS, and - once it became a customer - the invoices.
 */
export default function LeadViewModal({ visit, visitNo, status, number, limit, onClose, onEdit }: {
  visit: LeadVisit | null
  visitNo: number
  status: LeadStatus
  number: Partial<LeadNumber> | undefined
  limit: number
  onClose: () => void
  onEdit: (visit: LeadVisit) => void
}) {
  const { formatCurr } = useLang()
  const { t, formatNum, formatDay, categoryLabel, statusLabel, visitLabel } = useLeadWords()
  const [detail, setDetail] = useState<LeadNumberDetail | null>(null)

  useEffect(() => {
    setDetail(null)
    if (!visit) return
    let stale = false
    getLeadNumber(visit.phone)
      .then(found => { if (!stale) setDetail(found) })
      .catch(() => { if (!stale) setDetail(null) })
    return () => { stale = true }
  }, [visit])

  if (!visit) return null

  const offers = detail?.offers ?? []
  const visits = detail?.visits ?? [visit]
  const lastOffer = offers[offers.length - 1]
  const offerCount = Number(number?.offer_count || 0)
  const offersTotal = Number(number?.offers_total || 0)
  // New again after Resume offers: its earlier offers are listed below, so it does not read "no offer yet".
  const resumed = status === 'new' && offersTotal > 0
  const statusLine = (() => {
    switch (status) {
      case 'offered':
        return fill(t('mk_stLine_offered'), {
          n: formatNum(offerCount),
          d: lastOffer?.sent_at ? formatDay(lastOffer.sent_at) : formatDay(number?.last_offer_at),
          c: lastOffer?.name || t('mk_untitled'),
          left: formatNum(Math.max(0, clampOfferLimit(limit) - offerCount)),
        })
      case 'converted':
        return fill(t(offersTotal === 0 ? 'mk_stLine_customer0' : offersTotal === 1 ? 'mk_stLine_customer1' : 'mk_stLine_customer'), {
          d: formatDay(number?.converted_at),
          n: formatNum(offersTotal),
        })
      case 'stopped':
        return fill(t('mk_stLine_stopped'), { n: formatNum(Number(number?.offers_total || offerCount)) })
      default:
        return resumed ? fill(t('mk_stLine_resumed'), { n: formatNum(offersTotal) }) : t('mk_stLine_new')
    }
  })()

  const facts: [string, string][] = [
    [t('mk_contactPerson'), visit.name],
    [t('employee_designation'), visit.designation],
    [t('common_phone'), formatPhone(visit.phone)],
    [t('mk_areaAddress'), visit.address],
    [t('common_date'), formatDay(visit.date)],
    [t('mk_reference'), visit.employee_name],
  ]

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={visit.organization || visit.name || formatPhone(visit.phone)}
      width="max-w-[600px]"
      closeLabel={t('common_close')}
      above={(
        <>
          {visit.category && <CategoryPill category={visit.category}>{categoryLabel(visit.category)}</CategoryPill>}
          <span className={cn('inline-block whitespace-nowrap rounded-full px-2.5 py-[3px] text-xs font-semibold', visitNo > 1 ? 'bg-amber-50 text-amber-700' : 'bg-green-50 text-green-700')}>
            {visitLabel(visitNo)}
          </span>
          <StatusPill status={status}>{statusLabel(status, number)}</StatusPill>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-x-[18px] gap-y-3.5">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-[11.5px] text-gray-500">{label}</dt>
              <dd className="mt-0.5 break-words text-sm font-semibold text-gray-900">{value || '-'}</dd>
            </div>
          ))}
        </dl>

        <div className={cn('rounded-[10px] px-3.5 py-3 text-[13.5px] leading-[1.55]', STATUS_BOX[status])}>
          <b>{t(resumed ? 'mk_stHead_resumed' : `mk_stHead_${HEAD_KEY[status]}`)}</b>{' '}
          {statusLine}
          {status === 'converted' && number?.invoice_no && (
            <> {fill(t('mk_saleLine'), { inv: number.invoice_no, tk: formatCurr(Number(number.sale_amount || 0)) })}</>
          )}
        </div>

        <div>
          <div className={heading}>{t('mk_note')}</div>
          <p className={cn('mt-1.5 whitespace-pre-wrap rounded-[10px] border border-[#eef0f3] bg-gray-50 px-3.5 py-3 text-sm leading-relaxed', visit.notes ? 'text-gray-900' : 'text-gray-400')}>
            {visit.notes || t('mk_noNote')}
          </p>
        </div>

        <section>
          <div className={heading}>{t('mk_visitHistory')} ({formatNum(visits.length)})</div>
          <ul>
            {visits.map(item => (
              <li key={item.id} className="flex justify-between gap-2.5 border-b border-[#f1f2f4] py-[9px] text-[13px]">
                <span className={cn('text-gray-900', item.id === visit.id && 'font-bold')}>{formatDay(item.date)}</span>
                <span className="flex-1 truncate px-3 text-gray-600">{item.notes || ''}</span>
                <span className="whitespace-nowrap text-gray-600">{item.employee_name || '-'}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <div className={heading}>{t('mk_offerHistory')} ({formatNum(offers.length)})</div>
          {offers.length === 0 ? (
            <p className="py-2 text-[13px] text-gray-400">{t('mk_noOffersYet')}</p>
          ) : (
            <ul>
              {offers.map((offer, index) => (
                <li key={`${offer.campaign_id}-${index}`} className="flex justify-between gap-2.5 border-b border-[#f1f2f4] py-2 text-[13px]">
                  <span className="text-gray-900">{formatDay(offer.sent_at)}</span>
                  <span className="truncate text-right text-gray-600">{offer.name || t('mk_untitled')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {(detail?.sales.length ?? 0) > 0 && (
          <section>
            <div className={heading}>{t('mk_invoices')}</div>
            <ul>
              {detail!.sales.map(sale => (
                <li key={sale.id} className="flex justify-between gap-2.5 border-b border-[#f1f2f4] py-2 text-[13px]">
                  <span className="font-semibold text-gray-900">{sale.invoice_no}</span>
                  <span className="text-gray-600">{formatDay(sale.date)}</span>
                  <span className="font-semibold text-gray-900">{formatCurr(Number(sale.net_amount || 0))}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className="btn-secondary h-[42px] flex-1 justify-center">{t('common_close')}</button>
          <button type="button" onClick={() => onEdit(visit)} className="btn-primary h-[42px] flex-1 justify-center"><Edit size={15} /> {t('mk_edit')}</button>
        </div>
      </div>
    </Modal>
  )
}
