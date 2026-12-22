import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import Modal from '../../../components/Modal'
import { useLang } from '../../../context/LanguageContext'
import { cancelCampaign, getCampaign, type CampaignDetail, type CampaignLead } from '../../../services/campaign.services'
import { cn } from '../../../lib/utils'
import { StatusPill } from '../leads/LeadPills'
import { fill, formatPhone, useLeadWords } from '../leads/leadWords'
import { CampaignStatusLabel } from './CampaignHistory'

/**
 * One campaign: what was said, how many it reached, and which leads bought
 * afterwards. Only leads are listed - theirs is the buying that is tracked.
 */
export default function CampaignDetailModal({ campaignId, onClose, onChanged }: {
  campaignId: string | null
  onClose: () => void
  onChanged: () => void
}) {
  const { formatCurr } = useLang()
  const { t, formatNum, formatWhen, statusLabel } = useLeadWords()
  const [detail, setDetail] = useState<CampaignDetail | null>(null)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    setDetail(null)
    if (!campaignId) return
    let stale = false
    getCampaign(campaignId)
      .then(found => { if (!stale) setDetail(found) })
      .catch(error => {
        if (stale) return
        toast.error(error?.message || t('common_error'))
        onClose()
      })
    return () => { stale = true }
  }, [campaignId, onClose, t])

  async function cancel() {
    if (!detail) return
    setCancelling(true)
    try {
      await cancelCampaign(detail.id)
      toast.success(t('mk_scheduleCancelled'))
      onChanged()
      onClose()
    } catch (error: any) {
      toast.error(error?.message || t('common_error'))
    } finally {
      setCancelling(false)
    }
  }

  if (!campaignId) return null

  const figures: [string, number, string][] = detail ? [
    [t('mk_colRecipients'), detail.recipient_count, 'text-gray-900'],
    [t('mk_colSuccess'), detail.success_count, 'text-green-600'],
    [t('mk_colFailed'), detail.failed_count, 'text-red-500'],
    [t('mk_cdLeads'), detail.leads.length, 'text-blue-700'],
    [t('mk_cdBought'), detail.bought, 'text-green-600'],
  ] : []

  const DELIVERY: Record<CampaignLead['delivery'], [string, string]> = {
    sent: [t('mk_delivered'), 'text-green-600'],
    failed: [t('mk_stFailed'), 'text-red-600'],
    pending: [t('mk_stScheduled'), 'text-amber-700'],
    skipped: [t('mk_skippedBought'), 'text-gray-500'],
  }
  const sentAt = detail ? (detail.status === 'scheduled' ? detail.scheduled_at : detail.sent_at || detail.created_at) : null

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={detail?.name || t('mk_campaignDetail')}
      subtitle={detail && <span className="inline-flex flex-wrap items-center gap-1">{formatWhen(sentAt)} · <CampaignStatusLabel status={detail.status} /></span>}
      width="max-w-[760px]"
      closeLabel={t('common_close')}
    >
      {!detail ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-7 w-7 animate-spin rounded-full border-4 border-slate-300 border-t-slate-800" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {figures.map(([label, value, tone]) => (
              <div key={label} className="rounded-[10px] border border-[#eceef1] px-3.5 py-3">
                <div className="text-[11.5px] text-gray-500">{label}</div>
                <div className={cn('mt-0.5 text-[19px] font-bold', tone)}>{formatNum(value)}</div>
              </div>
            ))}
          </div>

          {detail.bought > 0 && (
            <p className="rounded-[10px] bg-green-50 px-3 py-2.5 text-[13.5px] text-green-800">
              {fill(t('mk_cdSalesLine'), { n: formatNum(detail.bought), tk: formatCurr(detail.sales) })}
            </p>
          )}

          {detail.status === 'scheduled' && detail.scheduled_at && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <span>{fill(t('mk_scheduledFor'), { t: formatWhen(detail.scheduled_at) })}</span>
              <button type="button" onClick={cancel} disabled={cancelling} className="btn-secondary !py-1.5 text-xs">{t('mk_cancelSchedule')}</button>
            </div>
          )}

          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-[0.04em] text-gray-600">{t('mk_messageSent')}</div>
            <div className="mt-1.5 whitespace-pre-wrap rounded-xl bg-gray-100 px-3.5 py-3 text-sm leading-[1.55] text-gray-900">{detail.message}</div>
          </div>

          <section>
            <h3 className="mb-2 text-[13.5px] font-bold text-gray-900">{t('mk_leadsInCampaign')}</h3>
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-[12.5px]">
                <thead className="sticky top-0">
                  <tr className="bg-gray-100 text-[11px] font-bold uppercase tracking-[0.03em] text-gray-700">
                    <th className="whitespace-nowrap border-b border-gray-200 px-2.5 py-2 text-left">{t('mk_contactPerson')}</th>
                    <th className="whitespace-nowrap border-b border-gray-200 px-2.5 py-2 text-left">{t('common_phone')}</th>
                    <th className="whitespace-nowrap border-b border-gray-200 px-2.5 py-2 text-left">{t('mk_cdDelivery')}</th>
                    <th className="whitespace-nowrap border-b border-gray-200 px-2.5 py-2 text-left">{t('mk_leadStatus')}</th>
                    <th className="whitespace-nowrap border-b border-gray-200 px-2.5 py-2 text-right">{t('mk_cdResult')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.leads.map(lead => (
                    <tr key={lead.phone} className="align-top">
                      <td className="border-b border-[#f1f2f4] px-2.5 py-2 font-semibold text-gray-900">{lead.name || '-'}</td>
                      <td className="whitespace-nowrap border-b border-[#f1f2f4] px-2.5 py-2 text-gray-900">{formatPhone(lead.phone)}</td>
                      <td className={cn('border-b border-[#f1f2f4] px-2.5 py-2', DELIVERY[lead.delivery][1])}>{DELIVERY[lead.delivery][0]}</td>
                      <td className="border-b border-[#f1f2f4] px-2.5 py-2">
                        <StatusPill status={lead.status}>{statusLabel(lead.status, { offer_count: lead.offers })}</StatusPill>
                      </td>
                      <td className="border-b border-[#f1f2f4] px-2.5 py-2 text-right font-semibold text-green-600">
                        {lead.bought ? (lead.sale_amount ? formatCurr(lead.sale_amount) : t('mk_boughtShort')) : ''}
                      </td>
                    </tr>
                  ))}
                  {detail.leads.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-2.5 py-[18px] text-center text-gray-500">{t('mk_cdNoLeads')}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-gray-500">{t('mk_cdOthersNote')}</p>
          </section>
        </div>
      )}
    </Modal>
  )
}
