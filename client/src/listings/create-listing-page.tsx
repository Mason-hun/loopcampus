import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ListingImagePicker } from './listing-image-picker'
import type { ListingImageMetadata } from './listing-images-api'
import {
  createListing,
  EXCHANGE_METHODS,
  ITEM_CONDITIONS,
  LISTING_CATEGORIES,
} from './listings-api'
import type {
  CreateListingInput,
  ExchangeMethod,
  ItemCondition,
  ListingCategory,
} from './listings-api'
import './create-listing.css'

const categoryLabels: Record<ListingCategory, string> = {
  BOOKS_AND_ACADEMIC_MATERIALS: 'Books & academic materials',
  ELECTRONICS: 'Electronics',
  FURNITURE_AND_HOUSEHOLD_ITEMS: 'Furniture & household',
  CLOTHING_AND_PERSONAL_ITEMS: 'Clothing & personal items',
}

const conditionLabels: Record<ItemCondition, string> = {
  LIKE_NEW: 'Like new',
  GOOD: 'Good',
  FAIR: 'Fair',
  POOR: 'Well loved',
}

const methodOptions: Array<{ value: ExchangeMethod; title: string; detail: string }> = [
  { value: 'SALE', title: 'Sell', detail: 'Set a fair price.' },
  { value: 'DONATION', title: 'Give', detail: 'Pass it on for free.' },
  { value: 'EXCHANGE', title: 'Trade', detail: 'Say what you are looking for.' },
]

type Draft = {
  title: string
  description: string
  category: string
  condition: string
  exchangeMethod: ExchangeMethod | ''
  price: string
  desiredExchange: string
}

export function CreateListingPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [draft, setDraft] = useState<Draft>({
    title: '', description: '', category: '', condition: '', exchangeMethod: '', price: '', desiredExchange: '',
  })
  const [images, setImages] = useState<ListingImageMetadata[]>([])
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [createdId, setCreatedId] = useState('')
  const submittingRef = useRef(false)

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function updateExchangeMethod(exchangeMethod: ExchangeMethod) {
    setDraft((current) => ({
      ...current,
      exchangeMethod,
      price: exchangeMethod === 'SALE' ? current.price : '',
      desiredExchange: exchangeMethod === 'EXCHANGE' ? current.desiredExchange : '',
    }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current || uploading) return
    const validationError = validateDraft(draft)
    if (validationError) {
      setError(validationError)
      return
    }

    const payload = toCreatePayload(draft, images)
    submittingRef.current = true
    setSubmitting(true)
    setError('')
    try {
      const created = await createListing(payload)
      setCreatedId(created.id)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your listing could not be created. Please try again.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  if (createdId) {
    return <main className="create-listing-page">
      <section className="listing-success" aria-labelledby="listing-success-title">
        <span className="listing-success__marker" aria-hidden="true">✓</span>
        <p className="eyebrow">A good thing, passed forward</p>
        <h1 id="listing-success-title">Your listing is ready.</h1>
        <p>It has been added to the LoopCampus marketplace. You can open its listing route now.</p>
        <div className="listing-success__actions">
          <button className="primary-button" type="button" onClick={() => onNavigate(`/listings/${encodeURIComponent(createdId)}`)}>View listing <span aria-hidden="true">↗</span></button>
          <button className="text-button" type="button" onClick={() => onNavigate('/marketplace')}>Back to marketplace</button>
        </div>
      </section>
    </main>
  }

  return (
    <main className="create-listing-page">
      <button className="create-listing-back" type="button" onClick={() => onNavigate('/marketplace')}>← <span>Back to marketplace</span></button>
      <header className="create-listing-heading">
        <p className="eyebrow"><span className="eyebrow-dot" /> Give a useful thing a next home</p>
        <h1>List an item.</h1>
        <p>Share a few details with the Kisii University community. You can choose to sell, give or trade.</p>
      </header>

      <div className="create-listing-layout">
        <form className="create-listing-form" onSubmit={submit} noValidate>
          {error && <div className="create-listing-error" role="alert">{error}</div>}

          <section className="create-listing-section" aria-labelledby="item-details-title">
            <div className="create-listing-section__heading"><span>01</span><div><h2 id="item-details-title">Item details</h2><p>Help another student understand what you are offering.</p></div></div>
            <label className="create-listing-field">
              <span>Listing title <span className="required-mark" aria-hidden="true">*</span></span>
              <input value={draft.title} onChange={(event) => update('title', event.target.value)} maxLength={120} minLength={3} placeholder="e.g. First-year biology textbook" autoComplete="off" required />
              <small>3–120 characters</small>
            </label>
            <label className="create-listing-field">
              <span>Description <span className="required-mark" aria-hidden="true">*</span></span>
              <textarea value={draft.description} onChange={(event) => update('description', event.target.value)} maxLength={3000} rows={5} placeholder="Describe the item, its condition and anything useful to know." required />
              <small>{draft.description.length}/3000 characters</small>
            </label>
            <div className="create-listing-field-row">
              <label className="create-listing-field">
                <span>Category <span className="required-mark" aria-hidden="true">*</span></span>
                <select value={draft.category} onChange={(event) => update('category', event.target.value)} required>
                  <option value="">Choose a category</option>
                  {LISTING_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
                </select>
              </label>
              <label className="create-listing-field">
                <span>Condition <span className="required-mark" aria-hidden="true">*</span></span>
                <select value={draft.condition} onChange={(event) => update('condition', event.target.value)} required>
                  <option value="">Choose condition</option>
                  {ITEM_CONDITIONS.map((condition) => <option key={condition} value={condition}>{conditionLabels[condition]}</option>)}
                </select>
              </label>
            </div>
          </section>

          <section className="create-listing-section" aria-labelledby="exchange-method-title">
            <div className="create-listing-section__heading"><span>02</span><div><h2 id="exchange-method-title">How would you like to pass it on?</h2><p>Choose the option that works best for you.</p></div></div>
            <fieldset className="exchange-method-options">
              <legend className="sr-only">Exchange method</legend>
              {methodOptions.map((option) => <label className={`exchange-method-option${draft.exchangeMethod === option.value ? ' is-selected' : ''}`} key={option.value}>
                <input type="radio" name="exchangeMethod" value={option.value} checked={draft.exchangeMethod === option.value} onChange={() => updateExchangeMethod(option.value)} />
                <span className="exchange-method-option__radio" aria-hidden="true" />
                <span><strong>{option.title}</strong><small>{option.detail}</small></span>
              </label>)}
            </fieldset>

            {draft.exchangeMethod === 'SALE' && <label className="create-listing-field method-detail-field">
              <span>Price in KES <span className="required-mark" aria-hidden="true">*</span></span>
              <div className="price-input"><span aria-hidden="true">KES</span><input aria-label="Price in Kenyan shillings" inputMode="decimal" value={draft.price} onChange={(event) => update('price', event.target.value)} placeholder="0.00" maxLength={11} required /></div>
              <small>Enter a positive amount, up to two decimal places.</small>
            </label>}
            {draft.exchangeMethod === 'DONATION' && <p className="method-note">This item will be offered for free. No price or payment is requested.</p>}
            {draft.exchangeMethod === 'EXCHANGE' && <label className="create-listing-field method-detail-field">
              <span>What would you like in return? <span className="required-mark" aria-hidden="true">*</span></span>
              <textarea value={draft.desiredExchange} onChange={(event) => update('desiredExchange', event.target.value)} maxLength={500} rows={3} placeholder="e.g. Another introductory biology textbook" required />
              <small>{draft.desiredExchange.length}/500 characters</small>
            </label>}
          </section>

          <section className="create-listing-section" aria-labelledby="listing-images-title">
            <div className="create-listing-section__heading"><span>03</span><div><h2 id="listing-images-title">Add photos</h2><p>Clear photos help other students recognize your item.</p></div></div>
            <ListingImagePicker images={images} onChange={setImages} onUploadingChange={setUploading} />
          </section>

          <div className="create-listing-submit-row">
            <button className="primary-button create-listing-submit" type="submit" disabled={submitting || uploading}>
              {submitting ? <><span className="spinner" /> Creating listing…</> : uploading ? 'Finish image upload first' : <>Publish listing <span aria-hidden="true">↗</span></>}
            </button>
            <p>Your listing will be visible in the marketplace once created.</p>
          </div>
        </form>

        <aside className="create-listing-aside">
          <span className="create-listing-aside__label">A thoughtful listing</span>
          <h2>Small details make a good handoff.</h2>
          <ul>
            <li>Describe wear and useful details honestly.</li>
            <li>Choose the exchange method that fits your item.</li>
            <li>Use clear photos taken in good light.</li>
          </ul>
          <div className="create-listing-aside__foot">LoopCampus · Kisii University</div>
        </aside>
      </div>
    </main>
  )
}

function validateDraft(draft: Draft): string {
  const title = draft.title.trim()
  const description = draft.description.trim()
  if (title.length < 3 || title.length > 120) return 'Enter a title between 3 and 120 characters.'
  if (!description || description.length > 3000) return 'Enter a description of up to 3000 characters.'
  if (!LISTING_CATEGORIES.includes(draft.category as ListingCategory)) return 'Choose a listing category.'
  if (!ITEM_CONDITIONS.includes(draft.condition as ItemCondition)) return 'Choose the item condition.'
  if (!EXCHANGE_METHODS.includes(draft.exchangeMethod as ExchangeMethod)) return 'Choose how you want to pass the item on.'
  if (draft.exchangeMethod === 'SALE' && (!/^\d{1,8}(?:\.\d{1,2})?$/.test(draft.price.trim()) || Number(draft.price) <= 0)) {
    return 'Enter a positive price with up to two decimal places.'
  }
  if (draft.exchangeMethod === 'EXCHANGE' && (!draft.desiredExchange.trim() || draft.desiredExchange.trim().length > 500)) {
    return 'Describe what you would like in return (up to 500 characters).'
  }
  return ''
}

function toCreatePayload(draft: Draft, images: ListingImageMetadata[]): CreateListingInput {
  const payload: CreateListingInput = {
    title: draft.title.trim(),
    description: draft.description.trim(),
    category: draft.category as ListingCategory,
    condition: draft.condition as ItemCondition,
    exchangeMethod: draft.exchangeMethod as ExchangeMethod,
  }
  if (draft.exchangeMethod === 'SALE') payload.price = draft.price.trim()
  if (draft.exchangeMethod === 'EXCHANGE') payload.desiredExchange = draft.desiredExchange.trim()
  if (images.length) payload.images = images
  return payload
}
