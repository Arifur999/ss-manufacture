import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  CheckCircleIcon as CheckCircle2, ClipboardTextIcon as ClipboardList, CircleNotchIcon as Loader2, MegaphoneIcon as Megaphone,
  ChatTextIcon as MessageSquareText, PaperPlaneTiltIcon as Send,
  UsersIcon as Users, UsersThreeIcon as UsersThree, WalletIcon as Wallet,
} from '@phosphor-icons/react'
import PageHeader from '../components/PageHeader'
import { confirmAction } from '../components/ConfirmDialog'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'
import { hasPermission } from '../lib/permissions'
import { campaignCredits, isOfferable, mergeRecipients, type RecipientKind } from '../lib/leadBook'
import { deleteSmsTemplate, hasUnicode, readSmsTemplates, saveSmsTemplate, segmentsFor, type SmsTemplate } from '../lib/smsTemplates'
import { todayISO } from '../lib/utils'
import { createCampaign, getCampaigns, type CampaignBook } from '../services/campaign.services'
import { loadAudience, type Audience } from './marketing/campaign/audience'
import RecipientPicker from './marketing/campaign/RecipientPicker'
import ConfirmSendModal from './marketing/campaign/ConfirmSendModal'
import CampaignHistory from './marketing/campaign/CampaignHistory'
import CampaignDetailModal from './marketing/campaign/CampaignDetailModal'
import FailedSends from './marketing/campaign/FailedSends'
import MarketingStat from './marketing/MarketingStat'
import { fill, useLeadWords } from './marketing/leads/leadWords'

const NAME_TAG = '{name}'

/**
 * The Campaign page: pick recipients, write the SMS, send it now or at a set
 * time, and see what every campaign achieved.
 *
 * Campaigns live on the server, so the history and its results are the same
 * on every computer, and a scheduled send goes out with the browser closed.
 */
export default function Marketing() {
  const navigate = useNavigate()
  const location = useLocation()
  const { formatNum } = useLang()
  const { profile } = useAuth()
  const role = profile?.role
  const granted = profile?.permissions
  const customerDue = hasPermission(role, granted, 'page:customers.dashboard')
  const supplierDue = hasPermission(role, granted, 'page:supplier.dashboard')
  const { t, formatWhen } = useLeadWords()
  const today = todayISO()

  const [audience, setAudience] = useState<Audience | null>(null)
  const [loadingAudience, setLoadingAudience] = useState(true)
  const [kinds, setKinds] = useState<Record<RecipientKind, boolean>>({ customer: true, supplier: false, employee: false, lead: false })
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const [book, setBook] = useState<CampaignBook | null>(null)
  const [loadingCampaigns, setLoadingCampaigns] = useState(true)

  const [campaignName, setCampaignName] = useState('')
  const [message, setMessage] = useState('')
  const [templates, setTemplates] = useState<SmsTemplate[]>(() => readSmsTemplates())
  const [selectedTemplate, setSelectedTemplate] = useState('')
  // The line under the composer: green for news, red for what stops a send.
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const messageRef = useRef<HTMLTextAreaElement>(null)
  // Leads picked on the Leads page arrive once, in the navigation state.
  const pickedLeads = useRef<string[] | null>((location.state as { leadPhones?: string[] } | null)?.leadPhones ?? null)

  const loadContacts = useCallback(async () => {
    setLoadingAudience(true)
    try {
      setAudience(await loadAudience({ customerDue, supplierDue }))
    } catch {
      toast.error(t('mk_contactsLoadFailed'))
    } finally {
      setLoadingAudience(false)
    }
  }, [t, customerDue, supplierDue])

  const loadCampaigns = useCallback(async () => {
    try {
      setBook(await getCampaigns())
    } catch (error: any) {
      toast.error(error?.message || t('common_error'))
    } finally {
      setLoadingCampaigns(false)
    }
  }, [t])

  useEffect(() => {
    loadContacts()
    loadCampaigns()
  }, [loadContacts, loadCampaigns])

  // Pre-select the leads sent over from the Leads page, once the list is here.
  useEffect(() => {
    const phones = pickedLeads.current
    if (!audience || !phones) return
    pickedLeads.current = null
    navigate(location.pathname, { replace: true, state: null })
    const offerable = audience.rows.filter(row => row.kind === 'lead' && phones.includes(row.phone) && row.lead && isOfferable(row.lead.status))
    setKinds({ customer: false, supplier: false, employee: false, lead: true })
    setSelected(new Set(offerable.map(row => row.key)))
    const skipped = phones.length - offerable.length
    setNotice({
      ok: true,
      text: [
        fill(t('mk_fromLeadsNotice'), { n: formatNum(offerable.length) }),
        skipped > 0 ? fill(t('mk_fromLeadsSkipped'), { n: formatNum(skipped) }) : '',
      ].filter(Boolean).join(' '),
    })
  }, [audience, navigate, location.pathname, t, formatNum])

  // ---- who it goes to: one entry per number ----
  const selectedRows = useMemo(
    () => (audience?.rows ?? []).filter(row => selected.has(row.key) && row.phone),
    [audience, selected],
  )
  const selectedCount = useMemo(
    () => (audience?.rows ?? []).filter(row => selected.has(row.key)).length,
    [audience, selected],
  )
  const outgoing = useMemo(() => selectedRows.map(row => ({ phone: row.phone, name: row.smsName ?? row.name, kind: row.kind })), [selectedRows])
  const recipients = useMemo(() => mergeRecipients(outgoing), [outgoing])

  const balance = book?.balance ?? null
  const smsCount = segmentsFor(message)
  const credits = campaignCredits(message, recipients)

  // ---- templates ----
  // A picked template is updated in place, unless the name was changed to
  // another one - then it is saved as a new template and the old one stays.
  const typedName = campaignName.trim()
  const updatingTemplate = Boolean(
    selectedTemplate && templates.some(tpl => tpl.name === selectedTemplate) && (!typedName || typedName === selectedTemplate),
  )

  function pickTemplate(name: string) {
    setSelectedTemplate(name)
    const template = templates.find(tpl => tpl.name === name)
    if (template) {
      setMessage(template.message)
      setCampaignName(template.name)
    }
  }

  function saveTemplate() {
    const name = updatingTemplate ? selectedTemplate : typedName
    if (!name) return setNotice({ ok: false, text: t('mk_errTplName') })
    if (!message.trim()) return setNotice({ ok: false, text: t('mk_errNoMessage') })
    setTemplates(saveSmsTemplate(name, message))
    setSelectedTemplate(name)
    setNotice(null)
    toast.success(updatingTemplate ? t('mk_tplUpdated') : t('mk_tplSaved'))
  }

  async function removeTemplate() {
    if (!selectedTemplate) return
    const confirmed = await confirmAction({
      title: t('mk_deleteTemplate'),
      message: fill(t('mk_deleteTemplateQ'), { name: selectedTemplate }),
      confirmText: t('common_delete'),
      cancelText: t('common_cancel'),
    })
    if (!confirmed) return
    setTemplates(deleteSmsTemplate(selectedTemplate))
    setSelectedTemplate('')
    toast.success(t('mk_tplDeleted'))
  }

  /** Puts {name} where the cursor is, so each person's own name goes into their SMS. */
  function insertName() {
    const box = messageRef.current
    const start = box?.selectionStart ?? message.length
    const end = box?.selectionEnd ?? message.length
    const next = message.slice(0, start) + NAME_TAG + message.slice(end)
    setMessage(next)
    requestAnimationFrame(() => {
      box?.focus()
      box?.setSelectionRange(start + NAME_TAG.length, start + NAME_TAG.length)
    })
  }

  function clearComposer() {
    setMessage('')
    setCampaignName('')
    setSelectedTemplate('')
    setNotice(null)
  }

  function openConfirm() {
    if (recipients.length === 0) return setNotice({ ok: false, text: t('mk_errNoRecipients') })
    if (!message.trim()) return setNotice({ ok: false, text: t('mk_errNoMessage') })
    setNotice(null)
    setConfirmOpen(true)
  }

  async function send(scheduledAt: string | null) {
    setSending(true)
    try {
      const result = await createCampaign({
        name: campaignName.trim() || undefined,
        message: message.trim(),
        recipients: outgoing,
        scheduled_at: scheduledAt ?? undefined,
      })
      setBook(current => (current ? { ...current, balance: result.balance } : current))
      toast.success(scheduledAt
        ? fill(t('mk_scheduledOk'), {
          n: formatNum(result.campaign.recipient_count),
          t: formatWhen(scheduledAt),
        })
        : fill(t('mk_sentOk'), { n: formatNum(result.campaign.success_count) }))
      setConfirmOpen(false)
      // A clean composer, so the same message cannot go twice by accident.
      clearComposer()
      setSelected(new Set())
      loadCampaigns()
      // Offers moved some leads on; their status in the list must follow.
      if (recipients.some(r => r.kinds.includes('lead'))) loadContacts()
    } catch (error: any) {
      toast.error(error?.message || t('common_error'))
    } finally {
      setSending(false)
    }
  }

  const closeDetail = useCallback(() => setDetailId(null), [])

  const stats = book?.stats
  const plainTile = 'text-gray-700'
  const statCards = [
    { title: t('mk_smsBalance'), value: balance === null ? '...' : formatNum(balance), subtitle: t('mk_creditsLeft'), icon: <Wallet size={19} />, tone: 'bg-gray-900 text-white' },
    { title: t('mk_totalContacts'), value: formatNum(audience?.rows.length ?? 0), subtitle: t('mk_contactsCaption'), icon: <Users size={19} />, tone: plainTile },
    { title: t('mk_selectedRecipients'), value: formatNum(selectedCount), subtitle: `${formatNum(selectedRows.length)} ${t('mk_withPhoneLower')}`, icon: <ClipboardList size={19} />, tone: plainTile },
    { title: t('mk_sentToday'), value: formatNum(stats?.sent_today ?? 0), subtitle: t('mk_savedCount'), icon: <Send size={19} />, tone: 'bg-blue-50 text-blue-500' },
    { title: t('mk_campaignsMonth'), value: formatNum(stats?.campaigns_this_month ?? 0), subtitle: t('mk_smsOnly'), icon: <Megaphone size={19} />, tone: plainTile },
    { title: t('mk_deliveryRate'), value: `${formatNum(Number((stats?.delivery_rate ?? 100).toFixed(1)))}%`, subtitle: t('mk_phoneReady'), icon: <CheckCircle2 size={19} />, tone: plainTile },
  ]

  return (
    <div className="min-h-screen bg-white p-6">
      <PageHeader
        title={t('mk_mkTitle')}
        subtitle={t('mk_mkSub')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => navigate('/marketing/leads')} className="btn-secondary">
              <UsersThree size={16} /> {t('nav_leads')}
            </button>
            <button type="button" onClick={() => navigate('/marketing/buy-sms')} className="btn-primary">
              <MessageSquareText size={16} /> {t('mk_buySms')}
            </button>
          </div>
        }
      />

      <div className="mb-[22px] grid grid-cols-1 gap-4 min-[641px]:grid-cols-3 min-[1201px]:grid-cols-6">
        {statCards.map(card => (
          <MarketingStat key={card.title} icon={card.icon} tone={card.tone} title={card.title} value={card.value} caption={card.subtitle} />
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-[22px] min-[1001px]:grid-cols-[minmax(300px,0.5fr)_minmax(0,1fr)]">
        <RecipientPicker
          rows={audience?.rows ?? []}
          loading={loadingAudience}
          kinds={kinds}
          onKinds={setKinds}
          selected={selected}
          onSelected={setSelected}
          references={audience?.references ?? []}
          offerLimit={audience?.offerLimit ?? 5}
          customerDueKnown={audience?.customerDueKnown ?? false}
          supplierDueKnown={audience?.supplierDueKnown ?? false}
          today={today}
        />

        <section className="flex min-w-0 flex-col gap-[22px]">
          <div className="card flex flex-col gap-3 px-4 py-5">
            <h2 className="text-[15.5px] font-bold text-gray-900">{t('mk_compose')}</h2>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,232px)] gap-4">
              <div className="flex flex-col gap-[7px]">
                <label className="text-[12.5px] font-medium text-gray-800" htmlFor="marketing-name">{t('mk_campaignName')}</label>
                <input id="marketing-name" className="input h-10 rounded-[10px]" value={campaignName} onChange={e => setCampaignName(e.target.value)} placeholder={t('mk_campaignPh')} maxLength={120} />
              </div>
              <div className="flex flex-col gap-[7px]">
                <label className="text-[12.5px] font-medium text-gray-800" htmlFor="marketing-template">{t('mk_selectTemplate')}</label>
                <select id="marketing-template" className="input h-10 cursor-pointer rounded-[10px]" value={selectedTemplate} onChange={e => pickTemplate(e.target.value)}>
                  <option value="">{t('mk_selectTemplate')}</option>
                  {templates.map((template, index) => (
                    <option key={`${index}-${template.name}`} value={template.name}>{template.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-[7px]">
              <label className="text-[12.5px] font-medium text-gray-800" htmlFor="marketing-message">{t('mk_writeMessage')}</label>
              <textarea
                id="marketing-message"
                ref={messageRef}
                className="input h-[162px] resize-y rounded-[10px] p-3"
                value={message}
                maxLength={1000}
                onChange={e => setMessage(e.target.value)}
                placeholder={t('mk_messagePh')}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <span>{t('mk_personalize')}</span>
              <button type="button" onClick={insertName} className="h-7 rounded-lg border border-dashed border-blue-300 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                + {NAME_TAG}
              </button>
              <span className="text-gray-500">{t('mk_personalizeHint')}</span>
              {updatingTemplate && (
                <button type="button" onClick={removeTemplate} className="ml-auto h-7 rounded-lg bg-red-50 px-2.5 text-xs font-semibold text-red-600 hover:bg-red-100">
                  {t('mk_deleteTemplate')}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[11.5px] text-gray-600">
              <span>{formatNum(message.length)} {t('mk_characters')}</span>
              <span className="rounded-md bg-green-50 px-2.5 py-1 font-bold text-green-600">{formatNum(smsCount)} {t('mk_segmentSms')}</span>
              <span>{formatNum(hasUnicode(message) ? 70 : 160)} {t('mk_charsPerSeg')}</span>
              {recipients.length > 0 && message.trim() && (
                <span className="rounded-md bg-gray-900 px-2.5 py-1 font-bold text-white">{fill(t('mk_estCredits'), { n: formatNum(credits) })}</span>
              )}
              <span className="ml-auto">{fill(t('mk_balanceLine'), { n: balance === null ? '...' : formatNum(balance) })}</span>
            </div>

            {notice && (
              <p
                role={notice.ok ? 'status' : 'alert'}
                className={notice.ok
                  ? 'rounded-lg bg-green-50 px-3 py-2.5 text-[13px] font-semibold text-green-700'
                  : 'rounded-lg bg-red-50 px-3 py-2.5 text-[13px] font-semibold text-red-700'}
              >
                {notice.text}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={openConfirm} disabled={sending} className="btn-primary h-[42px] flex-[1_1_160px] justify-center disabled:opacity-60">
                {sending && <Loader2 size={16} className="animate-spin" />} {t('mk_sendSms')}
              </button>
              <button type="button" onClick={saveTemplate} className="btn-secondary h-[42px] flex-[1_1_160px] justify-center">
                {updatingTemplate ? t('mk_updateTemplate') : t('mk_saveTemplate')}
              </button>
              <button type="button" onClick={clearComposer} className="btn-secondary h-[42px] flex-[1_1_160px] justify-center">
                {t('mk_clearFilters')}
              </button>
              <button type="button" onClick={loadContacts} className="btn-secondary h-[42px] flex-[1_1_160px] justify-center">
                {t('mk_refreshContacts')}
              </button>
            </div>
          </div>

          <FailedSends failures={book?.failures ?? []} />

          <CampaignHistory campaigns={book?.campaigns ?? []} loading={loadingCampaigns} onOpen={setDetailId} />
        </section>
      </div>

      <ConfirmSendModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        recipients={recipients}
        message={message.trim()}
        balance={balance}
        sending={sending}
        onSend={send}
      />

      <CampaignDetailModal campaignId={detailId} onClose={closeDetail} onChanged={loadCampaigns} />
    </div>
  )
}
