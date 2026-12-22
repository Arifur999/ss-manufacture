import { http } from '../lib/httpClient'
import type { LeadStatus, RecipientKind } from '../lib/leadBook'

/**
 * SMS campaigns sent from the Campaign page.
 *
 * The server keeps every campaign and who it went to, so the history, its
 * result (who bought afterwards) and a scheduled send survive a reload and
 * show on every computer - unlike the old history kept in the browser.
 */
export type CampaignStatus = 'scheduled' | 'sending' | 'completed' | 'failed' | 'cancelled'

export type Campaign = {
  id: string
  name: string
  message: string
  status: CampaignStatus
  scheduled_at: string | null
  sent_at: string | null
  recipient_count: number
  success_count: number
  failed_count: number
  lead_count: number
  credits_reserved: number
  credits_used: number
  error: string
  created_at: string
  /** Leads it reached who bought afterwards, and what they spent. */
  bought: number
  sales: number
}

export type CampaignFailure = {
  id: string
  created_at: string
  recipient_count: number
  credits_used: number
  response: string
}

export type CampaignBook = {
  balance: number
  stats: { sent_today: number; campaigns_this_month: number; delivery_rate: number }
  campaigns: Campaign[]
  failures: CampaignFailure[]
}

export type CampaignLead = {
  phone: string
  name: string
  delivery: 'pending' | 'sent' | 'failed' | 'skipped'
  status: LeadStatus
  offers: number
  bought: boolean
  invoice_no: string
  sale_amount: number
}

export type CampaignDetail = Omit<Campaign, 'bought' | 'sales'> & { bought: number; sales: number; leads: CampaignLead[] }

export type CampaignPayload = {
  name?: string
  message: string
  recipients: { phone: string; name?: string; kind: RecipientKind }[]
  /** ISO time; leave out to send now. */
  scheduled_at?: string
}

export type CampaignResult = { campaign: Omit<Campaign, 'bought' | 'sales'>; balance: number }

export const getCampaigns = () => http.get<CampaignBook>('/campaigns')
export const getCampaign = (id: string) => http.get<CampaignDetail>(`/campaigns/${id}`)
export const createCampaign = (payload: CampaignPayload) => http.post<CampaignResult>('/campaigns', payload)
export const cancelCampaign = (id: string) => http.post<CampaignResult>(`/campaigns/${id}/cancel`)
