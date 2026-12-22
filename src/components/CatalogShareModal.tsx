import React, { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  ArrowSquareOutIcon as OpenIcon,
  CopyIcon as Copy,
  ProhibitIcon as Prohibit,
  ArrowsClockwiseIcon as Refresh,
  WhatsappLogoIcon as Whatsapp,
} from '@phosphor-icons/react'
import Modal from './Modal'
import { confirmAction } from './ConfirmDialog'
import { useAuth } from '../context/AuthContext'
import { useLang } from '../context/LanguageContext'
import { createShareLink, getShareLink, shareUrl, stopShareLink } from '../services/catalog.services'

/**
 * Inventory's "Customer View": the shop's public product link.
 *
 * Anyone who can open Inventory can copy, open or WhatsApp the link; turning
 * it on, replacing it and turning it off is owner/manager work, as on the
 * server.
 */
export default function CatalogShareModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useLang()
  const { profile } = useAuth()
  const canManage = profile?.role === 'owner' || profile?.role === 'manager'

  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [working, setWorking] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    let live = true
    setLoading(true)
    getShareLink()
      .then(result => { if (live) setToken(result.token) })
      .catch(error => toast.error(error instanceof Error ? error.message : 'Could not load the link'))
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [isOpen])

  const link = token ? shareUrl(token) : ''

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success(t('cat_copied', 'Link copied'))
    } catch {
      toast.error(t('cat_copyFailed', 'Could not copy - select the link and copy it'))
    }
  }

  const run = async (action: () => Promise<{ token: string | null }>, done: string) => {
    setWorking(true)
    try {
      const result = await action()
      setToken(result.token)
      toast.success(done)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change the link')
    } finally {
      setWorking(false)
    }
  }

  const replace = async () => {
    const ok = await confirmAction({
      title: t('cat_replaceTitle', 'Make a new link?'),
      message: t('cat_replaceBody', 'The current link stops working at once. Anyone you sent it to will need the new one.'),
      confirmText: t('cat_replaceConfirm', 'Make new link'),
      cancelText: t('mfg_cancel', 'Cancel'),
    })
    if (ok) await run(createShareLink, t('cat_replaced', 'New link ready - the old one no longer works'))
  }

  const stop = async () => {
    const ok = await confirmAction({
      title: t('cat_stopTitle', 'Turn off the link?'),
      message: t('cat_stopBody', 'Customers who open it will see that it is not available. You can make a new link at any time.'),
      confirmText: t('cat_stopConfirm', 'Turn off'),
      cancelText: t('mfg_cancel', 'Cancel'),
    })
    if (ok) await run(stopShareLink, t('cat_stopped', 'Link turned off'))
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('cat_shareTitle', 'Customer View')} size="md">
      <div className="space-y-4 text-sm">
        <p className="text-neutral-600">
          {t('cat_shareIntro', 'A link you can send to customers. They see your products, pictures and selling prices, can search and sort - and nothing else: no cost prices, no stock counts, and no way into your account.')}
        </p>

        {loading ? (
          <div className="flex justify-center py-6">
            <div className="h-6 w-6 animate-spin rounded-full border-4 border-slate-900 border-t-transparent" />
          </div>
        ) : token ? (
          <>
            <div className="flex gap-2">
              <input className="input flex-1 font-mono text-xs" readOnly value={link} onFocus={event => event.target.select()} aria-label={t('cat_link', 'Link')} />
              <button type="button" className="btn-primary inline-flex items-center gap-1.5" onClick={copy}>
                <Copy size={15} /> {t('cat_copy', 'Copy')}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={link} target="_blank" rel="noopener noreferrer" className="btn-secondary inline-flex items-center gap-1.5">
                <OpenIcon size={15} /> {t('cat_open', 'Open')}
              </a>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(link)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary inline-flex items-center gap-1.5"
              >
                <Whatsapp size={15} /> WhatsApp
              </a>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button type="button" className="btn-secondary inline-flex items-center gap-1.5" onClick={replace} disabled={working}>
                  <Refresh size={15} /> {t('cat_replaceConfirm', 'Make new link')}
                </button>
                <button type="button" className="btn-secondary inline-flex items-center gap-1.5 text-brand-red" onClick={stop} disabled={working}>
                  <Prohibit size={15} /> {t('cat_stopConfirm', 'Turn off')}
                </button>
              </div>
            )}
          </>
        ) : canManage ? (
          <button type="button" className="btn-primary" onClick={() => run(createShareLink, t('cat_created', 'Link ready - copy it and send it to customers'))} disabled={working}>
            {t('cat_create', 'Create link')}
          </button>
        ) : (
          <p className="rounded-lg bg-neutral-50 px-3 py-2 text-neutral-600">{t('cat_askOwner', 'There is no link yet. Ask the owner or a manager to create one.')}</p>
        )}
      </div>
    </Modal>
  )
}
