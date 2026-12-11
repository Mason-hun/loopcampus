import { getStoredAccessToken } from '../auth/auth-api'
import { EXCHANGE_METHODS } from '../listings/listings-api'
import type { ExchangeMethod } from '../listings/listings-api'

export type ExchangeStatus = 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'

export interface ExchangeTransaction {
  id: string
  requestId: string
  status: ExchangeStatus
  handoverAt: string | null
  completedAt: string | null
  requesterConfirmedAt: string | null
  ownerConfirmedAt: string | null
  createdAt: string
  updatedAt: string
  request: {
    id: string
    status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
    requester: { id: string; fullName: string; institution: string }
    listing: {
      id: string
      ownerId: string
      title: string
      exchangeMethod: ExchangeMethod
      price: string | number | null
      status: 'AVAILABLE' | 'RESERVED' | 'COMPLETED' | 'WITHDRAWN'
      owner: { id: string; fullName: string; institution: string }
    }
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export async function fetchMyExchanges(signal?: AbortSignal): Promise<ExchangeTransaction[]> {
  const result = await request('/transactions/mine', undefined, signal)
  if (!Array.isArray(result) || !result.every(isExchangeTransaction)) {
    throw new Error('LoopCampus returned an invalid exchanges response.')
  }
  return result
}

export async function updateExchange(
  id: string,
  action: 'confirm-completion' | 'cancel',
): Promise<ExchangeTransaction> {
  const result = await request(`/transactions/${encodeURIComponent(id)}/${action}`, 'PATCH')
  if (!isExchangeTransaction(result)) {
    throw new Error('LoopCampus returned an invalid exchange response.')
  }
  return result
}

async function request(path: string, method?: 'PATCH', signal?: AbortSignal): Promise<unknown> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to view and manage your exchanges.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...(method ? { method } : {}),
      headers: { Authorization: `Bearer ${accessToken}` },
      ...(signal ? { signal } : {}),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }

  let result: unknown = null
  try {
    result = await response.json()
  } catch {
    // Error responses without JSON are handled with the fallback message below.
  }
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Log in and try again.')
    const payload = result as { message?: string | string[] } | null
    const message = Array.isArray(payload?.message) ? payload.message.join(' ') : payload?.message
    throw new Error(message || (method ? 'The exchange could not be updated. Please try again.' : 'Exchanges could not be loaded. Please try again.'))
  }
  return result
}

function isExchangeTransaction(value: unknown): value is ExchangeTransaction {
  if (!value || typeof value !== 'object') return false
  const transaction = value as Partial<ExchangeTransaction>
  const request = transaction.request
  return typeof transaction.id === 'string' &&
    typeof transaction.requestId === 'string' &&
    ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(String(transaction.status)) &&
    isNullableDate(transaction.handoverAt) &&
    isNullableDate(transaction.completedAt) &&
    isNullableDate(transaction.requesterConfirmedAt) &&
    isNullableDate(transaction.ownerConfirmedAt) &&
    isDate(transaction.createdAt) &&
    isDate(transaction.updatedAt) &&
    Boolean(request && typeof request.id === 'string' &&
      ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'].includes(String(request.status)) &&
      isParticipant(request.requester) &&
      request.listing && typeof request.listing.id === 'string' &&
      typeof request.listing.ownerId === 'string' &&
      typeof request.listing.title === 'string' &&
      EXCHANGE_METHODS.includes(request.listing.exchangeMethod) &&
      (request.listing.price === null || typeof request.listing.price === 'string' || typeof request.listing.price === 'number') &&
      ['AVAILABLE', 'RESERVED', 'COMPLETED', 'WITHDRAWN'].includes(String(request.listing.status)) &&
      isParticipant(request.listing.owner))
}

function isParticipant(value: unknown): value is { id: string; fullName: string; institution: string } {
  if (!value || typeof value !== 'object') return false
  const participant = value as { id?: unknown; fullName?: unknown; institution?: unknown }
  return typeof participant.id === 'string' &&
    typeof participant.fullName === 'string' &&
    typeof participant.institution === 'string'
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function isNullableDate(value: unknown): value is string | null {
  return value === null || isDate(value)
}
