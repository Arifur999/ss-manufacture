import { http } from '../lib/httpClient'
import type { LeadNumber, LeadVisit, LeadStatus } from '../lib/leadBook'

/**
 * A prospect nobody has sold to yet.
 *
 * Each row is one VISIT. The same number may be visited again; what happened
 * to the number itself (offers, stopped, bought) lives once per number and
 * comes with the book.
 */
export type Lead = LeadVisit

export type LeadPayload = {
  date?: string
  category?: string
  organization?: string
  designation?: string
  name?: string
  phone: string
  address?: string
  notes?: string
  employee_id?: string | null
}

/** A number with the status the server worked out from it and the offer limit. */
export type LeadNumberRow = LeadNumber & { status: LeadStatus }

export type LeadBook = {
  visits: LeadVisit[]
  numbers: LeadNumberRow[]
  offer_limit: number
  /** Who is looking: a manager sees and does everything; staff see their own. */
  me: { manager: boolean; employee: { id: string; name: string } | null }
}

export type LeadSale = { id: string; invoice_no: string; date: string; net_amount: number | string }

export type LeadOffer = { campaign_id: string; name: string; sent_at: string | null }

/** Everything known about one number, for the repeat popup and the View popup. */
export type LeadNumberDetail = {
  phone: string
  customer: { id: string; name: string } | null
  number: LeadNumber | null
  offer_limit: number
  /** Visits staff did not make come back with only date and who; hidden is set on those. */
  visits: (LeadVisit & { hidden?: boolean })[]
  offers: LeadOffer[]
  sales: LeadSale[]
}

/** The plain list, kept as it was for the phone app. */
export const getLeads = () => http.get<Lead[]>('/leads')
export const getLeadBook = () => http.get<LeadBook>('/leads/book')
export const getLeadNumber = (phone: string) => http.get<LeadNumberDetail>(`/leads/numbers/${encodeURIComponent(phone)}`)

export const createLead = (payload: LeadPayload) => http.post<Lead>('/leads', payload)
export const updateLead = (id: string, payload: Partial<LeadPayload>) => http.patch<Lead>(`/leads/${id}`, payload)
export const deleteLead = (id: string) => http.delete<{ message: string }>(`/leads/${id}`)

export const markLeadCustomer = (phone: string) => http.post<LeadNumber>(`/leads/numbers/${encodeURIComponent(phone)}/customer`)
export const stopLeadOffers = (phone: string) => http.post<LeadNumber>(`/leads/numbers/${encodeURIComponent(phone)}/stop`)
export const resumeLeadOffers = (phone: string) => http.post<LeadNumber>(`/leads/numbers/${encodeURIComponent(phone)}/resume`)
export const setOfferLimit = (offerLimit: number) => http.put<{ offer_limit: number }>('/leads/offer-limit', { offer_limit: offerLimit })
