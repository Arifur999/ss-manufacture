import { useEffect, useId, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { ClockIcon as Clock, WarningCircleIcon as AlertCircle } from '@phosphor-icons/react'
import Modal from '../../../components/Modal'
import { normalizeBdPhone } from '../../../lib/bdPhone'
import { cn } from '../../../lib/utils'
import { dayOf, type LeadVisit } from '../../../lib/leadBook'
import {
  createLead, getLeadNumber, updateLead,
  type LeadBook, type LeadNumberDetail, type LeadPayload,
} from '../../../services/lead.services'
import { fill, formatPhone, useLeadWords } from './leadWords'

export type LeadEmployee = { id: string; name: string; is_active?: boolean | null; designation?: string | null }

/** The category select's value for "type a new one". */
const NEW_CATEGORY = '__new'

type Form = {
  date: string
  category: string
  organization: string
  designation: string
  name: string
  phone: string
  address: string
  employee_id: string
  notes: string
}

function emptyForm(today: string, keep?: Partial<Form>): Form {
  return {
    date: keep?.date ?? today,
    category: keep?.category ?? '',
    organization: '',
    designation: '',
    name: '',
    phone: '',
    address: '',
    employee_id: keep?.employee_id ?? '',
    notes: '',
  }
}

function formOf(visit: LeadVisit): Form {
  return {
    date: dayOf(visit.date),
    category: visit.category || '',
    organization: visit.organization || '',
    designation: visit.designation || '',
    name: visit.name || '',
    phone: visit.phone || '',
    address: visit.address || '',
    employee_id: visit.employee_id || '',
    notes: visit.notes || '',
  }
}

/**
 * Add a lead (one visit) or edit one.
 *
 * As the number is typed it is looked up: a customer's number cannot be a
 * lead, and a number already visited opens the repeat popup - when it was
 * last seen, by whom, how many visits - so the new entry becomes the next
 * visit of the same place rather than a stranger.
 */
export default function LeadFormModal({ isOpen, onClose, editing, employees, categories, me, today, onSaved }: {
  isOpen: boolean
  onClose: () => void
  editing: LeadVisit | null
  employees: readonly LeadEmployee[]
  categories: readonly string[]
  me: LeadBook['me']
  today: string
  onSaved: () => void
}) {
  const { t, formatNum, formatDay, categoryLabel, agoOf } = useLeadWords()
  const [form, setForm] = useState<Form>(() => emptyForm(today))
  const [typingCategory, setTypingCategory] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [lookup, setLookup] = useState<LeadNumberDetail | null>(null)
  const [repeatOpen, setRepeatOpen] = useState(false)
  // The number the repeat popup last opened by itself for, so it opens once per number.
  const repeatShownFor = useRef('')

  const staffEmployee = me.manager ? null : me.employee
  const blockedStaff = !me.manager && !me.employee

  useEffect(() => {
    if (!isOpen) return
    setForm(editing ? formOf(editing) : emptyForm(today, { employee_id: staffEmployee?.id ?? '' }))
    setTypingCategory(false)
    setNewCategory('')
    setError('')
    setLookup(null)
    setRepeatOpen(false)
    repeatShownFor.current = ''
  }, [isOpen, editing, today, staffEmployee?.id])

  const phone = normalizeBdPhone(form.phone)
  const unchangedPhone = Boolean(editing && phone === editing.phone)

  // Look the number up once it is a whole mobile number.
  useEffect(() => {
    if (!isOpen || !phone || unchangedPhone) {
      setLookup(null)
      return
    }
    let stale = false
    const timer = window.setTimeout(() => {
      getLeadNumber(phone)
        .then(found => { if (!stale) setLookup(found) })
        .catch(() => { if (!stale) setLookup(null) })
    }, 250)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [isOpen, phone, unchangedPhone])

  const customer = lookup?.phone === phone ? lookup.customer : null
  const pastVisits = useMemo(
    () => (!editing && lookup?.phone === phone && !lookup.customer ? lookup.visits : []),
    [editing, lookup, phone],
  )
  const lastVisit = pastVisits[pastVisits.length - 1]

  useEffect(() => {
    if (lastVisit && repeatShownFor.current !== phone) {
      repeatShownFor.current = phone
      setRepeatOpen(true)
    }
  }, [lastVisit, phone])

  const employeeOptions = useMemo(() => {
    const list = [...employees]
    // A visit can name someone no longer on the list; keep them choosable on edit.
    if (editing?.employee_id && !list.some(e => e.id === editing.employee_id)) {
      list.push({ id: editing.employee_id, name: editing.employee_name || '-', is_active: false })
    }
    return list.sort((a, b) => Number(Boolean(b.is_active)) - Number(Boolean(a.is_active)) || a.name.localeCompare(b.name))
  }, [employees, editing])

  const set = (field: keyof Form) => (value: string) => {
    setError('')
    setForm(current => ({ ...current, [field]: value }))
  }

  /** A typed category that is already an option, by key or by its label, takes the option. */
  function chosenCategory(): string {
    if (!typingCategory) return form.category
    const typed = newCategory.trim()
    const wanted = typed.toLowerCase()
    return categories.find(key => key.toLowerCase() === wanted || categoryLabel(key).toLowerCase() === wanted) ?? typed
  }

  function fillPrevious() {
    const source = [...pastVisits].reverse().find(visit => !visit.hidden)
    if (source) {
      setForm(current => ({
        ...current,
        category: source.category || current.category,
        organization: source.organization || '',
        designation: source.designation || '',
        name: source.name || '',
        address: source.address || '',
      }))
      setTypingCategory(false)
    }
    setRepeatOpen(false)
  }

  function validate(): string {
    if (blockedStaff) return t('mk_notLinked')
    if (typingCategory ? !newCategory.trim() : !form.category) return typingCategory ? t('mk_errCatNew') : t('mk_errCat')
    if (!phone) return t('mk_badPhone')
    if (customer) return fill(t('mk_errIsCustomer'), { name: customer.name })
    if (me.manager && !form.employee_id) return t('mk_errEmp')
    return ''
  }

  async function save(addAnother: boolean) {
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    const category = chosenCategory()
    const payload: LeadPayload = {
      date: form.date || undefined,
      category,
      organization: form.organization.trim(),
      designation: form.designation.trim(),
      name: form.name.trim(),
      phone,
      address: form.address.trim(),
      notes: form.notes.trim(),
      employee_id: form.employee_id || null,
    }
    setSaving(true)
    try {
      if (editing) {
        await updateLead(editing.id, payload)
        toast.success(t('mk_leadUpdated'))
      } else {
        await createLead(payload)
        toast.success(pastVisits.length ? t('mk_visitLogged') : t('mk_leadSaved'))
      }
      onSaved()
      if (addAnother && !editing) {
        // The next lead is usually from the same outing: same day, same kind of place, same person.
        setForm(emptyForm(today, { date: form.date, category, employee_id: form.employee_id }))
        setTypingCategory(false)
        setNewCategory('')
        setLookup(null)
        repeatShownFor.current = ''
      } else {
        onClose()
      }
    } catch (failure: any) {
      setError(failure?.message || t('common_error'))
    } finally {
      setSaving(false)
    }
  }

  const repeatTitleId = useId()
  const required = <span className="text-red-500"> *</span>
  const field = 'input h-10 rounded-[10px] px-3.5 py-0'
  const fieldBox = 'flex flex-col gap-[7px]'
  const labelText = 'text-[12.5px] font-medium text-gray-800'

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={editing ? t('mk_editLead') : t('mk_addLead')} width="max-w-[560px]" closeLabel={t('common_close')}>
        <div className="flex flex-col gap-3">
          {blockedStaff && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{t('mk_notLinked')}</p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-date">{t('common_date')}</label>
              <input id="lead-date" type="date" className={field} value={form.date} max={today} onChange={e => set('date')(e.target.value)} />
            </div>
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-category">{t('common_category')}{required}</label>
              <select
                id="lead-category"
                className={field}
                value={typingCategory ? NEW_CATEGORY : form.category}
                onChange={e => {
                  setError('')
                  if (e.target.value === NEW_CATEGORY) {
                    setTypingCategory(true)
                    return
                  }
                  setTypingCategory(false)
                  setNewCategory('')
                  set('category')(e.target.value)
                }}
              >
                <option value="">{t('mk_selectCategory')}</option>
                {categories.map(key => <option key={key} value={key}>{categoryLabel(key)}</option>)}
                <option value={NEW_CATEGORY}>{t('mk_newCategoryOpt')}</option>
              </select>
            </div>
          </div>

          {typingCategory && (
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-new-category">{t('mk_newCategory')}{required}</label>
              <input
                id="lead-new-category"
                className={field}
                maxLength={60}
                autoFocus
                placeholder={t('mk_newCategoryPh')}
                value={newCategory}
                onChange={e => { setError(''); setNewCategory(e.target.value) }}
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-organization">{t('mk_organization')}</label>
              <input id="lead-organization" className={field} maxLength={160} placeholder={t('mk_orgPh')} value={form.organization} onChange={e => set('organization')(e.target.value)} />
            </div>
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-designation">{t('employee_designation')}</label>
              <input id="lead-designation" className={field} maxLength={120} placeholder={t('mk_desigPh')} value={form.designation} onChange={e => set('designation')(e.target.value)} />
            </div>
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-name">{t('common_name')}</label>
              <input id="lead-name" className={field} maxLength={160} placeholder={t('mk_namePh')} value={form.name} onChange={e => set('name')(e.target.value)} />
            </div>
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-phone">{t('common_phone')}{required}</label>
              <input
                id="lead-phone"
                className={cn(field, customer && 'border-red-300 focus:ring-red-400')}
                inputMode="tel"
                maxLength={20}
                placeholder="01712345678"
                value={form.phone}
                onChange={e => set('phone')(e.target.value)}
              />
            </div>
          </div>

          {customer && (
            <p role="alert" className="flex items-start gap-2.5 rounded-[10px] border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-normal text-red-800">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              {fill(t('mk_errIsCustomer'), { name: customer.name })}
            </p>
          )}

          {lastVisit && (
            <div role="status" className="flex items-start gap-2.5 rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] leading-normal text-amber-800">
              <Clock size={16} className="mt-0.5 shrink-0" />
              <span className="flex-1">
                <b>{t('mk_repeatLead')}</b> ·{' '}
                {fill(t('mk_repeatLine'), {
                  date: formatDay(lastVisit.date),
                  ago: agoOf(lastVisit.date, today),
                  emp: lastVisit.employee_name || '-',
                  n: formatNum(pastVisits.length + 1),
                })}
              </span>
              <button type="button" onClick={() => setRepeatOpen(true)} className="whitespace-nowrap font-semibold underline">
                {t('mk_viewHistory')}
              </button>
            </div>
          )}

          <div className={fieldBox}>
            <label className={labelText} htmlFor="lead-address">{t('mk_areaAddress')}</label>
            <input id="lead-address" className={field} maxLength={255} placeholder={t('mk_addressPh')} value={form.address} onChange={e => set('address')(e.target.value)} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-employee">{t('mk_entryBy')}{required}</label>
              {staffEmployee ? (
                <input id="lead-employee" className={cn(field, 'bg-gray-50 text-gray-600')} value={staffEmployee.name} readOnly disabled />
              ) : (
                <select id="lead-employee" className={field} value={form.employee_id} onChange={e => set('employee_id')(e.target.value)} disabled={blockedStaff}>
                  <option value="">{t('mk_selectStaff')}</option>
                  {employeeOptions.map(employee => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}{employee.is_active === false ? ` (${t('mk_leftJob')})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className={fieldBox}>
              <label className={labelText} htmlFor="lead-notes">{t('mk_note')}</label>
              <input id="lead-notes" className={field} maxLength={1000} placeholder={t('mk_notePh')} value={form.notes} onChange={e => set('notes')(e.target.value)} />
            </div>
          </div>

          {error && <p role="alert" className="rounded-[10px] bg-red-50 px-3 py-[9px] text-[13px] text-red-700">{error}</p>}

          <p className="rounded-[10px] bg-blue-50 px-3 py-2.5 text-[13px] leading-normal text-blue-700">{t('mk_leadInfo')}</p>

          <div className="mt-1 flex gap-2.5">
            <button type="button" onClick={onClose} className="btn-secondary h-[42px] flex-1 justify-center px-3">{t('common_cancel')}</button>
            {!editing && (
              <button type="button" onClick={() => save(true)} disabled={saving || Boolean(customer) || blockedStaff} className="btn-secondary h-[42px] flex-1 justify-center px-3">
                {t('mk_saveAddAnother')}
              </button>
            )}
            <button type="button" onClick={() => save(false)} disabled={saving || Boolean(customer) || blockedStaff} className="btn-primary h-[42px] flex-1 justify-center px-3">
              {saving ? t('common_saving') : t('mk_saveLead')}
            </button>
          </div>
        </div>
      </Modal>

      {isOpen && repeatOpen && lastVisit && (
        // Over the lead form, not instead of it: the person typing comes back
        // to the same half-filled form either way.
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-5">
          <div className="absolute inset-0 bg-gray-900/45" onClick={() => setRepeatOpen(false)} />
          <div role="alertdialog" aria-modal="true" aria-labelledby={repeatTitleId} className="relative w-full max-w-[420px] overflow-hidden rounded-[14px] bg-white shadow-[0_24px_60px_rgba(0,0,0,0.35)]">
            <div className="flex items-start gap-3 px-5 pb-3.5 pt-[18px]">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <Clock size={19} />
              </span>
              <div className="min-w-0">
                <h3 id={repeatTitleId} className="text-base font-bold text-gray-900">{t('mk_alreadyLead')}</h3>
                <p className="mt-1 text-[13px] text-gray-600">
                  {[lastVisit.organization, lastVisit.name, formatPhone(lastVisit.phone)].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
            <dl className="mx-5 grid grid-cols-[auto_1fr] gap-x-3.5 gap-y-1.5 rounded-[10px] bg-gray-50 px-3.5 py-3 text-[13px]">
              <dt className="text-gray-500">{t('mk_lastVisit')}</dt>
              <dd className="font-bold text-gray-900">
                {formatDay(lastVisit.date)} <span className="font-medium text-amber-700">({agoOf(lastVisit.date, today)})</span>
              </dd>
              <dt className="text-gray-500">{t('mk_entryBy')}</dt>
              <dd className="font-semibold text-gray-900">{lastVisit.employee_name || '-'}</dd>
              <dt className="text-gray-500">{t('mk_totalVisits')}</dt>
              <dd className="font-semibold text-gray-900">{formatNum(pastVisits.length)}</dd>
            </dl>
            <div className="px-5 pt-3">
              <div className="text-[11.5px] font-bold uppercase tracking-[0.04em] text-gray-600">{t('mk_visitHistory')}</div>
              <ul className="max-h-[220px] overflow-y-auto">
                {pastVisits.map(visit => (
                  <li key={visit.id} className="flex justify-between gap-2.5 border-b border-[#f1f2f4] py-2 text-[13px]">
                    <span className="text-gray-900">{formatDay(visit.date)}</span>
                    <span className="whitespace-nowrap text-gray-600">{visit.employee_name || '-'}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex gap-2.5 px-5 pb-[18px] pt-3.5">
              {/* Field staff see no details of someone else's visit, so there is nothing to copy. */}
              {pastVisits.some(visit => !visit.hidden) && (
                <button type="button" onClick={fillPrevious} className="btn-secondary h-10 flex-1 justify-center px-3 text-[13.5px]">{t('mk_fillPrevious')}</button>
              )}
              <button type="button" onClick={() => setRepeatOpen(false)} className="btn-primary h-10 flex-1 justify-center px-3 text-[13.5px]">{t('mk_logNewVisit')}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
