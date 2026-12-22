import { useEffect, useState } from 'react'
import { ClockIcon as Clock, PaperPlaneTiltIcon as Send } from '@phosphor-icons/react'
import Modal from '../../../components/Modal'
import { campaignCredits, personalize, type RecipientKind } from '../../../lib/leadBook'
import { segmentsFor } from '../../../lib/smsTemplates'
import { cn } from '../../../lib/utils'
import { fill, useLeadWords } from '../leads/leadWords'

export type MergedRecipient = { phone: string; name: string; kinds: RecipientKind[] }

const pad = (n: number) => String(n).padStart(2, '0')
/** A Date as the value a datetime-local input takes, on the local clock. */
function localInput(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * The last look before credits are spent: who, how much, what the first
 * person will read, and whether it goes now or at a set time.
 */
export default function ConfirmSendModal({ isOpen, onClose, recipients, message, balance, sending, onSend }: {
  isOpen: boolean
  onClose: () => void
  recipients: readonly MergedRecipient[]
  message: string
  balance: number | null
  sending: boolean
  onSend: (scheduledAt: string | null) => void
}) {
  const { t, formatNum } = useLeadWords()
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [at, setAt] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setWhen('now')
    setAt(localInput(new Date(Date.now() + 60 * 60 * 1000)))
    setError('')
  }, [isOpen])

  const credits = campaignCredits(message, recipients)
  const first = recipients.find(r => r.name) ?? recipients[0]
  const preview = personalize(message, first?.name)
  const perPerson = segmentsFor(preview)
  const leadCount = recipients.filter(r => r.kinds.includes('lead')).length
  const short = balance !== null && credits > balance

  function confirm() {
    if (short) return setError(fill(t('mk_errBalance'), { n: formatNum(credits) }))
    if (when === 'later') {
      const time = new Date(at)
      if (!at || Number.isNaN(time.getTime()) || time.getTime() <= Date.now()) return setError(t('mk_errSchedule'))
      return onSend(time.toISOString())
    }
    onSend(null)
  }

  const facts: { label: string; value: string; tone: string }[] = [
    { label: t('mk_cfRecipients'), value: formatNum(recipients.length), tone: 'text-gray-900' },
    { label: t('mk_cfPerPerson'), value: `${formatNum(perPerson)} SMS`, tone: 'text-gray-900' },
    { label: t('mk_cfCost'), value: `${formatNum(credits)} ${t('mk_credits')}`, tone: 'text-amber-700' },
    {
      label: t('mk_cfBalanceAfter'),
      value: balance === null ? '-' : `${formatNum(balance - credits)} ${t('mk_credits')}`,
      tone: short ? 'text-red-600' : 'text-green-600',
    },
  ]
  const heading = 'text-[11.5px] font-bold uppercase tracking-[0.04em] text-gray-600'

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('mk_confirmSend')} width="max-w-[560px]" closeLabel={t('common_close')}>
      <div className="flex flex-col gap-3.5">
        <dl className="grid grid-cols-2 gap-2.5">
          {facts.map(fact => (
            <div key={fact.label} className="rounded-[10px] border border-[#eceef1] px-3.5 py-3">
              <dt className="text-[11.5px] text-gray-500">{fact.label}</dt>
              <dd className={cn('mt-0.5 text-[19px] font-bold', fact.tone)}>{fact.value}</dd>
            </div>
          ))}
        </dl>

        {leadCount > 0 && (
          <p className="rounded-[10px] bg-blue-50 px-3 py-2.5 text-[13px] leading-normal text-blue-700">
            {leadCount === 1 ? t('mk_cfLeadLine1') : fill(t('mk_cfLeadLine'), { n: formatNum(leadCount) })}
          </p>
        )}

        <div>
          <div className={heading}>{fill(t('mk_cfPreviewFor'), { name: first?.name || first?.phone || '-' })}</div>
          <div className="mt-1.5 whitespace-pre-wrap rounded-xl bg-gray-100 px-3.5 py-3 text-sm leading-[1.55] text-gray-900">{preview}</div>
        </div>

        <fieldset>
          <legend className={heading}>{t('mk_whenToSend')}</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(['now', 'later'] as const).map(option => (
              <label
                key={option}
                className={cn(
                  'inline-flex h-[42px] cursor-pointer items-center justify-center gap-2 rounded-[10px] text-[13.5px] font-semibold',
                  when === option ? 'border-2 border-gray-900 bg-gray-900 text-white' : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50',
                )}
              >
                <input type="radio" name="campaign-when" className="sr-only" checked={when === option} onChange={() => { setWhen(option); setError('') }} />
                {option === 'now' ? <Send size={15} /> : <Clock size={15} />}
                {option === 'now' ? t('mk_sendNow') : t('mk_scheduleLater')}
              </label>
            ))}
          </div>
          {when === 'later' && (
            <div className="mt-2.5 flex flex-col gap-[7px]">
              <label className="text-[12.5px] font-medium text-gray-800" htmlFor="campaign-send-at">{t('mk_sendAt')}</label>
              <input
                id="campaign-send-at"
                type="datetime-local"
                className="input h-10 rounded-[10px] px-3.5 py-0"
                min={localInput(new Date())}
                value={at}
                onChange={e => { setAt(e.target.value); setError('') }}
              />
            </div>
          )}
        </fieldset>

        {(error || short) && (
          <p role="alert" className="rounded-[10px] bg-red-50 px-3 py-[9px] text-[13px] text-red-700">{error || fill(t('mk_errBalance'), { n: formatNum(credits) })}</p>
        )}

        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className="btn-secondary h-11 flex-1 justify-center">{t('common_cancel')}</button>
          <button type="button" onClick={confirm} disabled={sending || short || recipients.length === 0} className="btn-primary h-11 flex-1 justify-center">
            {when === 'now' ? fill(t('mk_confirmSendBtn'), { n: formatNum(recipients.length) }) : t('mk_confirmSchedule')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
