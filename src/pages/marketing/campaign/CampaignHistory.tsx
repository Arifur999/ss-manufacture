import { CircleNotchIcon as Spinner, EyeIcon as Eye, XCircleIcon as XCircle } from '@phosphor-icons/react'
import type { Campaign, CampaignStatus } from '../../../services/campaign.services'
import { cn } from '../../../lib/utils'
import { fill, useLeadWords } from '../leads/leadWords'

/** As drawn: a schedule is an amber pill, every other state plain coloured text. */
const STATUS_STYLE: Record<CampaignStatus, string> = {
  completed: 'text-gray-900',
  scheduled: 'rounded-full bg-amber-100 px-2.5 py-[3px] text-amber-700',
  sending: 'text-blue-600',
  failed: 'text-red-600',
  cancelled: 'text-gray-500',
}

const STATUS_KEY: Record<CampaignStatus, string> = {
  completed: 'mk_stCompleted',
  scheduled: 'mk_stScheduled',
  sending: 'mk_stSending',
  failed: 'mk_stFailed',
  cancelled: 'mk_stCancelled',
}

/** A campaign's state, the way the history and its detail popup show it. */
export function CampaignStatusLabel({ status }: { status: CampaignStatus }) {
  const { t } = useLeadWords()
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold', STATUS_STYLE[status])}>
      {status === 'sending' && <Spinner size={13} className="animate-spin" />}
      {t(STATUS_KEY[status])}
    </span>
  )
}

/** When a campaign went, or is due to go. */
function whenOf(campaign: Campaign) {
  return campaign.status === 'scheduled' ? campaign.scheduled_at : campaign.sent_at || campaign.created_at
}

/** The server's record of every campaign, with who bought after it. */
export default function CampaignHistory({ campaigns, loading, onOpen }: {
  campaigns: readonly Campaign[]
  loading: boolean
  onOpen: (id: string) => void
}) {
  const { t, formatNum, formatWhen } = useLeadWords()

  return (
    <div className="card overflow-hidden p-0">
      <div className="flex items-center justify-between gap-3 p-4">
        <h2 className="text-[15.5px] font-bold text-gray-900">{t('mk_campaignHistory')}</h2>
        <span className="text-xs text-gray-600">{t('mk_last')} {formatNum(campaigns.length)} {t('mk_campaigns')}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-[13px]">
          <thead className="table-header">
            <tr>
              <th className="px-4 py-3 text-left">{t('mk_colDateTime')}</th>
              <th className="px-4 py-3 text-left">{t('mk_colCampaign')}</th>
              <th className="px-4 py-3 text-right">{t('mk_colRecipients')}</th>
              <th className="px-4 py-3 text-right">{t('mk_colSuccess')}</th>
              <th className="px-4 py-3 text-right">{t('mk_colFailed')}</th>
              <th className="px-4 py-3 text-left">{t('mk_colStatus')}</th>
              <th className="px-4 py-3 text-right">{t('mk_cdResult')}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {campaigns.map(campaign => (
              <tr key={campaign.id} className="table-row">
                <td className="whitespace-nowrap px-4 py-3 text-gray-900">{formatWhen(whenOf(campaign)) || '-'}</td>
                <td className="px-4 py-3 font-semibold text-gray-900">{campaign.name || t('mk_untitled')}</td>
                <td className="px-4 py-3 text-right text-gray-900">{formatNum(campaign.recipient_count)}</td>
                <td className="px-4 py-3 text-right text-green-600">{campaign.status === 'scheduled' ? '-' : formatNum(campaign.success_count)}</td>
                <td className="px-4 py-3 text-right text-red-500">{campaign.status === 'scheduled' ? '-' : formatNum(campaign.failed_count)}</td>
                <td className="px-4 py-3"><CampaignStatusLabel status={campaign.status} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-green-600">
                  {campaign.bought > 0 ? fill(t('mk_boughtN'), { n: formatNum(campaign.bought) }) : '-'}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onOpen(campaign.id)}
                    aria-label={t('mk_view')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-100"
                  >
                    <Eye size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {!loading && campaigns.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-9 text-center text-gray-400">
                  <XCircle size={26} className="mx-auto mb-2.5" />
                  <span className="text-sm">{t('mk_noCampaigns')}</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
