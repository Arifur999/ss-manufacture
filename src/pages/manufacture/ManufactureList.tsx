import React, { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { MagnifyingGlassIcon as Search, PlusIcon as Plus, TrashIcon as Trash2 } from '@phosphor-icons/react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import TableScroller from '../../components/TableScroller'
import { confirmAction } from '../../components/ConfirmDialog'
import { useAuth } from '../../context/AuthContext'
import { useLang } from '../../context/LanguageContext'
import { canReach, hasPermission } from '../../lib/permissions'
import { usePagedList } from '../../lib/usePagedList'
import { categorySubtotals } from '../../lib/manufactureCost'
import {
  deleteManufacture,
  getManufacture,
  getManufacturePage,
  type ManufactureEntry,
} from '../../services/manufacture.services'

/**
 * Build History: every build, newest first, with what went into it.
 *
 * Deleting a build undoes it - the materials go back on the batches they came
 * from and the finished goods come out - and the server refuses once any of
 * those goods have been sold.
 */
export default function ManufactureList() {
  const { t, formatCurr, formatNum, formatDateShort } = useLang()
  const { profile } = useAuth()
  const navigate = useNavigate()
  // Undo is owner/manager by role on the server whatever is ticked, so an
  // accountant (who may read this page) is not offered a button that fails.
  const canDelete = (profile?.role === 'owner' || profile?.role === 'manager')
    && hasPermission(profile?.role, profile?.permissions, 'act:manufacture.delete')
  const canBuild = canReach(profile?.role, profile?.permissions, '/manufacture/new')

  const load = useCallback(
    (options: { page: number; limit: number; search: string }) => getManufacturePage(options),
    []
  )
  const list = usePagedList<ManufactureEntry>(load, { limit: 30 })

  const [detail, setDetail] = useState<ManufactureEntry | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Which build the detail box is showing, read by the fetch below when it
  // returns: closing the box, opening another build or undoing this one while
  // the request is out must not bring the old one back.
  const openedId = useRef<string | null>(null)

  const openDetail = async (entry: ManufactureEntry) => {
    openedId.current = entry.id
    setDetail(entry)
    try {
      const full = await getManufacture(entry.id)
      if (openedId.current === entry.id) setDetail(full)
    } catch {
      // The row already carries everything but the batch figures.
    }
  }

  const closeDetail = () => {
    openedId.current = null
    setDetail(null)
  }

  const remove = async (entry: ManufactureEntry) => {
    const confirmed = await confirmAction({
      title: t('mfg_deleteTitle', 'Undo this build?'),
      message: `${entry.doc_no} - ${formatNum(entry.output_qty)} × ${entry.product_name}. ${t('mfg_deleteBody', 'The raw materials go back into stock and the finished goods come out. This cannot be undone.')}`,
      confirmText: t('mfg_deleteConfirm', 'Undo build'),
      cancelText: t('mfg_cancel', 'Cancel'),
    })
    if (!confirmed) return
    setDeleting(true)
    try {
      await deleteManufacture(entry.id)
      list.removeItems([entry.id])
      closeDetail()
      toast.success(t('mfg_deleted', 'Build undone - materials returned to stock'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not undo the build')
    } finally {
      setDeleting(false)
    }
  }

  const detailGroups = detail
    ? categorySubtotals(detail.materials.map(material => ({ qty: material.qty, totalCost: material.total_cost, category: material.category })))
    : []

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden p-6">
      <PageHeader
        title={t('nav_manufactureList', 'Build History')}
        subtitle={t('mfg_listSubtitle', 'Every product built from raw materials')}
        actions={canBuild ? (
          <button type="button" onClick={() => navigate('/manufacture/new')} className="btn-primary inline-flex items-center gap-2">
            <Plus size={16} /> {t('nav_manufactureNew', 'New Build')}
          </button>
        ) : undefined}
      />

      <section className="card flex min-h-0 flex-1 flex-col p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              value={list.search}
              onChange={event => list.setSearch(event.target.value)}
              placeholder={t('mfg_searchBuilds', 'Search by build no or product...')}
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">{formatNum(list.total)} {t('mfg_builds', 'builds')}</span>
        </div>

        <TableScroller className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-100">
          <table className="w-full min-w-[960px] text-xs">
            <thead className="sticky top-0 bg-white text-[11px] font-bold uppercase text-navy-800">
              <tr className="whitespace-nowrap">
                <th className="px-3 py-3 text-left">{t('mfg_buildNo', 'Build no')}</th>
                <th className="px-3 py-3 text-left">{t('mfg_date', 'Date')}</th>
                <th className="px-3 py-3 text-left">{t('mfg_product', 'Product')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_qty', 'Qty')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_totalCost', 'Total cost')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_unitCost', 'Cost per unit')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_sellingPrice', 'Selling price')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_profitPct', 'Profit %')}</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.items.map(entry => (
                <tr key={entry.id} onClick={() => openDetail(entry)} className="cursor-pointer border-t border-slate-100 hover:bg-neutral-50">
                  <td className="px-3 py-2.5 font-mono font-semibold text-navy-800">{entry.doc_no}</td>
                  <td className="px-3 py-2.5 text-slate-600">{formatDateShort(entry.date)}</td>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-navy-800">{entry.product_name}</p>
                    <p className="font-mono text-[11px] text-slate-500">{entry.product_code}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold">{formatNum(entry.output_qty)}</td>
                  <td className="px-3 py-2.5 text-right">{formatCurr(Number(entry.total_cost))}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-navy-800">{formatCurr(Number(entry.unit_cost))}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-brand-green">{formatCurr(Number(entry.selling_price))}</td>
                  <td className="px-3 py-2.5 text-right">{formatNum(Number(entry.profit_pct))}%</td>
                  <td className="px-3 py-2.5 text-right">
                    {canDelete && (
                      <button
                        type="button"
                        onClick={event => { event.stopPropagation(); remove(entry) }}
                        disabled={deleting}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red"
                        title={t('mfg_deleteConfirm', 'Undo build')}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!list.loading && list.items.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-12 text-center text-sm text-slate-400">{t('mfg_noBuilds', 'No builds yet')}</td>
                </tr>
              )}
              {list.loading && (
                <tr><td colSpan={9} className="px-3 py-12 text-center text-sm text-slate-400">{t('mfg_loading', 'Loading...')}</td></tr>
              )}
            </tbody>
          </table>
          <div ref={list.sentinelRef} className="h-4" />
        </TableScroller>
      </section>

      <Modal
        isOpen={Boolean(detail)}
        onClose={closeDetail}
        title={detail ? `${detail.doc_no} - ${detail.product_name}` : ''}
        subtitle={detail ? `${formatDateShort(detail.date)} · ${formatNum(detail.output_qty)} ${t('mfg_made', 'made')}` : undefined}
        size="xl"
      >
        {detail && (
          <div className="space-y-5">
            <div>
              <h3 className="mb-2 text-sm font-bold text-navy-800">{t('mfg_materialsUsed', 'Materials used')}</h3>
              <TableScroller className="overflow-x-auto rounded-lg border border-slate-100">
                <table className="w-full min-w-[560px] text-xs">
                  <thead className="bg-white text-[11px] font-bold uppercase text-navy-800">
                    <tr>
                      <th className="px-3 py-2 text-left">{t('mfg_material', 'Material')}</th>
                      <th className="px-3 py-2 text-right">{t('mfg_qty', 'Qty')}</th>
                      <th className="px-3 py-2 text-right">{t('mfg_unitCostCol', 'Unit cost')}</th>
                      <th className="px-3 py-2 text-right">{t('mfg_lineTotal', 'Total')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailGroups.map(group => (
                      <React.Fragment key={group.category || '-'}>
                        <tr className="bg-neutral-50">
                          <td colSpan={3} className="px-3 py-2 font-bold text-navy-800">{group.category || t('mfg_uncategorised', 'Uncategorised')}</td>
                          <td className="px-3 py-2 text-right font-bold text-navy-800">{formatCurr(group.total)}</td>
                        </tr>
                        {detail.materials
                          .filter(material => (material.category || '').trim().toLowerCase() === group.category.toLowerCase())
                          .map(material => (
                            <tr key={material.id} className="border-t border-slate-100">
                              <td className="px-3 py-2">
                                <span className="font-semibold text-navy-800">{material.product_name}</span>
                                <span className="ml-2 font-mono text-[11px] text-slate-500">{material.product_code}</span>
                              </td>
                              <td className="px-3 py-2 text-right">{formatNum(material.qty)} {material.unit}</td>
                              <td className="px-3 py-2 text-right">{formatCurr(Number(material.unit_cost))}</td>
                              <td className="px-3 py-2 text-right font-semibold">{formatCurr(Number(material.total_cost))}</td>
                            </tr>
                          ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </TableScroller>
            </div>

            {detail.charges.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-bold text-navy-800">{t('mfg_otherCosts', 'Labour & other costs')}</h3>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 text-xs">
                  {detail.charges.map(charge => (
                    <li key={charge.id} className="flex justify-between px-3 py-2">
                      <span>{charge.label}</span>
                      <span className="font-semibold">{formatCurr(Number(charge.amount))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="grid grid-cols-2 gap-3 rounded-lg bg-neutral-50 p-4 text-sm lg:grid-cols-4">
              <div><dt className="text-xs text-slate-500">{t('mfg_materialCost', 'Material cost')}</dt><dd className="font-bold text-navy-800">{formatCurr(Number(detail.material_cost))}</dd></div>
              <div><dt className="text-xs text-slate-500">{t('mfg_extraCost', 'Labour & other')}</dt><dd className="font-bold text-navy-800">{formatCurr(Number(detail.extra_cost))}</dd></div>
              <div><dt className="text-xs text-slate-500">{t('mfg_totalCost', 'Total cost')}</dt><dd className="font-bold text-navy-800">{formatCurr(Number(detail.total_cost))}</dd></div>
              <div><dt className="text-xs text-slate-500">{t('mfg_unitCost', 'Cost per unit')}</dt><dd className="font-bold text-navy-800">{formatCurr(Number(detail.unit_cost))}</dd></div>
              <div><dt className="text-xs text-slate-500">{t('mfg_profitPct', 'Profit %')}</dt><dd className="font-bold text-navy-800">{formatNum(Number(detail.profit_pct))}%</dd></div>
              <div><dt className="text-xs text-slate-500">{t('mfg_sellingPrice', 'Selling price')}</dt><dd className="font-bold text-brand-green">{formatCurr(Number(detail.selling_price))}</dd></div>
              {detail.inventory_batch && (
                <div className="col-span-2">
                  <dt className="text-xs text-slate-500">{t('mfg_stillInStock', 'Still in stock from this build')}</dt>
                  <dd className="font-bold text-navy-800">{formatNum(detail.inventory_batch.remaining_qty)} / {formatNum(detail.inventory_batch.received_qty)}</dd>
                </div>
              )}
            </dl>

            {detail.notes && <p className="text-xs text-slate-600">{detail.notes}</p>}

            {canDelete && (
              <div className="flex justify-end">
                <button type="button" onClick={() => remove(detail)} disabled={deleting} className="btn-danger inline-flex items-center gap-2">
                  <Trash2 size={15} /> {t('mfg_deleteConfirm', 'Undo build')}
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
