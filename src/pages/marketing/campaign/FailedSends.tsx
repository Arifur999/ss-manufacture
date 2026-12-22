import { useMemo, useState } from 'react'
import { XCircleIcon as XCircle } from '@phosphor-icons/react'
import type { CampaignFailure } from '../../../services/campaign.services'
import { formatDate } from '../../../lib/utils'
import { fill, useLeadWords } from '../leads/leadWords'

// Five is enough to see a pattern without the panel pushing the page down;
// the rest are one click away.
const FAILED_PREVIEW = 5
const DISMISSED_FAILURES_KEY = 'marketing_failed_sms_seen_v1'

/**
 * Every batch the gateway refused, in the gateway's own words.
 *
 * Shown only when something failed, so a healthy account carries no alarming
 * empty panel. "Clear" is a watermark, not a delete: it hides everything up
 * to the newest failure seen, the server keeps the log, and a later failure
 * raises the panel again.
 */
export default function FailedSends({ failures }: { failures: readonly CampaignFailure[] }) {
  const { t, formatNum } = useLeadWords()
  const [showAll, setShowAll] = useState(false)
  const [dismissedAt, setDismissedAt] = useState(() => {
    try { return localStorage.getItem(DISMISSED_FAILURES_KEY) || '' } catch { return '' }
  })

  const shownAll = useMemo(
    () => (dismissedAt ? failures.filter(row => String(row.created_at) > dismissedAt) : [...failures]),
    [failures, dismissedAt],
  )
  if (shownAll.length === 0) return null
  const shown = showAll ? shownAll : shownAll.slice(0, FAILED_PREVIEW)

  function clear() {
    const newest = shownAll.reduce((latest, row) => (String(row.created_at) > latest ? String(row.created_at) : latest), '')
    if (!newest) return
    try { localStorage.setItem(DISMISSED_FAILURES_KEY, newest) } catch { /* private window */ }
    setDismissedAt(newest)
    setShowAll(false)
  }

  return (
    <div className="card border-l-4 border-brand-red p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
        <XCircle size={18} className="text-brand-red" />
        <h2 className="font-bold text-slate-900">{t('mk_rejectedSends')}</h2>
        <span className="text-xs font-semibold text-slate-500">{t('mk_rejectedNote')}</span>
        <button type="button" onClick={clear} className="btn-secondary ml-auto !px-3 !py-1.5 text-xs">{t('mk_clearSel')}</button>
      </div>
      <div className="divide-y divide-slate-100">
        {shown.map(row => (
          <div key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-800">
                {row.recipient_count === 1 ? t('mk_recipients1') : fill(t('mk_recipientsN'), { n: formatNum(row.recipient_count) })}
                <span className="ml-2 text-xs font-medium text-slate-400">{formatDate(row.created_at)}</span>
              </p>
              {/* What the gateway said, word for word. */}
              <p className="mt-0.5 break-words font-mono text-xs text-brand-red">{row.response || t('mk_gatewaySilent')}</p>
            </div>
            <span className="shrink-0 text-xs font-semibold text-slate-400">{fill(t('mk_creditsUsedN'), { n: formatNum(row.credits_used) })}</span>
          </div>
        ))}
      </div>
      {shownAll.length > FAILED_PREVIEW && (
        <button
          type="button"
          onClick={() => setShowAll(value => !value)}
          className="w-full border-t border-slate-100 py-2.5 text-center text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700"
        >
          {showAll ? t('mk_showLess') : fill(t('mk_showMoreN'), { n: formatNum(shownAll.length - FAILED_PREVIEW) })}
        </button>
      )}
    </div>
  )
}
