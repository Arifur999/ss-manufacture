import { api, http } from '../lib/httpClient'

// Manufacture: build a finished product from raw materials. Transactional on
// the server (stock out, stock in, prices), so this goes straight to the API
// rather than through the supabase shim.

export type MaterialInput = { product_id: string; qty: number }
export type ChargeInput = { label: string; amount: number }

/** One raw material, costed against the batches as they stand right now. */
export type MaterialPreview = {
  product_id: string
  product_code: string
  product_name: string
  category: string
  unit: string
  qty: number
  available_qty: number
  /** How many more are needed than are in stock. A build with any is refused. */
  shortfall: number
  unit_cost: number
  total_cost: number
}

export type ManufactureCostLayer = {
  id: string
  inventory_batch_id: string | null
  qty: number
  dp_price: number | string
  cost_amount: number | string
}

export type ManufactureMaterial = {
  id: string
  product_id: string
  product_code: string
  product_name: string
  category: string
  unit: string
  qty: number
  unit_cost: number | string
  total_cost: number | string
  cost_layers?: ManufactureCostLayer[]
}

export type ManufactureCharge = { id: string; label: string; amount: number | string }

export type ManufactureEntry = {
  id: string
  doc_no: string
  date: string
  product_id: string
  product_code: string
  product_name: string
  output_qty: number
  material_cost: number | string
  extra_cost: number | string
  total_cost: number | string
  unit_cost: number | string
  profit_pct: number | string
  selling_price: number | string
  update_product_price: boolean
  notes: string
  created_at: string
  materials: ManufactureMaterial[]
  charges: ManufactureCharge[]
  inventory_batch?: { received_qty: number; remaining_qty: number } | null
}

export type CreateManufacturePayload = {
  date: string
  product_id: string
  output_qty: number
  materials: MaterialInput[]
  charges?: ChargeInput[]
  profit_pct?: number
  selling_price?: number
  update_product_price?: boolean
  notes?: string
}

export type LastRecipe = {
  doc_no: string
  date: string
  output_qty: number
  profit_pct: number
  materials: MaterialInput[]
  charges: ChargeInput[]
} | null

export const previewManufacture = (materials: MaterialInput[]) =>
  http.post<MaterialPreview[]>('/manufacture/preview', { materials })

export const createManufacture = (payload: CreateManufacturePayload) =>
  http.post<ManufactureEntry>('/manufacture', payload)

// One page of builds plus the total, through `api` so `meta` survives.
export const getManufacturePage = async (options: { page: number; limit: number; search?: string; from?: string; to?: string }) => {
  const params = new URLSearchParams({ page: String(options.page), limit: String(options.limit) })
  if (options.search) params.set('search', options.search)
  if (options.from) params.set('from', options.from)
  if (options.to) params.set('to', options.to)
  const response = await api.get(`/manufacture?${params.toString()}`)
  const rows = (response.data?.data || []) as ManufactureEntry[]
  return { rows, total: Number(response.data?.meta?.total ?? rows.length) }
}

export const getManufacture = (id: string) => http.get<ManufactureEntry>(`/manufacture/${id}`)

export const getLastRecipe = (productId: string) => http.get<LastRecipe>(`/manufacture/last-recipe/${productId}`)

export const deleteManufacture = (id: string) => http.delete<{ id: string }>(`/manufacture/${id}`)
