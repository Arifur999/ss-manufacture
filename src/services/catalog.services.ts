import { http } from '../lib/httpClient'
import type { CatalogItem } from '../lib/customerCatalog'

// The shop's public product link. Staff manage it from Inventory; customers
// open /shop/<token> with no sign-in and see products and selling prices only.

export type PublicShop = { name_en: string; name_bn: string; phone: string; address: string; logo_url: string }
export type PublicCatalog = { shop: PublicShop; items: CatalogItem[] }

export const getShareLink = () => http.get<{ token: string | null }>('/catalog/share')

/** Turns the link on, or replaces it - the old link stops working. */
export const createShareLink = () => http.post<{ token: string }>('/catalog/share')

export const stopShareLink = () => http.delete<{ token: null }>('/catalog/share')

export const getPublicCatalog = (token: string) =>
  http.get<PublicCatalog>(`/catalog/public/${encodeURIComponent(token)}`)

/** The address to send a customer. Same site, a page with no way into the app. */
export const shareUrl = (token: string) => `${window.location.origin}/shop/${token}`
