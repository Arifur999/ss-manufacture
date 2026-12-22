import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import {
  ArrowCounterClockwiseIcon as Reload,
  FactoryIcon as Factory,
  MagnifyingGlassIcon as Search,
  PackageIcon as Package,
  PlusIcon as Plus,
  TrashIcon as Trash2,
  WarningIcon as Warning,
} from '@phosphor-icons/react'
import PageHeader from '../../components/PageHeader'
import Modal from '../../components/Modal'
import SearchableSelect from '../../components/SearchableSelect'
import TableScroller from '../../components/TableScroller'
import { confirmAction } from '../../components/ConfirmDialog'
import { useLang } from '../../context/LanguageContext'
import { supabase } from '../../lib/supabase'
import { actualDp } from '../../lib/purchaseAmounts'
import { roundTaka, todayISO } from '../../lib/utils'
import {
  categorySubtotals,
  manufactureTotals,
  priceFromProfitPct,
  profitPctFromPrice,
  wholeQty,
} from '../../lib/manufactureCost'
import { createProduct, getProductsByType } from '../../services/product.services'
import {
  createManufacture,
  getLastRecipe,
  previewManufacture,
  type MaterialPreview,
} from '../../services/manufacture.services'

type CatalogItem = {
  id: string
  name: string
  product_code: string
  category?: string | null
  unit?: string | null
  image_url?: string | null
  cost_price?: number | string | null
  dp_discount?: number | string | null
  selling_price?: number | string | null
}

type Line = { product_id: string; qty: number }
type Charge = { key: number; label: string; amount: string }

// A function, not a constant: a constant would fix the date when this file
// first loads, and a tab left open past midnight would build with yesterday's.
const emptyForm = () => ({
  product_id: '',
  output_qty: '1',
  date: todayISO(),
  profit_pct: '20',
  selling_price: '',
  notes: '',
  update_product_price: true,
})

// The server's limits (manufacture.validation.ts / profit_pct Decimal(7,2)),
// checked here first so the owner gets a sentence rather than "Validation failed".
const MAX_PROFIT_PCT = 1000
const MAX_TYPED_PROFIT_PCT = 99_999

let chargeKey = 0
const newCharge = (label = '', amount = ''): Charge => ({ key: ++chargeKey, label, amount })

/**
 * New Build: make a finished product out of raw materials.
 *
 * Laid out like New Purchase - pick from the list on the left, the build on
 * the right - because the owner already knows that screen. The costs shown
 * are the server's own FIFO figures (POST /manufacture/preview), not the
 * products' list prices: what the wood in stock was actually bought for is
 * what the bed costs.
 */
export default function ManufactureNew() {
  const { t, formatCurr, formatNum } = useLang()

  const [materials, setMaterials] = useState<CatalogItem[]>([])
  const [finishedProducts, setFinishedProducts] = useState<CatalogItem[]>([])
  const [stock, setStock] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')

  const [form, setForm] = useState(emptyForm)
  // Which of the two price fields the owner typed last: that one is kept and
  // the other is worked out from it.
  const [priceMode, setPriceMode] = useState<'pct' | 'price'>('pct')
  const [lines, setLines] = useState<Line[]>([])
  const [charges, setCharges] = useState<Charge[]>([newCharge(t('mfg_chargeLabour', 'Labour (Mistri)'))])

  const [preview, setPreview] = useState<Record<string, MaterialPreview>>({})
  const [previewing, setPreviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadingRecipe, setLoadingRecipe] = useState(false)

  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [quickProduct, setQuickProduct] = useState({ name: '', product_code: '', category: '' })
  const [addingProduct, setAddingProduct] = useState(false)

  const loadAll = useCallback(async () => {
    try {
      const [raw, finished, inventory] = await Promise.all([
        getProductsByType('raw_material'),
        getProductsByType('product'),
        supabase.from('inventory').select('product_id, available_qty'),
      ])
      setMaterials(raw || [])
      setFinishedProducts(finished || [])
      const map: Record<string, number> = {}
      for (const row of (inventory.data || []) as { product_id: string; available_qty: number }[]) {
        map[row.product_id] = Number(row.available_qty || 0)
      }
      setStock(map)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('mfg_loadFailed', 'Could not load materials'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => { loadAll() }, [loadAll])

  const materialById = useMemo(() => new Map(materials.map(item => [item.id, item])), [materials])

  const categories = useMemo(() => {
    const seen = new Map<string, string>()
    for (const item of materials) {
      const name = (item.category || '').trim()
      if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name)
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b))
  }, [materials])

  const filteredMaterials = useMemo(() => {
    const term = search.trim().toLowerCase()
    return materials.filter(item => {
      if (categoryFilter && (item.category || '').trim().toLowerCase() !== categoryFilter.toLowerCase()) return false
      if (!term) return true
      return item.name.toLowerCase().includes(term) || (item.product_code || '').toLowerCase().includes(term)
    })
  }, [materials, search, categoryFilter])

  // The server's FIFO cost for the lines as they stand, a moment after the
  // last change, so typing a quantity does not fire a request per keystroke.
  const previewRequest = useRef(0)
  useEffect(() => {
    const valid = lines.filter(line => line.qty > 0)
    if (!valid.length) {
      // Also retires any request still in flight, and clears "Working out
      // cost..." - otherwise removing the last line mid-request left it (and a
      // disabled Build button) showing until a line was added again.
      previewRequest.current++
      setPreview({})
      setPreviewing(false)
      return
    }
    const id = ++previewRequest.current
    setPreviewing(true)
    const timer = setTimeout(() => {
      previewManufacture(valid)
        .then(rows => {
          if (id !== previewRequest.current) return
          setPreview(Object.fromEntries(rows.map(row => [row.product_id, row])))
        })
        .catch(error => {
          if (id !== previewRequest.current) return
          toast.error(error instanceof Error ? error.message : 'Could not work out the cost')
        })
        .finally(() => { if (id === previewRequest.current) setPreviewing(false) })
    }, 350)
    return () => clearTimeout(timer)
  }, [lines])

  /** A line with everything the table shows: the server's cost when it has answered, the list DP until then. */
  const costedLines = useMemo(() => lines.map(line => {
    const item = materialById.get(line.product_id)
    const known = preview[line.product_id]
    const fresh = known && known.qty === line.qty
    const estimate = item ? actualDp(Number(item.cost_price || 0), Number(item.dp_discount || 0)) : 0
    // A stale preview (qty changed, new one on its way) still has the right
    // unit cost for the batches; only its total is out of date.
    const unitCost = known ? Number(known.unit_cost) : estimate
    const available = known ? known.available_qty : (stock[line.product_id] ?? 0)
    return {
      ...line,
      name: item?.name ?? known?.product_name ?? '',
      code: item?.product_code ?? known?.product_code ?? '',
      category: (item?.category ?? known?.category ?? '').trim(),
      unit: item?.unit ?? known?.unit ?? '',
      unitCost,
      totalCost: fresh ? Number(known.total_cost) : roundTaka(unitCost * line.qty),
      available,
      short: line.qty > available,
    }
  }), [lines, materialById, preview, stock])

  // Grouped by category, in the order each category first appears, so the
  // table reads "Wood ... subtotal, Hardware ... subtotal".
  const groups = useMemo(() => {
    const subtotals = categorySubtotals(costedLines)
    return subtotals.map(group => ({
      ...group,
      rows: costedLines.filter(line => line.category.toLowerCase() === group.category.toLowerCase()),
    }))
  }, [costedLines])

  const chargeLines = charges.map(charge => ({ amount: Number(charge.amount) || 0 }))
  const totals = manufactureTotals({
    materials: costedLines,
    charges: chargeLines,
    outputQty: form.output_qty,
    profitPct: priceMode === 'pct' ? form.profit_pct : 0,
  })
  const typedPrice = roundTaka(Number(form.selling_price) || 0)
  const sellingPrice = priceMode === 'price' ? typedPrice : totals.sellingPrice
  const profitPct = priceMode === 'price' ? profitPctFromPrice(totals.unitCost, typedPrice) : totals.profitPct
  const profitPerUnit = sellingPrice - totals.unitCost
  const shortLines = costedLines.filter(line => line.short)

  const addMaterial = (item: CatalogItem) => {
    setLines(current => {
      const existing = current.find(line => line.product_id === item.id)
      if (existing) return current.map(line => line.product_id === item.id ? { ...line, qty: line.qty + 1 } : line)
      return [...current, { product_id: item.id, qty: 1 }]
    })
  }

  const setLineQty = (productId: string, value: string) => {
    setLines(current => current.map(line => line.product_id === productId ? { ...line, qty: wholeQty(value) } : line))
  }

  const removeLine = (productId: string) => setLines(current => current.filter(line => line.product_id !== productId))

  const loadRecipe = async () => {
    if (!form.product_id) return
    setLoadingRecipe(true)
    try {
      const recipe = await getLastRecipe(form.product_id)
      if (!recipe) {
        toast(t('mfg_noRecipe', 'This product has not been built before'))
        return
      }
      setLines(recipe.materials.filter(material => materialById.has(material.product_id)))
      setCharges(recipe.charges.length
        ? recipe.charges.map(charge => newCharge(charge.label, String(charge.amount)))
        : [newCharge(t('mfg_chargeLabour', 'Labour (Mistri)'))])
      setForm(current => ({ ...current, output_qty: String(recipe.output_qty), profit_pct: String(recipe.profit_pct), selling_price: '' }))
      setPriceMode('pct')
      toast.success(`${t('mfg_recipeLoaded', 'Loaded from')} ${recipe.doc_no}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load the last build')
    } finally {
      setLoadingRecipe(false)
    }
  }

  const resetBuild = () => {
    setForm(emptyForm())
    setLines([])
    setCharges([newCharge(t('mfg_chargeLabour', 'Labour (Mistri)'))])
    setPriceMode('pct')
    setPreview({})
  }

  const saveQuickProduct = async () => {
    const name = quickProduct.name.trim()
    const code = quickProduct.product_code.trim()
    if (!name || !code) {
      toast.error(t('mfg_nameCodeRequired', 'Name and code are required'))
      return
    }
    // A double click would otherwise send two creates: one succeeds, the
    // other comes back as "code already exists".
    if (addingProduct) return
    setAddingProduct(true)
    try {
      const created = await createProduct({
        name,
        product_code: code,
        category: quickProduct.category.trim() || null,
        item_type: 'product',
      })
      setFinishedProducts(current => [created, ...current])
      setForm(current => ({ ...current, product_id: created.id }))
      setShowQuickAdd(false)
      setQuickProduct({ name: '', product_code: '', category: '' })
      toast.success(t('mfg_productAdded', 'Product added'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add the product')
    } finally {
      setAddingProduct(false)
    }
  }

  const save = async () => {
    const product = finishedProducts.find(item => item.id === form.product_id)
    if (!product) { toast.error(t('mfg_pickProduct', 'Choose the product you are making')); return }
    if (totals.outputQty < 1) { toast.error(t('mfg_qtyRequired', 'Enter how many you are making')); return }
    const valid = lines.filter(line => line.qty > 0)
    if (!valid.length) { toast.error(t('mfg_materialsRequired', 'Add at least one raw material')); return }
    if (shortLines.length) {
      toast.error(`${t('mfg_notEnoughStock', 'Not enough stock')}: ${shortLines.map(line => line.name).join(', ')}`)
      return
    }
    if (priceMode === 'price' && typedPrice <= 0) { toast.error(t('mfg_priceRequired', 'Enter a selling price')); return }
    if (priceMode === 'pct' && (totals.profitPct < 0 || totals.profitPct > MAX_PROFIT_PCT)) {
      toast.error(t('mfg_pctRange', 'Profit % must be between 0 and 1000'))
      return
    }
    if (priceMode === 'price' && Math.abs(profitPct) > MAX_TYPED_PROFIT_PCT) {
      toast.error(t('mfg_priceTooHigh', 'That selling price is more than 1,000 times the cost per unit - please check it'))
      return
    }

    const confirmed = await confirmAction({
      title: t('mfg_confirmTitle', 'Build and add to inventory?'),
      message: `${formatNum(totals.outputQty)} × ${product.name} · ${t('mfg_totalCost', 'Total cost')} ${formatCurr(totals.totalCost)} · ${t('mfg_unitCost', 'Cost per unit')} ${formatCurr(totals.unitCost)} · ${t('mfg_sellingPrice', 'Selling price')} ${formatCurr(sellingPrice)}. ${t('mfg_confirmBody', 'The raw materials will be taken out of stock.')}`,
      confirmText: t('mfg_build', 'Build'),
      cancelText: t('mfg_cancel', 'Cancel'),
    })
    if (!confirmed) return

    setSaving(true)
    try {
      const entry = await createManufacture({
        date: form.date,
        product_id: product.id,
        output_qty: totals.outputQty,
        materials: valid,
        // Every charge the totals counted is sent. One left without a name
        // used to be dropped here after the screen and the confirm had
        // included it, so the saved cost came out lower than the one shown.
        charges: charges
          .filter(charge => Number(charge.amount) > 0)
          .map(charge => ({
            label: charge.label.trim() || t('mfg_chargeOther', 'Other'),
            amount: roundTaka(Number(charge.amount)),
          })),
        ...(priceMode === 'price' ? { selling_price: typedPrice } : { profit_pct: totals.profitPct }),
        update_product_price: form.update_product_price,
        notes: form.notes.trim() || undefined,
      })
      toast.success(`${entry.doc_no}: ${formatNum(entry.output_qty)} × ${entry.product_name} ${t('mfg_addedToInventory', 'added to inventory')}`)
      resetBuild()
      loadAll()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the build')
      // Most often "not enough stock" because someone else used it meanwhile:
      // fetch stock again and re-cost the lines, so the table marks what is
      // short now instead of showing the old figures.
      await loadAll()
      setLines(current => [...current])
    } finally {
      setSaving(false)
    }
  }

  const productOptions = finishedProducts.map(item => ({ value: item.id, label: `${item.name} (${item.product_code})` }))

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden p-6">
      <PageHeader
        title={t('nav_manufactureNew', 'New Build')}
        subtitle={t('mfg_newSubtitle', 'Make a product from raw materials - its cost and price go into inventory automatically')}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 xl:grid-cols-[400px_1fr]">
        {/* Raw materials */}
        <section className="card flex min-h-0 flex-col overflow-hidden p-4">
          <h2 className="mb-3 text-base font-bold text-navy-800">{t('nav_rawMaterials', 'Raw Materials')}</h2>
          <div className="relative mb-3">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder={t('mfg_searchMaterials', 'Search raw materials by name or code...')}
            />
          </div>
          {categories.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('')}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${!categoryFilter ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-200 text-slate-600 hover:bg-neutral-100'}`}
              >
                {t('mfg_allCategories', 'All')}
              </button>
              {categories.map(category => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setCategoryFilter(category)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${categoryFilter === category ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-200 text-slate-600 hover:bg-neutral-100'}`}
                >
                  {category}
                </button>
              ))}
            </div>
          )}

          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {filteredMaterials.map(item => {
              const onHand = stock[item.id] ?? 0
              return (
                <div key={item.id} className="flex items-center gap-3 rounded-lg border border-slate-100 bg-white p-3 shadow-sm">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-50">
                    {item.image_url
                      ? <img src={item.image_url} alt={item.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      : <Package size={20} className="text-slate-300" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p title={item.name} className="truncate text-xs font-bold text-navy-800">{item.name}</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">
                      {item.product_code}{item.category ? ` · ${item.category}` : ''}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                      {t('mfg_stock', 'Stock')}: <span className={onHand > 0 ? 'text-navy-800' : 'text-brand-red'}>{formatNum(onHand)}</span>
                      {item.unit ? ` ${item.unit}` : ''}
                    </p>
                  </div>
                  <button onClick={() => addMaterial(item)} className="btn-primary px-3 py-1.5 text-xs">
                    {t('mfg_add', 'Add')}
                  </button>
                </div>
              )
            })}
            {!loading && filteredMaterials.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-400">
                {materials.length === 0
                  ? t('mfg_noMaterialsYet', 'No raw materials yet. Add them on the Raw Materials page.')
                  : t('mfg_noMaterialsMatch', 'No raw materials match')}
              </div>
            )}
          </div>
        </section>

        <div className="min-h-0 space-y-5 overflow-y-auto pb-1 pr-1">
          {/* What is being made */}
          <section className="card p-5">
            <h2 className="mb-4 text-base font-bold text-navy-800">{t('mfg_whatMaking', 'What are you making?')}</h2>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_140px_170px]">
              <label className="block">
                <span className="label">{t('mfg_finishedProduct', 'Finished product')} <span className="text-brand-red">*</span></span>
                <div className="flex gap-2">
                  <SearchableSelect
                    className="min-w-0 flex-1"
                    value={form.product_id}
                    onChange={value => setForm(current => ({ ...current, product_id: value }))}
                    options={productOptions}
                    placeholder={t('mfg_chooseProduct', 'Choose a product...')}
                  />
                  <button type="button" onClick={() => setShowQuickAdd(true)} className="btn-secondary aspect-square px-3 text-brand-green" title={t('mfg_newProduct', 'New product')}>
                    <Plus size={18} />
                  </button>
                </div>
              </label>
              <label className="block">
                <span className="label">{t('mfg_qtyMade', 'Quantity made')} <span className="text-brand-red">*</span></span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  className="input"
                  value={form.output_qty}
                  onChange={event => setForm(current => ({ ...current, output_qty: event.target.value }))}
                />
              </label>
              <label className="block">
                <span className="label">{t('mfg_date', 'Date')}</span>
                <input
                  type="date"
                  className="input"
                  value={form.date}
                  onChange={event => setForm(current => ({ ...current, date: event.target.value }))}
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={loadRecipe}
                disabled={!form.product_id || loadingRecipe}
                className="btn-secondary inline-flex items-center gap-2 text-xs disabled:opacity-50"
              >
                <Reload size={15} /> {t('mfg_loadLastRecipe', 'Load last recipe')}
              </button>
              <span className="text-xs text-slate-500">{t('mfg_loadLastRecipeHint', 'Fills the materials and charges from the last time this product was built.')}</span>
            </div>
          </section>

          {/* Materials used */}
          <section className="card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-navy-800">{t('mfg_materialsUsed', 'Materials used')}</h2>
              {previewing && <span className="text-xs text-slate-400">{t('mfg_working', 'Working out cost...')}</span>}
            </div>
            <TableScroller className="overflow-x-auto rounded-lg border border-slate-100">
              <table className="w-full min-w-[760px] text-xs">
                <thead className="bg-white text-[11px] font-bold uppercase text-navy-800">
                  <tr className="whitespace-nowrap">
                    <th className="px-3 py-3 text-left">{t('mfg_material', 'Material')}</th>
                    <th className="px-3 py-3 text-right">{t('mfg_inStock', 'In stock')}</th>
                    <th className="px-3 py-3 text-right">{t('mfg_qty', 'Qty')}</th>
                    <th className="px-3 py-3 text-right">{t('mfg_unitCostCol', 'Unit cost')}</th>
                    <th className="px-3 py-3 text-right">{t('mfg_lineTotal', 'Total')}</th>
                    <th className="px-3 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {groups.map(group => (
                    <React.Fragment key={group.category || '-'}>
                      <tr className="bg-neutral-50">
                        <td colSpan={4} className="px-3 py-2 text-xs font-bold text-navy-800">
                          {group.category || t('mfg_uncategorised', 'Uncategorised')}
                        </td>
                        <td className="px-3 py-2 text-right text-xs font-bold text-navy-800">{formatCurr(group.total)}</td>
                        <td />
                      </tr>
                      {group.rows.map(line => (
                        <tr key={line.product_id} className="border-t border-slate-100">
                          <td className="px-3 py-2">
                            <p className="font-semibold text-navy-800">{line.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">{line.code}</p>
                          </td>
                          <td className={`px-3 py-2 text-right font-semibold ${line.short ? 'text-brand-red' : 'text-slate-600'}`}>
                            {formatNum(line.available)} {line.unit}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                className={`input w-24 py-1.5 text-right ${line.short ? 'border-brand-red' : ''}`}
                                value={line.qty || ''}
                                onChange={event => setLineQty(line.product_id, event.target.value)}
                              />
                              <span className="w-10 text-left text-slate-500">{line.unit}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">{formatCurr(line.unitCost)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-navy-800">{formatCurr(line.totalCost)}</td>
                          <td className="px-3 py-2 text-right">
                            <button type="button" onClick={() => removeLine(line.product_id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-brand-red" title={t('mfg_remove', 'Remove')}>
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                  {lines.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-10 text-center text-sm text-slate-400">
                        {t('mfg_addFromLeft', 'Add raw materials from the list on the left')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroller>
            {shortLines.length > 0 && (
              <p className="mt-3 flex items-center gap-2 text-xs font-semibold text-brand-red">
                <Warning size={15} /> {t('mfg_shortWarning', 'Not enough stock for')}: {shortLines.map(line => `${line.name} (${formatNum(line.available)}/${formatNum(line.qty)})`).join(', ')}
              </p>
            )}
          </section>

          {/* Labour and other costs */}
          <section className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-navy-800">{t('mfg_otherCosts', 'Labour & other costs')}</h2>
              <div className="flex flex-wrap gap-2">
                {[t('mfg_chargeLabour', 'Labour (Mistri)'), t('mfg_chargeTransport', 'Transport'), t('mfg_chargeOther', 'Other')].map(label => (
                  <button key={label} type="button" onClick={() => setCharges(current => [...current, newCharge(label)])} className="btn-secondary px-3 py-1.5 text-xs">
                    + {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              {charges.map(charge => (
                <div key={charge.key} className="grid grid-cols-[1fr_180px_40px] gap-2">
                  <input
                    className="input"
                    value={charge.label}
                    placeholder={t('mfg_chargeName', 'What was it for?')}
                    onChange={event => setCharges(current => current.map(item => item.key === charge.key ? { ...item, label: event.target.value } : item))}
                  />
                  <input
                    type="number"
                    min="0"
                    className="input text-right"
                    value={charge.amount}
                    placeholder="0"
                    onChange={event => setCharges(current => current.map(item => item.key === charge.key ? { ...item, amount: event.target.value } : item))}
                  />
                  <button type="button" onClick={() => setCharges(current => current.filter(item => item.key !== charge.key))} className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-brand-red" title={t('mfg_remove', 'Remove')}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {charges.length === 0 && <p className="text-xs text-slate-400">{t('mfg_noCharges', 'No extra costs')}</p>}
            </div>
            <p className="mt-3 text-xs text-slate-500">{t('mfg_chargesHint', 'These are added to the product cost. They are not recorded as an expense, so nothing is counted twice.')}</p>
          </section>

          {/* Cost and price */}
          <section className="card p-5">
            <h2 className="mb-4 text-base font-bold text-navy-800">{t('mfg_costAndPrice', 'Cost & price')}</h2>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">{t('mfg_materialCost', 'Material cost')}</dt><dd className="font-semibold text-navy-800">{formatCurr(totals.materialCost)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{t('mfg_extraCost', 'Labour & other')}</dt><dd className="font-semibold text-navy-800">{formatCurr(totals.extraCost)}</dd></div>
                <div className="flex justify-between border-t border-slate-100 pt-2"><dt className="font-semibold text-navy-800">{t('mfg_totalCost', 'Total cost')}</dt><dd className="font-bold text-navy-800">{formatCurr(totals.totalCost)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{t('mfg_unitCost', 'Cost per unit')} ({formatNum(totals.outputQty)})</dt><dd className="font-bold text-navy-800">{formatCurr(totals.unitCost)}</dd></div>
              </dl>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="label">{t('mfg_profitPct', 'Profit %')}</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="input"
                      value={priceMode === 'pct' ? form.profit_pct : String(profitPct)}
                      onChange={event => {
                        setPriceMode('pct')
                        setForm(current => ({ ...current, profit_pct: event.target.value }))
                      }}
                    />
                  </label>
                  <label className="block">
                    <span className="label">{t('mfg_sellingPrice', 'Selling price')} / {t('mfg_unit', 'unit')}</span>
                    <input
                      type="number"
                      min="0"
                      className="input"
                      value={priceMode === 'price' ? form.selling_price : String(sellingPrice || '')}
                      onChange={event => {
                        setPriceMode('price')
                        setForm(current => ({ ...current, selling_price: event.target.value }))
                      }}
                    />
                  </label>
                </div>
                <div className="flex justify-between rounded-lg bg-brand-green-soft px-3 py-2 text-sm">
                  <span className="font-semibold text-navy-800">{t('mfg_profitPerUnit', 'Profit per unit')}</span>
                  <span className={`font-bold ${profitPerUnit < 0 ? 'text-brand-red' : 'text-brand-green'}`}>{formatCurr(profitPerUnit)}</span>
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.update_product_price}
                    onChange={event => setForm(current => ({ ...current, update_product_price: event.target.checked }))}
                  />
                  <span>{t('mfg_updatePrice', "Update the product's DP and MRP to this cost and price")}</span>
                </label>
                {priceMode === 'pct' && Number(form.profit_pct) > 0 && totals.unitCost > 0 && (
                  <p className="text-xs text-slate-500">
                    {formatCurr(totals.unitCost)} + {formatNum(profitPct)}% = {formatCurr(priceFromProfitPct(totals.unitCost, profitPct))}
                  </p>
                )}
              </div>
            </div>

            <label className="mt-4 block">
              <span className="label">{t('mfg_notes', 'Notes')}</span>
              <input
                className="input"
                value={form.notes}
                onChange={event => setForm(current => ({ ...current, notes: event.target.value }))}
                placeholder={t('mfg_notesPlaceholder', 'Optional')}
              />
            </label>

            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={resetBuild} className="btn-secondary" disabled={saving}>
                {t('mfg_clear', 'Clear')}
              </button>
              <button type="button" onClick={save} className="btn-primary inline-flex items-center gap-2" disabled={saving || previewing}>
                <Factory size={17} /> {saving ? t('mfg_saving', 'Saving...') : t('mfg_buildAndAdd', 'Build & add to inventory')}
              </button>
            </div>
          </section>
        </div>
      </div>

      <Modal isOpen={showQuickAdd} onClose={() => setShowQuickAdd(false)} title={t('mfg_newProduct', 'New product')} size="sm">
        <div className="space-y-3">
          <label className="block">
            <span className="label">{t('mfg_productName', 'Product name')} <span className="text-brand-red">*</span></span>
            <input className="input" value={quickProduct.name} onChange={event => setQuickProduct(current => ({ ...current, name: event.target.value }))} placeholder="Khat - Shegun 6ft" />
          </label>
          <label className="block">
            <span className="label">{t('mfg_productCode', 'Product code')} <span className="text-brand-red">*</span></span>
            <input className="input font-mono" value={quickProduct.product_code} onChange={event => setQuickProduct(current => ({ ...current, product_code: event.target.value }))} placeholder="KHAT-001" />
          </label>
          <label className="block">
            <span className="label">{t('mfg_category', 'Category')}</span>
            <input className="input" value={quickProduct.category} onChange={event => setQuickProduct(current => ({ ...current, category: event.target.value }))} placeholder="Bed" />
          </label>
          <p className="text-xs text-slate-500">{t('mfg_quickAddHint', 'Its cost and price are filled in by the build.')}</p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowQuickAdd(false)} className="btn-secondary">{t('mfg_cancel', 'Cancel')}</button>
            <button type="button" onClick={saveQuickProduct} className="btn-primary" disabled={addingProduct}>{t('mfg_add', 'Add')}</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
