import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CalendarDotsIcon as CalendarDays,
  ChartBarIcon as ChartBar,
  ClockIcon as Clock,
  CoinsIcon as Coins,
  CubeIcon as Cube,
  FactoryIcon as Factory,
  HammerIcon as Hammer,
  PackageIcon as Package,
  PlusIcon as Plus,
  StackIcon as Stack,
  TableIcon as Table,
  TrendUpIcon as TrendUp,
  WarningCircleIcon as WarningCircle,
} from '@phosphor-icons/react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts'
import StatCard from '../../components/StatCard'
import { useAuth } from '../../context/AuthContext'
import { useLang } from '../../context/LanguageContext'
import { moneyAxisFormatter, seriesPeak } from '../../lib/chartAxis'
import { buildFigures, dashRangeDates, DASH_RANGES, type DashRange } from '../../lib/manufactureDashboard'
import { canReach } from '../../lib/permissions'
import { getManufactureSummary, type ManufactureSummary } from '../../services/manufacture.services'

// The chart's two series, checked with the dataviz palette validator (blue and
// orange, categorical slots 1 and 2: both pass lightness, chroma and
// colour-blind separation on white). Orange is under 3:1 against white, which
// is why the chart has a table view and every value is in the tooltip.
const MATERIAL_FILL = '#257de0'
const EXTRA_FILL = '#f47230'

type MonthBar = { key: string; label: string; year: number; month: number; builds: number; material: number; extra: number }

type SegmentProps = { x?: number; y?: number; width?: number; height?: number; fill?: string; payload?: MonthBar }

/**
 * A stacked segment with a white 2px edge, so the two parts of a bar read as
 * two, and a rounded top only where it is the top of the bar - the material
 * segment is the top in a month that had no labour.
 */
function segmentShape(isTop: (row: MonthBar) => boolean) {
  return function Segment({ x = 0, y = 0, width = 0, height = 0, fill, payload }: SegmentProps) {
    if (height <= 0 || width <= 0) return <g />
    const r = payload && isTop(payload) ? Math.min(4, width / 2, height) : 0
    const d = r > 0
      ? `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`
      : `M${x},${y + height} L${x},${y} L${x + width},${y} L${x + width},${y + height} Z`
    return <path d={d} fill={fill} stroke="#ffffff" strokeWidth={2} />
  }
}

const materialShape = segmentShape(row => row.extra <= 0)
const extraShape = segmentShape(() => true)

/**
 * Manufacture Dashboard: what was built in a period and what it cost, plus
 * where stock stands now - built goods on the shelf, raw material and what is
 * about to run out.
 */
export default function ManufactureDashboard() {
  const { t, formatCurr, formatNum, formatDateShort, monthName, monthShort } = useLang()
  const { profile } = useAuth()
  const navigate = useNavigate()
  const reach = (path: string) => canReach(profile?.role, profile?.permissions, path)

  const [rangeType, setRangeType] = useState<DashRange>('thisMonth')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [data, setData] = useState<ManufactureSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showTable, setShowTable] = useState(false)
  const request = useRef(0)

  const range = useMemo(
    () => dashRangeDates(rangeType, { from: customFrom, to: customTo }),
    [rangeType, customFrom, customTo]
  )

  useEffect(() => {
    // Only the latest answer is shown: switching the period twice quickly must
    // not let the first, slower reply land on top of the second.
    const id = ++request.current
    setLoading(true)
    setError('')
    getManufactureSummary(range)
      .then(summary => { if (id === request.current) setData(summary) })
      .catch(failure => {
        if (id === request.current) setError(failure instanceof Error ? failure.message : t('mfgd_loadFailed', 'Could not load the dashboard'))
      })
      .finally(() => { if (id === request.current) setLoading(false) })
  }, [range, t])

  const bars: MonthBar[] = useMemo(() => (data?.monthly ?? []).map(row => {
    const [year, month] = row.month.split('-').map(Number)
    return {
      key: row.month,
      label: monthShort(month),
      year,
      month,
      builds: row.builds,
      material: row.material_cost,
      extra: row.extra_cost,
    }
  }), [data, monthShort])

  const axis = useMemo(
    () => moneyAxisFormatter(seriesPeak(bars, row => row.material + row.extra), { symbol: '', locale: 'en-US' }),
    [bars]
  )

  const rangeText = range.from || range.to
    ? `${range.from ? formatDateShort(range.from) : '…'} - ${range.to ? formatDateShort(range.to) : '…'}`
    : t('mfgd_rangeAll', 'All Time')

  const buildsWord = (count: number) => (count === 1 ? t('mfgd_buildOne', 'build') : t('mfg_builds', 'builds'))

  const materialLabel = t('mfgd_materialCost', 'Material cost')
  const extraLabel = t('mfgd_extraCost', 'Labour & other')

  const renderTooltip = ({ active, payload }: TooltipProps<number, string>) => {
    const row = payload?.[0]?.payload as MonthBar | undefined
    if (!active || !row) return null
    return (
      <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-sm">
        <p className="mb-1 font-semibold text-navy-900">{monthName(row.month)} {formatNum(row.year).replace(/,/g, '')}</p>
        <p className="flex items-center justify-between gap-4 text-neutral-700">
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: MATERIAL_FILL }} />{materialLabel}</span>
          <span className="font-semibold tabular-nums text-navy-900">{formatCurr(row.material)}</span>
        </p>
        <p className="flex items-center justify-between gap-4 text-neutral-700">
          <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: EXTRA_FILL }} />{extraLabel}</span>
          <span className="font-semibold tabular-nums text-navy-900">{formatCurr(row.extra)}</span>
        </p>
        <p className="mt-1 flex items-center justify-between gap-4 border-t border-slate-100 pt-1 text-neutral-700">
          <span>{t('mfgd_totalCost', 'Total cost')} · {formatNum(row.builds)} {buildsWord(row.builds)}</span>
          <span className="font-semibold tabular-nums text-navy-900">{formatCurr(row.material + row.extra)}</span>
        </p>
      </div>
    )
  }

  if (!data && loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-900 border-t-transparent" />
      </div>
    )
  }

  const totals = data?.totals
  const figures = totals ? buildFigures(totals) : null
  const materials = data?.materials
  const dash = '—'

  return (
    <div className="min-h-full p-6">
      <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-navy-900">
            {t('mfgd_title', 'Manufacture Dashboard')}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            {t('mfgd_subtitle', 'What you built, what it cost, and where your stock stands.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <select
            className="input h-9 w-40 text-xs font-semibold"
            value={rangeType}
            onChange={event => setRangeType(event.target.value as DashRange)}
            aria-label={t('mfgd_rangeLabel', 'Period')}
          >
            {DASH_RANGES.map(option => <option key={option.value} value={option.value}>{t(option.key, option.label)}</option>)}
          </select>
          <div className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
            <span>{rangeText}</span>
            <CalendarDays size={14} className="text-slate-400" />
          </div>
          {rangeType === 'custom' && (
            <>
              <input type="date" className="input h-9 w-36 text-xs" value={customFrom} onChange={event => setCustomFrom(event.target.value)} aria-label={t('mfgd_from', 'From')} />
              <input type="date" className="input h-9 w-36 text-xs" value={customTo} min={customFrom || undefined} onChange={event => setCustomTo(event.target.value)} aria-label={t('mfgd_to', 'To')} />
            </>
          )}
          {reach('/manufacture/new') && (
            <button type="button" onClick={() => navigate('/manufacture/new')} className="btn-primary inline-flex h-9 items-center gap-2 text-xs">
              <Plus size={14} /> {t('nav_manufactureNew', 'New Build')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
        {/* Row 1 - the period: what was made and what it cost. */}
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title={t('mfgd_builds', 'Builds')}
            value={totals ? formatNum(totals.builds) : dash}
            icon={<Hammer size={18} weight="duotone" />}
            subtitle={totals ? `${formatNum(totals.units)} ${totals.units === 1 ? t('mfgd_unitMade', 'unit made') : t('mfgd_unitsMade', 'units made')}` : undefined}
          />
          <StatCard
            title={t('mfgd_totalCost', 'Total cost')}
            value={totals ? formatCurr(totals.total_cost) : dash}
            icon={<Coins size={18} weight="duotone" />}
            footer={totals ? (
              <p className="text-[11px] leading-snug text-neutral-500">
                {t('mfgd_materials', 'Materials')} {formatCurr(totals.material_cost)} · {t('mfgd_extraShort', 'Labour & other')} {formatCurr(totals.extra_cost)}
              </p>
            ) : undefined}
          />
          <StatCard
            title={t('mfgd_avgUnitCost', 'Average cost per unit')}
            value={figures?.unitCost != null ? formatCurr(figures.unitCost) : dash}
            icon={<Cube size={18} weight="duotone" />}
            subtitle={figures?.extraPct != null ? `${formatNum(figures.extraPct)}% ${t('mfgd_extraShare', 'of the cost is labour & other')}` : t('mfgd_nothingBuilt', 'Nothing built in this period')}
          />
          <StatCard
            title={t('mfgd_expectedProfit', 'Expected profit')}
            value={totals && totals.builds > 0 ? formatCurr(figures?.expectedProfit ?? 0) : dash}
            icon={<TrendUp size={18} weight="duotone" />}
            color={figures && figures.expectedProfit < 0 ? 'red' : 'green'}
            valueClassName={figures && totals && totals.builds > 0 ? (figures.expectedProfit < 0 ? 'text-brand-red' : 'text-brand-green') : undefined}
            subtitle={figures?.profitPct != null ? `${formatNum(figures.profitPct)}% ${t('mfgd_onCost', 'on cost, at the prices set')}` : undefined}
          />
        </div>

        {/* Row 2 - where things stand now, whatever the period. */}
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title={t('mfgd_soldOrUsed', 'Sold or used')}
            value={totals ? `${formatNum(totals.units_out)} / ${formatNum(totals.units)}` : dash}
            icon={<Package size={18} weight="duotone" />}
            subtitle={t('mfgd_soldOrUsedSub', 'Of the units made in this period')}
            progress={figures?.soldPct ?? undefined}
          />
          <StatCard
            title={t('mfgd_builtStock', 'Built goods in stock')}
            value={data ? formatCurr(data.built_stock.value) : dash}
            icon={<Factory size={18} weight="duotone" />}
            subtitle={data ? `${formatNum(data.built_stock.units)} ${data.built_stock.units === 1 ? t('mfgd_unitAtCost', 'unit now, at build cost') : t('mfgd_unitsAtCost', 'units now, at build cost')}` : undefined}
          />
          <StatCard
            title={t('mfgd_materialStock', 'Raw material stock')}
            value={materials ? formatCurr(materials.stock_value) : dash}
            icon={<Stack size={18} weight="duotone" />}
            subtitle={materials ? `${formatNum(materials.count)} ${t('mfgd_materialsCount', 'materials')} · ${formatNum(materials.out_of_stock)} ${t('mfgd_outOfStock', 'out of stock')}` : undefined}
          />
          <StatCard
            title={t('mfgd_runningLow', 'Running low')}
            value={materials ? formatNum(materials.running_low_total) : dash}
            icon={<WarningCircle size={18} weight="duotone" />}
            color={materials && materials.running_low_total > 0 ? 'red' : 'default'}
            valueClassName={materials && materials.running_low_total > 0 ? 'text-brand-red' : undefined}
            subtitle={materials ? `${t('mfgd_runningLowSub1', 'Out, or under')} ${formatNum(materials.low_cover_days)} ${t('mfgd_runningLowSub2', 'days left at recent use')}` : undefined}
          />
        </div>

        {/* Row 3 - the cost trend, and what to buy next. */}
        <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="card p-5">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-navy-900">{t('mfgd_costByMonth', 'Build cost by month')}</h2>
                <p className="text-xs text-neutral-500">{t('mfgd_last6', 'Last 6 months')}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5 text-xs text-neutral-700"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: MATERIAL_FILL }} />{materialLabel}</span>
                <span className="flex items-center gap-1.5 text-xs text-neutral-700"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: EXTRA_FILL }} />{extraLabel}</span>
                <button
                  type="button"
                  onClick={() => setShowTable(value => !value)}
                  className="btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-xs"
                  aria-pressed={showTable}
                >
                  {showTable ? <ChartBar size={14} /> : <Table size={14} />}
                  {showTable ? t('mfgd_showChart', 'Chart') : t('mfgd_showTable', 'Table')}
                </button>
              </div>
            </div>

            {showTable ? (
              <div className="overflow-x-auto rounded-lg border border-slate-100">
                <table className="w-full text-xs">
                  <thead className="bg-neutral-50 text-[11px] font-bold uppercase text-navy-800">
                    <tr>
                      <th className="px-3 py-2 text-left">{t('mfgd_month', 'Month')}</th>
                      <th className="px-3 py-2 text-right">{t('mfgd_builds', 'Builds')}</th>
                      <th className="px-3 py-2 text-right">{materialLabel}</th>
                      <th className="px-3 py-2 text-right">{extraLabel}</th>
                      <th className="px-3 py-2 text-right">{t('mfgd_totalCost', 'Total cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bars.map(row => (
                      <tr key={row.key} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-semibold text-navy-800">{row.label} {formatNum(row.year).replace(/,/g, '')}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatNum(row.builds)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurr(row.material)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurr(row.extra)}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-navy-900">{formatCurr(row.material + row.extra)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={bars} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6B7280' }} interval={0} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#6B7280' }} axisLine={false} tickLine={false} tickFormatter={axis} width={52} />
                  <Tooltip content={renderTooltip} cursor={{ fill: '#F3F4F6' }} allowEscapeViewBox={{ x: false, y: true }} />
                  <Bar dataKey="material" name={materialLabel} stackId="cost" fill={MATERIAL_FILL} maxBarSize={36} shape={materialShape} isAnimationActive={false} />
                  <Bar dataKey="extra" name={extraLabel} stackId="cost" fill={EXTRA_FILL} maxBarSize={36} shape={extraShape} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </section>

          <section className="card flex flex-col overflow-hidden p-0">
            <div className="flex items-start justify-between gap-3 p-5 pb-3">
              <div>
                <h2 className="text-sm font-bold text-navy-900">{t('mfgd_runningLow', 'Running low')}</h2>
                <p className="text-xs text-neutral-500">
                  {materials
                    ? `${t('mfgd_lowExplain1', 'At the rate builds used them in the last')} ${formatNum(materials.usage_window_days)} ${t('mfgd_lowExplain2', 'days')}`
                    : ''}
                </p>
              </div>
              {reach('/manufacture/materials') && (
                <Link to="/manufacture/materials" className="btn-secondary h-8 shrink-0 px-3 text-xs">{t('nav_rawMaterials', 'Raw Materials')}</Link>
              )}
            </div>
            {materials && materials.running_low.length > 0 ? (
              <ul className="divide-y divide-slate-100 px-5 pb-3">
                {materials.running_low.map(item => (
                  <li key={item.product_id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-800" title={item.product_name}>{item.product_name}</p>
                      <p className="text-[11px] text-neutral-500">
                        {t('mfgd_inStock', 'In stock')} {formatNum(item.available_qty)} {item.unit}
                        {item.used_qty > 0 && ` · ${t('mfgd_used', 'used')} ${formatNum(item.used_qty)} ${item.unit}`}
                      </p>
                    </div>
                    {item.days_left <= 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                        <WarningCircle size={12} weight="bold" /> {t('mfgd_out', 'Out')}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        <Clock size={12} weight="bold" /> {formatNum(item.days_left)} {t('mfgd_daysLeft', 'days left')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-neutral-500">{t('mfgd_nothingLow', 'Nothing is running low.')}</p>
            )}
            {materials && materials.running_low_total > materials.running_low.length && (
              <p className="px-5 pb-4 text-[11px] text-neutral-500">
                {t('mfgd_andMore', 'And')} {formatNum(materials.running_low_total - materials.running_low.length)} {t('mfgd_more', 'more')}
              </p>
            )}
          </section>
        </div>

        {/* Row 4 - what was made, what went into it, and the latest builds. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <section className="card overflow-hidden p-0">
            <div className="p-5 pb-3">
              <h2 className="text-sm font-bold text-navy-900">{t('mfgd_topProducts', 'Most built products')}</h2>
              <p className="text-xs text-neutral-500">{t('mfgd_byUnits', 'By units made this period')}</p>
            </div>
            {data && data.top_products.length > 0 ? (
              <table className="w-full text-xs">
                <thead className="text-[11px] font-bold uppercase text-navy-800">
                  <tr>
                    <th className="px-5 py-2 text-left">{t('mfg_product', 'Product')}</th>
                    <th className="px-2 py-2 text-right">{t('mfg_qty', 'Qty')}</th>
                    <th className="px-5 py-2 text-right">{t('mfg_unitCost', 'Cost per unit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_products.map(row => (
                    <tr key={row.product_id} className="border-t border-slate-100">
                      <td className="max-w-[160px] px-5 py-2">
                        <p className="truncate font-semibold text-navy-800" title={row.product_name}>{row.product_name}</p>
                        <p className="text-[11px] text-neutral-500">{formatNum(row.builds)} {buildsWord(row.builds)}</p>
                      </td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatNum(row.units)}</td>
                      <td className="px-5 py-2 text-right tabular-nums">{formatCurr(row.units > 0 ? row.total_cost / row.units : 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-5 pb-5 text-sm text-neutral-500">{t('mfgd_nothingBuilt', 'Nothing built in this period')}</p>
            )}
          </section>

          <section className="card overflow-hidden p-0">
            <div className="p-5 pb-3">
              <h2 className="text-sm font-bold text-navy-900">{t('mfgd_topMaterials', 'Most used materials')}</h2>
              <p className="text-xs text-neutral-500">{t('mfgd_byCost', 'By cost this period')}</p>
            </div>
            {data && data.top_materials.length > 0 ? (
              <table className="w-full text-xs">
                <thead className="text-[11px] font-bold uppercase text-navy-800">
                  <tr>
                    <th className="px-5 py-2 text-left">{t('mfgd_material', 'Material')}</th>
                    <th className="px-2 py-2 text-right">{t('mfg_qty', 'Qty')}</th>
                    <th className="px-5 py-2 text-right">{t('mfgd_cost', 'Cost')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top_materials.map(row => (
                    <tr key={row.product_id} className="border-t border-slate-100">
                      <td className="max-w-[160px] truncate px-5 py-2 font-semibold text-navy-800" title={row.product_name}>{row.product_name}</td>
                      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{formatNum(row.qty)} {row.unit}</td>
                      <td className="px-5 py-2 text-right font-semibold tabular-nums">{formatCurr(row.total_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-5 pb-5 text-sm text-neutral-500">{t('mfgd_nothingUsed', 'No materials used in this period')}</p>
            )}
          </section>

          <section className="card overflow-hidden p-0 lg:col-span-2 xl:col-span-1">
            <div className="flex items-start justify-between gap-3 p-5 pb-3">
              <div>
                <h2 className="text-sm font-bold text-navy-900">{t('mfgd_recent', 'Latest builds')}</h2>
                <p className="text-xs text-neutral-500">{t('mfgd_recentSub', 'The five most recent')}</p>
              </div>
              {reach('/manufacture/list') && (
                <Link to="/manufacture/list" className="btn-secondary h-8 shrink-0 px-3 text-xs">{t('mfgd_viewAll', 'View all')}</Link>
              )}
            </div>
            {data && data.recent.length > 0 ? (
              <ul className="divide-y divide-slate-100 px-5 pb-3">
                {data.recent.map(entry => (
                  <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy-800" title={entry.product_name}>
                        {formatNum(entry.output_qty)} × {entry.product_name}
                      </p>
                      <p className="text-[11px] text-neutral-500"><span className="font-mono">{entry.doc_no}</span> · {formatDateShort(entry.date)}</p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-navy-900">{formatCurr(entry.total_cost)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-neutral-500">{t('mfgd_noBuilds', 'No builds yet.')}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
