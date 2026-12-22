import React, { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  ArmchairIcon as Armchair,
  MagnifyingGlassIcon as Search,
  MapPinIcon as MapPin,
  PhoneIcon as Phone,
} from '@phosphor-icons/react'
import { useLang } from '../context/LanguageContext'
import { catalogCategories, CATALOG_SORTS, filterCatalog, type CatalogSort } from '../lib/customerCatalog'
import { getPublicCatalog, type PublicCatalog as Catalog } from '../services/catalog.services'

const PAGE = 60

/**
 * The page a customer opens from the shop's product link (/shop/<token>).
 *
 * No sign-in, no menu and no link into the app: it shows the shop's products
 * at their selling price, with search, a category filter and sorting, and
 * nothing else. What it may show is decided by the server; this only lays it
 * out.
 */
export default function PublicCatalog() {
  const { token = '' } = useParams()
  const { t, lang, setLang, formatCurr, formatNum } = useLang()

  const [data, setData] = useState<Catalog | null>(null)
  const [failed, setFailed] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [sort, setSort] = useState<CatalogSort>('newest')
  const [inStockOnly, setInStockOnly] = useState(false)
  const [shown, setShown] = useState({ key: '', count: PAGE })
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    let live = true
    getPublicCatalog(token)
      .then(catalog => { if (live) setData(catalog) })
      .catch(error => {
        if (live) setFailed(error instanceof Error ? error.message : 'This product link is not active.')
      })
    return () => { live = false }
  }, [token])

  const shopName = data
    ? (lang === 'bn' ? data.shop.name_bn || data.shop.name_en : data.shop.name_en || data.shop.name_bn)
    : ''

  useEffect(() => {
    if (!shopName) return
    const previous = document.title
    document.title = shopName
    return () => { document.title = previous }
  }, [shopName])

  const categories = useMemo(() => catalogCategories(data?.items ?? []), [data])
  const results = useMemo(
    () => filterCatalog(data?.items ?? [], { search, category, sort, inStockOnly }),
    [data, search, category, sort, inStockOnly]
  )

  // "Show more" starts again from the first page whenever the filters change.
  const filterKey = JSON.stringify([search, category, sort, inStockOnly])
  const count = shown.key === filterKey ? shown.count : PAGE
  const visible = results.slice(0, count)

  const languageSwitch = (
    <div className="flex shrink-0 items-center rounded-full border border-slate-200 bg-white p-0.5 text-xs font-semibold">
      {(['en', 'bn'] as const).map(option => (
        <button
          key={option}
          type="button"
          onClick={() => setLang(option)}
          className={`rounded-full px-3 py-1 ${lang === option ? 'bg-navy-900 text-white' : 'text-neutral-600'}`}
          aria-pressed={lang === option}
        >
          {option === 'en' ? 'EN' : 'বাংলা'}
        </button>
      ))}
    </div>
  )

  if (failed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <Armchair size={40} className="mx-auto text-neutral-400" weight="duotone" />
          <h1 className="mt-3 text-lg font-semibold text-navy-900">{t('cat_notActiveTitle', 'This link is not available')}</h1>
          <p className="mt-2 text-sm text-neutral-500">{t('cat_notActiveBody', 'The shop may have turned it off or sent a new one. Please ask the shop for the latest link.')}</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-900 border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-start gap-3 px-4 pt-4">
          {data.shop.logo_url && (
            <img src={data.shop.logo_url} alt="" className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover" />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold text-navy-900">{shopName}</h1>
            <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-neutral-500">
              {data.shop.phone && (
                <a href={`tel:${data.shop.phone.split(',')[0].trim()}`} className="inline-flex items-center gap-1 hover:text-navy-900">
                  <Phone size={12} /> {data.shop.phone}
                </a>
              )}
              {data.shop.address && (
                <span className="inline-flex items-center gap-1"><MapPin size={12} /> {data.shop.address}</span>
              )}
            </p>
          </div>
          {languageSwitch}
        </div>

        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pl-9"
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder={t('cat_search', 'Search products...')}
              aria-label={t('cat_search', 'Search products...')}
            />
          </div>
          <select className="input w-auto min-w-[150px]" value={category} onChange={event => setCategory(event.target.value)} aria-label={t('cat_category', 'Category')}>
            <option value="">{t('cat_allCategories', 'All categories')}</option>
            {categories.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <select className="input w-auto min-w-[170px]" value={sort} onChange={event => setSort(event.target.value as CatalogSort)} aria-label={t('cat_sort', 'Sort')}>
            {CATALOG_SORTS.map(option => <option key={option.value} value={option.value}>{t(option.key, option.label)}</option>)}
          </select>
          <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-neutral-700">
            <input type="checkbox" checked={inStockOnly} onChange={event => setInStockOnly(event.target.checked)} />
            {t('cat_inStockOnly', 'In stock only')}
          </label>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5">
        <p className="mb-3 text-xs text-neutral-500">{formatNum(results.length)} {t('cat_products', 'products')}</p>

        {results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-neutral-500">
            {data.items.length === 0 ? t('cat_empty', 'No products to show yet.') : t('cat_noMatch', 'No products match your search.')}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {visible.map(item => (
              <article key={item.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex aspect-square items-center justify-center bg-neutral-100">
                  {item.image_url && !brokenImages.has(item.id) ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={() => setBrokenImages(current => new Set(current).add(item.id))}
                    />
                  ) : (
                    <Armchair size={44} className="text-neutral-300" weight="duotone" />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-3">
                  {item.category && <p className="truncate text-[11px] font-medium uppercase tracking-wide text-neutral-500">{item.category}</p>}
                  <h2 className="line-clamp-2 text-sm font-semibold text-navy-900" title={item.name}>{item.name}</h2>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-neutral-500">
                    {item.product_code}{item.size ? ` · ${item.size}` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-3">
                    <p className="text-base font-bold tabular-nums text-navy-900 sm:text-lg">
                      {item.price > 0 ? formatCurr(item.price) : <span className="text-sm font-semibold text-neutral-600">{t('cat_askPrice', 'Ask for price')}</span>}
                    </p>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.in_stock ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {item.in_stock ? t('cat_inStock', 'In stock') : t('cat_outOfStock', 'Out of stock')}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {results.length > visible.length && (
          <div className="mt-5 text-center">
            <button type="button" className="btn-secondary" onClick={() => setShown({ key: filterKey, count: count + PAGE })}>
              {t('cat_showMore', 'Show more')} ({formatNum(results.length - visible.length)})
            </button>
          </div>
        )}

        <p className="mt-8 text-center text-xs text-neutral-400">
          {t('cat_footer', 'Prices can change. Please contact the shop to order.')}
        </p>
      </main>
    </div>
  )
}
