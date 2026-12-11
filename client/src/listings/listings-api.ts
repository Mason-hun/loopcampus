import { getStoredAccessToken } from '../auth/auth-api'
import type { ListingImageMetadata } from './listing-images-api'

export const LISTING_CATEGORIES = [
  'BOOKS_AND_ACADEMIC_MATERIALS',
  'ELECTRONICS',
  'FURNITURE_AND_HOUSEHOLD_ITEMS',
  'CLOTHING_AND_PERSONAL_ITEMS',
] as const

export const ITEM_CONDITIONS = ['LIKE_NEW', 'GOOD', 'FAIR', 'POOR'] as const
export const EXCHANGE_METHODS = ['SALE', 'DONATION', 'EXCHANGE'] as const

export type ListingCategory = (typeof LISTING_CATEGORIES)[number]
export type ItemCondition = (typeof ITEM_CONDITIONS)[number]
export type ExchangeMethod = (typeof EXCHANGE_METHODS)[number]

export interface MarketplaceListing {
  id: string
  title: string
  description: string
  category: ListingCategory
  condition: ItemCondition
  exchangeMethod: ExchangeMethod
  price: string | number | null
  desiredExchange: string | null
  createdAt: string
  owner: { id: string; fullName: string; institution: string }
  images: Array<{ id: string; url: string }>
}

export type ListingStatus = 'AVAILABLE' | 'RESERVED' | 'COMPLETED' | 'WITHDRAWN'

export interface ListingDetail extends Omit<MarketplaceListing, 'images'> {
  ownerId: string
  status: ListingStatus
  updatedAt: string
  owner: { id: string; fullName: string; institution: string }
  images: Array<{
    id: string
    url: string
    publicId: string | null
    createdAt: string
    updatedAt: string
  }>
}

export interface ListingSearch {
  page: number
  limit: number
  q?: string
  category?: ListingCategory
  condition?: ItemCondition
  exchangeMethod?: ExchangeMethod
}

export interface ListingPage {
  data: MarketplaceListing[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

export interface CreateListingInput {
  title: string
  description: string
  category: ListingCategory
  condition: ItemCondition
  exchangeMethod: ExchangeMethod
  price?: string
  desiredExchange?: string
  images?: ListingImageMetadata[]
}

export type UpdateListingInput = Partial<Pick<
  CreateListingInput,
  'title' | 'description' | 'category' | 'condition' | 'exchangeMethod' | 'price' | 'desiredExchange' | 'images'
>>

export interface CreatedListing {
  id: string
}

export interface ListingRequestSummary {
  id: string
  listingId: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
}

export type ListingRequestStatus = ListingRequestSummary['status']

export interface ManagedListingRequest {
  id: string
  listingId: string
  requesterId: string
  message: string | null
  status: ListingRequestStatus
  createdAt: string
  updatedAt: string
  requester: { id: string; fullName: string; institution: string }
  listing: { id: string; ownerId: string; title: string; status: ListingStatus }
}

export type ListingRequestAction = 'cancel' | 'accept' | 'reject'

export interface AcceptedListingRequest {
  request: ManagedListingRequest
  transaction: {
    id: string
    requestId: string
    status: 'IN_PROGRESS'
    createdAt: string
  }
}

export interface CreateListingRequestInput {
  listingId: string
  message?: string
}

export interface CreatedListingRequest {
  id: string
  listingId: string
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
}

export class ListingNotFoundError extends Error {
  constructor() {
    super('This listing is unavailable or could not be found.')
    this.name = 'ListingNotFoundError'
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export async function fetchMyListingRequests(): Promise<ListingRequestSummary[]> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to view your requests.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/requests/mine`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch (error) {
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }
  const result = await readRequestResponse(response, 'Your requests could not be loaded. Please try again.')
  if (!Array.isArray(result) || !result.every(isListingRequestSummary)) {
    throw new Error('LoopCampus returned an invalid requests response.')
  }
  return result
}

export async function createListingRequest(input: CreateListingRequestInput): Promise<CreatedListingRequest> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to request this item.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        listingId: input.listingId,
        ...(input.message?.trim() ? { message: input.message.trim() } : {}),
      }),
    })
  } catch (error) {
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }
  const result = await readRequestResponse(response, 'Your request could not be sent. Please try again.')
  if (!isListingRequestSummary(result)) throw new Error('LoopCampus returned an invalid request response.')
  return result
}

export async function fetchMyRequests(signal?: AbortSignal): Promise<ManagedListingRequest[]> {
  return fetchManagedRequests('mine', signal)
}

export async function fetchReceivedRequests(signal?: AbortSignal): Promise<ManagedListingRequest[]> {
  return fetchManagedRequests('received', signal)
}

export async function fetchMyListings(signal?: AbortSignal): Promise<ListingDetail[]> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to view your listings.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/listings/mine`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }

  const result = await readRequestResponse(response, 'Your listings could not be loaded. Please try again.')
  if (!Array.isArray(result) || !result.every(isListingDetail)) {
    throw new Error('LoopCampus returned an invalid listings response.')
  }
  return result
}

export async function updateListing(id: string, input: UpdateListingInput): Promise<ListingDetail> {
  return patchOwnedListing(id, '', input)
}

export async function withdrawListing(id: string): Promise<ListingDetail> {
  return patchOwnedListing(id, '/withdraw')
}

async function patchOwnedListing(
  id: string,
  suffix: '' | '/withdraw',
  input?: UpdateListingInput,
): Promise<ListingDetail> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to manage your listings.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/listings/${encodeURIComponent(id)}${suffix}`, {
      method: 'PATCH',
      headers: {
        ...(input ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${accessToken}`,
      },
      ...(input ? { body: JSON.stringify(input) } : {}),
    })
  } catch (error) {
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }

  const result = await readRequestResponse(response, 'The listing could not be updated. Please try again.')
  if (!isListingDetail(result)) throw new Error('LoopCampus returned an invalid listing response.')
  return result
}

async function fetchManagedRequests(
  view: 'mine' | 'received',
  signal?: AbortSignal,
): Promise<ManagedListingRequest[]> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to view your requests.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/requests/${view}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }

  const result = await readRequestResponse(response, 'Requests could not be loaded. Please try again.')
  if (!Array.isArray(result) || !result.every(isManagedListingRequest)) {
    throw new Error('LoopCampus returned an invalid requests response.')
  }
  return result
}

export async function updateListingRequest(
  id: string,
  action: ListingRequestAction,
): Promise<ManagedListingRequest | AcceptedListingRequest> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to manage requests.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/requests/${encodeURIComponent(id)}/${action}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch (error) {
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }

  const result = await readRequestResponse(response, 'The request could not be updated. Please try again.')
  if (action === 'accept') {
    if (!isAcceptedListingRequest(result)) throw new Error('LoopCampus returned an invalid acceptance response.')
    return result
  }
  if (!isManagedListingRequest(result)) throw new Error('LoopCampus returned an invalid request response.')
  return result
}

async function readRequestResponse(response: Response, fallback: string): Promise<unknown> {
  let result: unknown = null
  try {
    result = await response.json()
  } catch {
    // Use the status-specific or fallback message below.
  }
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session has expired. Log in and try again.')
    const payload = result as { message?: string | string[] } | null
    const message = Array.isArray(payload?.message) ? payload.message.join(' ') : payload?.message
    throw new Error(message || fallback)
  }
  return result
}

function isListingRequestSummary(value: unknown): value is ListingRequestSummary {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<ListingRequestSummary>
  return typeof request.id === 'string' && typeof request.listingId === 'string' &&
    ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'].includes(String(request.status))
}

function isManagedListingRequest(value: unknown): value is ManagedListingRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<ManagedListingRequest>
  return typeof request.id === 'string' &&
    typeof request.listingId === 'string' &&
    typeof request.requesterId === 'string' &&
    (request.message === null || typeof request.message === 'string') &&
    ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'].includes(String(request.status)) &&
    typeof request.createdAt === 'string' &&
    typeof request.updatedAt === 'string' &&
    Boolean(request.requester && typeof request.requester.id === 'string' &&
      typeof request.requester.fullName === 'string' && typeof request.requester.institution === 'string') &&
    Boolean(request.listing && typeof request.listing.id === 'string' &&
      typeof request.listing.ownerId === 'string' && typeof request.listing.title === 'string' &&
      ['AVAILABLE', 'RESERVED', 'COMPLETED', 'WITHDRAWN'].includes(String(request.listing.status)))
}

function isAcceptedListingRequest(value: unknown): value is AcceptedListingRequest {
  if (!value || typeof value !== 'object') return false
  const result = value as Partial<AcceptedListingRequest>
  return isManagedListingRequest(result.request) &&
    Boolean(result.transaction && typeof result.transaction.id === 'string' &&
      result.transaction.requestId === result.request.id && result.transaction.status === 'IN_PROGRESS' &&
      typeof result.transaction.createdAt === 'string')
}

export async function fetchListing(id: string, signal?: AbortSignal): Promise<ListingDetail> {
  if (!/^[a-z0-9_-]{1,128}$/i.test(id)) throw new Error('This listing link is invalid.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/listings/${encodeURIComponent(id)}`, { signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Unable to reach the marketplace. Check your connection and try again.', { cause: error })
  }

  if (response.status === 404) throw new ListingNotFoundError()
  if (!response.ok) {
    throw new Error(response.status >= 500
      ? 'The marketplace is temporarily unavailable. Please try again.'
      : 'This listing could not be loaded. Please try again.')
  }

  let result: unknown
  try {
    result = await response.json()
  } catch {
    throw new Error('The marketplace returned an invalid listing response.')
  }
  if (!isListingDetail(result)) throw new Error('The marketplace returned an invalid listing response.')
  return result
}

export async function createListing(input: CreateListingInput): Promise<CreatedListing> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to create a listing.')

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/listings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(input),
    })
  } catch (error) {
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.', { cause: error })
  }

  let result: unknown
  try {
    result = await response.json()
  } catch {
    result = null
  }

  if (!response.ok) {
    const payload = result as { message?: string | string[] } | null
    const message = Array.isArray(payload?.message)
      ? payload.message.join(' ')
      : payload?.message
    if (response.status === 401) throw new Error('Your session has expired. Log in and try again.')
    throw new Error(message || 'Your listing could not be created. Please try again.')
  }

  if (!result || typeof result !== 'object' || !('id' in result) || typeof result.id !== 'string') {
    throw new Error('LoopCampus returned an invalid listing response.')
  }
  return { id: result.id }
}

export async function fetchListings(
  search: ListingSearch,
  signal?: AbortSignal,
): Promise<ListingPage> {
  const params = new URLSearchParams({ page: String(search.page), limit: String(search.limit) })
  if (search.q) params.set('q', search.q)
  if (search.category) params.set('category', search.category)
  if (search.condition) params.set('condition', search.condition)
  if (search.exchangeMethod) params.set('exchangeMethod', search.exchangeMethod)

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}/listings?${params.toString()}`, { signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Unable to reach the marketplace. Check your connection and try again.', { cause: error })
  }

  if (!response.ok) {
    throw new Error(response.status >= 500
      ? 'The marketplace is temporarily unavailable. Please try again.'
      : 'Listings could not be loaded. Please try again.')
  }

  const result = await response.json() as ListingPage
  if (!result || !Array.isArray(result.data) || !result.meta) {
    throw new Error('The marketplace returned an invalid response.')
  }
  return result
}

function isListingDetail(value: unknown): value is ListingDetail {
  if (!value || typeof value !== 'object') return false
  const listing = value as Partial<ListingDetail>
  return typeof listing.id === 'string' &&
    typeof listing.ownerId === 'string' &&
    typeof listing.title === 'string' &&
    typeof listing.description === 'string' &&
    LISTING_CATEGORIES.includes(listing.category as ListingCategory) &&
    ITEM_CONDITIONS.includes(listing.condition as ItemCondition) &&
    EXCHANGE_METHODS.includes(listing.exchangeMethod as ExchangeMethod) &&
    ['AVAILABLE', 'RESERVED', 'COMPLETED', 'WITHDRAWN'].includes(String(listing.status)) &&
    (listing.price === null || typeof listing.price === 'string' || typeof listing.price === 'number') &&
    (listing.desiredExchange === null || typeof listing.desiredExchange === 'string') &&
    typeof listing.createdAt === 'string' &&
    typeof listing.updatedAt === 'string' &&
    Boolean(listing.owner && typeof listing.owner.id === 'string' && typeof listing.owner.fullName === 'string' && typeof listing.owner.institution === 'string') &&
    Array.isArray(listing.images) &&
    listing.images.every((image) => typeof image.id === 'string' && typeof image.url === 'string' &&
      (image.publicId === null || typeof image.publicId === 'string') &&
      typeof image.createdAt === 'string' && typeof image.updatedAt === 'string')
}
