import {
  EXCHANGE_METHODS,
  ITEM_CONDITIONS,
  LISTING_CATEGORIES,
} from './listings-api'
import type { ExchangeMethod } from './listings-api'

export interface ListingFormValues {
  title: string
  description: string
  category: string
  condition: string
  exchangeMethod: ExchangeMethod | ''
  price: string
  desiredExchange: string
}

export function validateListingFields(draft: ListingFormValues): string {
  const title = draft.title.trim()
  const description = draft.description.trim()
  if (title.length < 3 || title.length > 120) return 'Enter a title between 3 and 120 characters.'
  if (!description || description.length > 3000) return 'Enter a description of up to 3000 characters.'
  if (!LISTING_CATEGORIES.includes(draft.category as (typeof LISTING_CATEGORIES)[number])) return 'Choose a listing category.'
  if (!ITEM_CONDITIONS.includes(draft.condition as (typeof ITEM_CONDITIONS)[number])) return 'Choose the item condition.'
  if (!EXCHANGE_METHODS.includes(draft.exchangeMethod as (typeof EXCHANGE_METHODS)[number])) return 'Choose how you want to pass the item on.'
  if (draft.exchangeMethod === 'SALE' && (!/^\d{1,8}(?:\.\d{1,2})?$/.test(draft.price.trim()) || Number(draft.price) <= 0)) {
    return 'Enter a positive price with up to two decimal places.'
  }
  if (draft.exchangeMethod === 'EXCHANGE' && (!draft.desiredExchange.trim() || draft.desiredExchange.trim().length > 500)) {
    return 'Describe what you would like in return (up to 500 characters).'
  }
  return ''
}
