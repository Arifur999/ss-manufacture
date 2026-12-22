import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import Modal from '../../../components/Modal'
import { OFFER_LIMIT_OPTIONS, leadStatus, type LeadNumber } from '../../../lib/leadBook'
import { setOfferLimit } from '../../../services/lead.services'
import { fill, useLeadWords } from './leadWords'

/**
 * How many offer SMS a lead may get without buying before campaigns skip it.
 *
 * Status is worked out from the count and this limit, so changing it moves
 * every number at once; the preview says how many end up stopped.
 */
export default function OfferLimitModal({ isOpen, onClose, limit, numbers, onSaved }: {
  isOpen: boolean
  onClose: () => void
  limit: number
  numbers: readonly LeadNumber[]
  onSaved: (limit: number) => void
}) {
  const { t, formatNum } = useLeadWords()
  const [choice, setChoice] = useState(limit)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (isOpen) setChoice(limit)
  }, [isOpen, limit])

  const stoppedThen = useMemo(
    () => numbers.filter(number => leadStatus(number, choice) === 'stopped').length,
    [numbers, choice],
  )

  async function save() {
    setSaving(true)
    try {
      const saved = await setOfferLimit(choice)
      toast.success(fill(t('mk_limSaved'), { n: formatNum(saved.offer_limit) }))
      onSaved(saved.offer_limit)
      onClose()
    } catch (error: any) {
      toast.error(error?.message || t('common_error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('mk_offerRules')} width="max-w-[440px]" closeLabel={t('common_close')}>
      <div className="flex flex-col gap-3.5">
        <p className="text-[13.5px] leading-[1.55] text-gray-600">{t('mk_offerRulesSub')}</p>
        <div className="flex flex-col gap-[7px]">
          <label className="text-[12.5px] font-medium text-gray-800" htmlFor="lead-offer-limit">{t('mk_stopAfter')}</label>
          <select id="lead-offer-limit" className="input h-10 cursor-pointer rounded-[10px] px-3.5 py-0" value={choice} onChange={e => setChoice(Number(e.target.value))}>
            {OFFER_LIMIT_OPTIONS.map(option => (
              <option key={option} value={option}>{fill(t('mk_limOpt'), { n: formatNum(option) })}</option>
            ))}
          </select>
        </div>
        <p className="rounded-[10px] bg-red-50 px-3 py-2.5 text-[13px] leading-normal text-red-800">
          {fill(t('mk_limPreview'), { n: formatNum(choice), m: formatNum(stoppedThen) })}
        </p>
        <button type="button" onClick={save} disabled={saving} className="btn-primary h-11 w-full justify-center">
          {saving ? t('common_saving') : t('mk_saveRule')}
        </button>
      </div>
    </Modal>
  )
}
