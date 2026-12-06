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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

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
