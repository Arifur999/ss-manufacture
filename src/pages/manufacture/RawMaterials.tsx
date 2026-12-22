import { useCallback, useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import {
  MagnifyingGlassIcon as Search,
  PackageIcon as Package,
  PencilSimpleIcon as Edit2,
  PlusIcon as Plus,
  TrashIcon as Trash2,
} from '@phosphor-icons/react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import TableScroller from '../../components/TableScroller'
import { confirmAction } from '../../components/ConfirmDialog'
import { useAuth } from '../../context/AuthContext'
import { useLang } from '../../context/LanguageContext'
import { hasPermission } from '../../lib/permissions'
import { supabase } from '../../lib/supabase'
import { usePagedList } from '../../lib/usePagedList'
import { actualDp } from '../../lib/purchaseAmounts'
import { MATERIAL_UNITS } from '../../lib/manufactureCost'
import {
  createProduct,
  deleteProduct,
  getProductCategories,
  getProductsPage,
  updateProduct,
} from '../../services/product.services'

type RawMaterial = {
  id: string
  product_code: string
  name: string
  category?: string | null
  unit?: string | null
  cost_price?: number | string | null
  dp_discount?: number | string | null
  opening_qty?: number | null
  supplier_id?: string | null
  image_url?: string | null
  suppliers?: { name?: string; company_name?: string } | null
}

type Supplier = { id: string; name?: string; company_name?: string }

const EMPTY_FORM = {
  product_code: '',
  name: '',
  category: '',
  unit: 'pcs',
  cost_price: '',
  opening_qty: '',
  supplier_id: '',
}

/**
 * Raw Materials: wood, nails, polish - what products are built from.
 *
 * They are ordinary catalog items with item_type raw_material, so they are
 * bought through Purchase and counted in Inventory like anything else; this
 * page is where they are listed and added. The sale screen leaves them out,
 * and New Build only offers these.
 */
export default function RawMaterials() {
  const { t, formatCurr, formatNum } = useLang()
  const { profile } = useAuth()
  const canDelete = hasPermission(profile?.role, profile?.permissions, 'act:manufacture.delete')
    || hasPermission(profile?.role, profile?.permissions, 'act:products.delete')

  const load = useCallback(
    (options: { page: number; limit: number; search: string }) =>
      getProductsPage({ ...options, itemType: 'raw_material' }) as Promise<{ rows: RawMaterial[]; total: number }>,
    []
  )
  const list = usePagedList<RawMaterial>(load, { limit: 40 })

  const [stock, setStock] = useState<Record<string, number>>({})
  const [categories, setCategories] = useState<string[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])

  const [editing, setEditing] = useState<RawMaterial | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)

  const loadSideData = useCallback(async () => {
    const [inventory, categoryList, supplierList] = await Promise.all([
      supabase.from('inventory').select('product_id, available_qty'),
      getProductCategories('raw_material').catch(() => [] as string[]),
      supabase.from('suppliers').select('id, name, company_name'),
    ])
    const map: Record<string, number> = {}
    for (const row of (inventory.data || []) as { product_id: string; available_qty: number }[]) {
      map[row.product_id] = Number(row.available_qty || 0)
    }
    setStock(map)
    setCategories(categoryList || [])
    setSuppliers((supplierList.data || []) as Supplier[])
  }, [])

  useEffect(() => { loadSideData() }, [loadSideData])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setShowForm(true)
  }

  const openEdit = (item: RawMaterial) => {
    setEditing(item)
    setForm({
      product_code: item.product_code,
      name: item.name,
      category: item.category || '',
      unit: item.unit || 'pcs',
      cost_price: item.cost_price != null ? String(Number(item.cost_price)) : '',
      opening_qty: '',
      supplier_id: item.supplier_id || '',
    })
    setShowForm(true)
  }

  const save = async () => {
    if (!form.product_code.trim() || !form.name.trim()) {
      toast.error(t('mfg_nameCodeRequired', 'Name and code are required'))
      return
    }
    // Checked here rather than quietly fixed: 2.5 used to be saved as 2 and
    // -5 as 0 with a "saved" toast, and a cleared cost was sent as "leave it
    // unchanged" while the toast said it was updated.
    const cost = form.cost_price === '' ? 0 : Number(form.cost_price)
    if (!Number.isFinite(cost) || cost < 0) {
      toast.error(t('mfg_costInvalid', 'Cost per unit must be 0 or more'))
      return
    }
    const opening = form.opening_qty === '' ? 0 : Number(form.opening_qty)
    if (!editing && (!Number.isInteger(opening) || opening < 0)) {
      toast.error(t('mfg_openingInvalid', 'Opening stock must be a whole number, 0 or more - use a smaller unit for fractions'))
      return
    }
    const unit = form.unit.trim()
    const inStock = editing ? (stock[editing.id] ?? 0) : 0
    if (editing && inStock > 0 && unit !== (editing.unit || '').trim()) {
      // The stock and its cost are counted in the old unit; renaming the
      // unit converts nothing, so 50 kg would become 50 gram at the kg price.
      const ok = await confirmAction({
        title: t('mfg_unitChangeTitle', 'Change the unit?'),
        message: `${editing.name}: ${formatNum(inStock)} ${editing.unit || ''} ${t('mfg_unitChangeBody', 'in stock. Changing the unit does not convert the stock or its cost - the same number and cost per unit will be read in the new unit. Only do this to correct a wrong unit.')} (${editing.unit || '-'} → ${unit || '-'})`,
        confirmText: t('mfg_unitChangeConfirm', 'Change unit'),
        cancelText: t('mfg_cancel', 'Cancel'),
      })
      if (!ok) return
    }
    const payload: Record<string, unknown> = {
      product_code: form.product_code.trim(),
      name: form.name.trim(),
      category: form.category.trim() || null,
      unit: unit || null,
      cost_price: cost,
      supplier_id: form.supplier_id || null,
      item_type: 'raw_material',
    }
    if (!editing) payload.opening_qty = opening

    setSaving(true)
    try {
      if (editing) {
        const updated = await updateProduct(editing.id, payload)
        list.patchItem(editing.id, updated)
        toast.success(t('mfg_materialUpdated', 'Raw material updated'))
      } else {
        await createProduct(payload)
        toast.success(t('mfg_materialAdded', 'Raw material added'))
        list.reload()
      }
      setShowForm(false)
      loadSideData()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (item: RawMaterial) => {
    const confirmed = await confirmAction({
      title: t('mfg_deleteMaterialTitle', 'Delete raw material?'),
      message: `${item.name} (${item.product_code}) ${t('mfg_deleteMaterialBody', 'will be moved to the recycle bin.')}`,
      confirmText: t('mfg_delete', 'Delete'),
      cancelText: t('mfg_cancel', 'Cancel'),
    })
    if (!confirmed) return
    try {
      await deleteProduct(item.id)
      list.removeItems([item.id])
      toast.success(t('mfg_materialDeleted', 'Moved to the recycle bin'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete')
    }
  }

  const supplierName = (item: RawMaterial) =>
    item.suppliers?.company_name || item.suppliers?.name || ''

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden p-6">
      <PageHeader
        title={t('nav_rawMaterials', 'Raw Materials')}
        subtitle={t('mfg_materialsSubtitle', 'Wood, hardware, polish and everything else products are built from. Buy more through Purchase.')}
        actions={
          <button type="button" onClick={openCreate} className="btn-primary inline-flex items-center gap-2">
            <Plus size={16} /> {t('mfg_addMaterial', 'Add raw material')}
          </button>
        }
      />

      <section className="card flex min-h-0 flex-1 flex-col p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              value={list.search}
              onChange={event => list.setSearch(event.target.value)}
              placeholder={t('mfg_searchMaterials', 'Search raw materials by name or code...')}
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">{formatNum(list.total)} {t('mfg_items', 'items')}</span>
        </div>

        <TableScroller className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-100">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="sticky top-0 bg-white text-[11px] font-bold uppercase text-navy-800">
              <tr className="whitespace-nowrap">
                <th className="px-3 py-3 text-left">{t('mfg_material', 'Material')}</th>
                <th className="px-3 py-3 text-left">{t('mfg_category', 'Category')}</th>
                <th className="px-3 py-3 text-left">{t('mfg_unit', 'Unit')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_stock', 'Stock')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_costPerUnit', 'Cost / unit')}</th>
                <th className="px-3 py-3 text-right">{t('mfg_stockValue', 'Stock value')}</th>
                <th className="px-3 py-3 text-left">{t('mfg_supplier', 'Supplier')}</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.items.map(item => {
                const onHand = stock[item.id] ?? 0
                const cost = actualDp(Number(item.cost_price || 0), Number(item.dp_discount || 0))
                return (
                  <tr key={item.id} className="border-t border-slate-100 hover:bg-neutral-50">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-50">
                          {item.image_url
                            ? <img src={item.image_url} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                            : <Package size={18} className="text-slate-300" />}
                        </div>
                        <div>
                          <p className="font-semibold text-navy-800">{item.name}</p>
                          <p className="font-mono text-[11px] text-slate-500">{item.product_code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{item.category || '-'}</td>
                    <td className="px-3 py-2.5 text-slate-600">{item.unit || '-'}</td>
                    <td className={`px-3 py-2.5 text-right font-semibold ${onHand > 0 ? 'text-navy-800' : 'text-brand-red'}`}>{formatNum(onHand)}</td>
                    <td className="px-3 py-2.5 text-right">{formatCurr(cost)}</td>
                    <td className="px-3 py-2.5 text-right font-semibold">{formatCurr(Math.max(0, onHand) * cost)}</td>
                    <td className="px-3 py-2.5 text-slate-600">{supplierName(item) || '-'}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button type="button" onClick={() => openEdit(item)} className="rounded p-1.5 text-slate-400 hover:bg-neutral-100 hover:text-navy-800" title={t('mfg_edit', 'Edit')}>
                        <Edit2 size={15} />
                      </button>
                      {canDelete && (
                        <button type="button" onClick={() => remove(item)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red" title={t('mfg_delete', 'Delete')}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
              {!list.loading && list.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-12 text-center text-sm text-slate-400">
                    {t('mfg_noMaterialsYetShort', 'No raw materials yet')}
                  </td>
                </tr>
              )}
              {list.loading && (
                <tr><td colSpan={8} className="px-3 py-12 text-center text-sm text-slate-400">{t('mfg_loading', 'Loading...')}</td></tr>
              )}
            </tbody>
          </table>
          <div ref={list.sentinelRef} className="h-4" />
        </TableScroller>
      </section>

      <Modal
        isOpen={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? t('mfg_editMaterial', 'Edit raw material') : t('mfg_addMaterial', 'Add raw material')}
        size="lg"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">{t('mfg_materialName', 'Name')} <span className="text-brand-red">*</span></span>
            <input className="input" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Shegun wood" />
          </label>
          <label className="block">
            <span className="label">{t('mfg_productCode', 'Code')} <span className="text-brand-red">*</span></span>
            <input className="input font-mono" value={form.product_code} onChange={event => setForm({ ...form, product_code: event.target.value })} placeholder="RM-WOOD-01" />
          </label>
          <label className="block">
            <span className="label">{t('mfg_category', 'Category')}</span>
            <input
              className="input"
              list="raw-material-categories"
              value={form.category}
              onChange={event => setForm({ ...form, category: event.target.value })}
              placeholder={t('mfg_categoryPlaceholder', 'Wood, Hardware, Polish...')}
            />
            <datalist id="raw-material-categories">
              {categories.map(category => <option key={category} value={category} />)}
            </datalist>
          </label>
          <label className="block">
            <span className="label">{t('mfg_unit', 'Unit')}</span>
            <input
              className="input"
              list="raw-material-units"
              value={form.unit}
              onChange={event => setForm({ ...form, unit: event.target.value })}
            />
            <datalist id="raw-material-units">
              {MATERIAL_UNITS.map(unit => <option key={unit} value={unit} />)}
            </datalist>
            <span className="mt-1 block text-[11px] text-slate-500">{t('mfg_unitHint', 'Quantities are whole numbers, so use a small unit for fractions (gram instead of kg).')}</span>
          </label>
          <label className="block">
            <span className="label">{t('mfg_costPerUnit', 'Cost / unit')}</span>
            <input type="number" min="0" className="input" value={form.cost_price} onChange={event => setForm({ ...form, cost_price: event.target.value })} placeholder="0" />
          </label>
          {!editing && (
            <label className="block">
              <span className="label">{t('mfg_openingStock', 'Opening stock')}</span>
              <input type="number" min="0" step="1" className="input" value={form.opening_qty} onChange={event => setForm({ ...form, opening_qty: event.target.value })} placeholder="0" />
            </label>
          )}
          <label className="block sm:col-span-2">
            <span className="label">{t('mfg_supplier', 'Supplier')}</span>
            <select className="input" value={form.supplier_id} onChange={event => setForm({ ...form, supplier_id: event.target.value })}>
              <option value="">{t('mfg_noSupplier', 'None')}</option>
              {suppliers.map(supplier => (
                <option key={supplier.id} value={supplier.id}>{supplier.company_name || supplier.name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setShowForm(false)} className="btn-secondary">{t('mfg_cancel', 'Cancel')}</button>
          <button type="button" onClick={save} disabled={saving} className="btn-primary">
            {saving ? t('mfg_saving', 'Saving...') : t('mfg_save', 'Save')}
          </button>
        </div>
      </Modal>
    </div>
  )
}
