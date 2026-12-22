import { useCallback } from 'react'
import { useLang } from '../../../context/LanguageContext'
import { LEAD_CATEGORIES, clampOfferLimit, dayOf, type LeadNumber, type LeadStatus } from '../../../lib/leadBook'

/** Fills {name}-style blanks in a translated string. */
export function fill(text: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((out, [key, value]) => out.split(`{${key}}`).join(String(value)), text)
}

/** 01712345678 as 01712-345678, the way the design shows numbers. */
export function formatPhone(phone: string): string {
  return phone && phone.length === 11 ? `${phone.slice(0, 5)}-${phone.slice(5)}` : phone
}

/** A moment the way the design writes it: 15/11/2026 10:30 AM, in local time. */
export function whenText(value: string | Date | null | undefined): string {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  const two = (n: number) => String(n).padStart(2, '0')
  const hour = d.getHours() % 12 || 12
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${hour}:${two(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'

/** The boxed status line in the View popup. */
export const STATUS_BOX: Record<LeadStatus, string> = {
  new: 'bg-slate-50 text-slate-700 border-slate-200',
  offered: 'bg-blue-50 text-blue-800 border-blue-100',
  converted: 'bg-green-50 text-green-800 border-green-100',
  stopped: 'bg-red-50 text-red-800 border-red-100',
}

/**
 * The words the lead pages share: category and status labels, a lead's date,
 * how long ago a visit was. One place, so the list, the popups and the report
 * never call the same thing two names.
 */
export function useLeadWords() {
  const { t, formatNum, formatDateShort, lang } = useLang()

  /** A YYYY-MM-DD day (or the API's midnight-UTC date) on the local calendar. */
  const formatDay = useCallback((value: string | null | undefined) => {
    const day = dayOf(value)
    if (!day) return ''
    const [y, m, d] = day.split('-').map(Number)
    return formatDateShort(new Date(y, m - 1, d))
  }, [formatDateShort])

  const categoryLabel = useCallback((key: string) => {
    if (!key) return ''
    return (LEAD_CATEGORIES as readonly string[]).includes(key) ? t(`mk_cat_${key}`) : key
  }, [t])

  const statusLabel = useCallback((status: LeadStatus, number: Partial<LeadNumber> | null | undefined) => {
    if (status === 'offered') return fill(t('mk_st_offeredN'), { n: formatNum(Number(number?.offer_count || 0)) })
    if (status === 'converted') return t('mk_st_customer')
    return t(`mk_st_${status}`)
  }, [t, formatNum])

  /** The small line under the status: since when, how many offers, how many left. */
  const statusNote = useCallback((status: LeadStatus, number: Partial<LeadNumber> | null | undefined, limit: number) => {
    const offers = Number(number?.offer_count || 0)
    if (status === 'converted') return number?.converted_at ? fill(t('mk_sinceDate'), { d: formatDay(number.converted_at) }) : ''
    if (status === 'stopped') return fill(t('mk_offersNoBuy'), { n: formatNum(Number(number?.offers_total || offers)) })
    if (status === 'offered') return fill(t('mk_leftBeforeStop'), { n: formatNum(Math.max(0, clampOfferLimit(limit) - offers)) })
    // Resumed: new again, but not "no offer yet".
    const before = Number(number?.offers_total || 0)
    return before > 0 ? fill(t('mk_resumedNote'), { n: formatNum(before) }) : t('mk_noOfferYet')
  }, [t, formatNum, formatDay])

  /** "today", "yesterday", "5 days ago" for a YYYY-MM-DD day. */
  const agoOf = useCallback((value: string | null | undefined, today: string) => {
    const day = dayOf(value)
    if (!day) return ''
    const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000)
    if (days <= 0) return t('mk_agoToday')
    if (days === 1) return t('mk_agoYesterday')
    return fill(t('mk_agoDays'), { n: formatNum(days) })
  }, [t, formatNum])

  const visitLabel = useCallback((visitNo: number) => (
    visitNo > 1 ? fill(t('mk_visitN'), { n: formatNum(visitNo) }) : t('mk_visitNew')
  ), [t, formatNum])

  /** whenText, in Bangla digits for Bangla. */
  const formatWhen = useCallback((value: string | Date | null | undefined) => {
    const text = whenText(value)
    return lang === 'bn' ? text.replace(/[0-9]/g, d => BN_DIGITS[Number(d)]) : text
  }, [lang])

  return { t, lang, formatNum, formatDay, formatWhen, categoryLabel, statusLabel, statusNote, agoOf, visitLabel }
}
