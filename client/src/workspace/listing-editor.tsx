import { useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import {
  MAX_LISTING_IMAGES,
  uploadListingImage,
  validateListingImageFile,
} from '../listings/listing-images-api'
import type { ListingImageMetadata } from '../listings/listing-images-api'
import {
  EXCHANGE_METHODS,
  ITEM_CONDITIONS,
  LISTING_CATEGORIES,
  updateListing,
} from '../listings/listings-api'
import type {
  ExchangeMethod,
  ListingCategory,
  ListingDetail,
  UpdateListingInput,
} from '../listings/listings-api'
import { validateListingFields } from '../listings/listing-validation'

const categoryLabels: Record<ListingCategory, string> = {
  BOOKS_AND_ACADEMIC_MATERIALS: 'Books & academic materials',
  ELECTRONICS: 'Electronics',
  FURNITURE_AND_HOUSEHOLD_ITEMS: 'Furniture & household',
  CLOTHING_AND_PERSONAL_ITEMS: 'Clothing & personal items',
}

const conditionLabels: Record<ListingDetail['condition'], string> = {
  LIKE_NEW: 'Like new',
  GOOD: 'Good',
  FAIR: 'Fair',
  POOR: 'Well loved',
}

const methodLabels: Record<ExchangeMethod, string> = {
  SALE: 'For sale',
  DONATION: 'Free to a new home',
  EXCHANGE: 'Open to exchange',
}

export function ListingEditor({
  listing,
  onCancel,
  onSaved,
}: {
  listing: ListingDetail
  onCancel: () => void
  onSaved: () => void
}) {
  const [draft, setDraft] = useState({
    title: listing.title,
    description: listing.description,
    category: listing.category,
    condition: listing.condition,
    exchangeMethod: listing.exchangeMethod,
    price: listing.price === null ? '' : String(listing.price),
    desiredExchange: listing.desiredExchange ?? '',
  })
  const [newImages, setNewImages] = useState<ListingImageMetadata[]>([])
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [imageError, setImageError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingLock = useRef(false)
  const uploadLock = useRef(false)
  const imageCount = listing.images.length + newImages.length

  function update<K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function changeMethod(exchangeMethod: ExchangeMethod) {
    setDraft((current) => ({
      ...current,
      exchangeMethod,
      price: exchangeMethod === 'SALE' ? current.price : '',
      desiredExchange: exchangeMethod === 'EXCHANGE' ? current.desiredExchange : '',
    }))
  }

  async function addImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setImageError('')
    if (imageCount + files.length > MAX_LISTING_IMAGES) {
      setImageError(`A listing can have up to ${MAX_LISTING_IMAGES} photographs.`)
      return
    }
    const invalidFile = files.find(validateListingImageFile)
    if (invalidFile) {
      setImageError(validateListingImageFile(invalidFile) ?? 'This image cannot be uploaded.')
      return
    }
    if (uploadLock.current) return

    uploadLock.current = true
    setUploading(true)
    let uploadedImages = [...newImages]
    try {
      for (const file of files) {
        const metadata = await uploadListingImage(file, listing.id, setUploadProgress)
        uploadedImages = [...uploadedImages, metadata]
        setNewImages(uploadedImages)
      }
    } catch (caught) {
      setImageError(caught instanceof Error ? caught.message : 'Image upload failed. Please try again.')
    } finally {
      uploadLock.current = false
      setUploading(false)
      setUploadProgress(null)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingLock.current || uploadLock.current) return
    const validationError = validateListingFields(draft)
    if (validationError) {
      setError(validationError)
      return
    }

    const input: UpdateListingInput = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      category: draft.category as ListingCategory,
      condition: draft.condition,
      exchangeMethod: draft.exchangeMethod,
      ...(draft.exchangeMethod === 'SALE' ? { price: draft.price.trim() } : {}),
      ...(draft.exchangeMethod === 'EXCHANGE' ? { desiredExchange: draft.desiredExchange.trim() } : {}),
      ...(newImages.length ? { images: newImages } : {}),
    }
    savingLock.current = true
    setSaving(true)
    setError('')
    try {
      await updateListing(listing.id, input)
      onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The listing could not be updated. Please try again.')
    } finally {
      savingLock.current = false
      setSaving(false)
    }
  }

  return (
    <section className="workspace-editor" aria-labelledby={`edit-listing-${listing.id}`}>
      <div className="workspace-editor__heading">
        <div>
          <p className="workspace-editor__eyebrow">Update listing</p>
          <h4 id={`edit-listing-${listing.id}`}>Refine the details.</h4>
        </div>
        <button className="workspace-editor__close" type="button" disabled={saving || uploading} onClick={onCancel} aria-label="Close editor">×</button>
      </div>

      <form onSubmit={submit} noValidate>
        {error && <p className="workspace-editor__error" role="alert">{error}</p>}
        <label className="workspace-editor__field">
          <span>Listing title</span>
          <input value={draft.title} onChange={(event) => update('title', event.target.value)} maxLength={120} required />
          <small>3–120 characters</small>
        </label>
        <label className="workspace-editor__field">
          <span>Description</span>
          <textarea value={draft.description} onChange={(event) => update('description', event.target.value)} maxLength={3000} rows={4} required />
          <small>{draft.description.length}/3,000 characters</small>
        </label>
        <div className="workspace-editor__field-row">
          <label className="workspace-editor__field">
            <span>Category</span>
            <select value={draft.category} onChange={(event) => update('category', event.target.value as ListingCategory)}>
              {LISTING_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
            </select>
          </label>
          <label className="workspace-editor__field">
            <span>Condition</span>
            <select value={draft.condition} onChange={(event) => update('condition', event.target.value as ListingDetail['condition'])}>
              {ITEM_CONDITIONS.map((condition) => <option key={condition} value={condition}>{conditionLabels[condition]}</option>)}
            </select>
          </label>
        </div>

        <label className="workspace-editor__field">
          <span>Exchange method</span>
          <select value={draft.exchangeMethod} onChange={(event) => changeMethod(event.target.value as ExchangeMethod)}>
            {EXCHANGE_METHODS.map((method) => <option key={method} value={method}>{methodLabels[method]}</option>)}
          </select>
        </label>
        {draft.exchangeMethod === 'SALE' && (
          <label className="workspace-editor__field">
            <span>Price in KES</span>
            <div className="workspace-editor__price"><span aria-hidden="true">KES</span><input aria-label="Price in Kenyan shillings" inputMode="decimal" value={draft.price} onChange={(event) => update('price', event.target.value)} maxLength={11} required /></div>
            <small>Positive amount, up to two decimal places.</small>
          </label>
        )}
        {draft.exchangeMethod === 'DONATION' && <p className="workspace-editor__method-note">This item will be offered for free. No price or payment is requested.</p>}
        {draft.exchangeMethod === 'EXCHANGE' && (
          <label className="workspace-editor__field">
            <span>What would you like in return?</span>
            <textarea value={draft.desiredExchange} onChange={(event) => update('desiredExchange', event.target.value)} maxLength={500} rows={3} required />
            <small>{draft.desiredExchange.length}/500 characters</small>
          </label>
        )}

        <div className="workspace-editor__images">
          <div className="workspace-editor__images-heading">
            <div><strong>Listing photographs</strong><small>{imageCount} of {MAX_LISTING_IMAGES} photographs</small></div>
            <label className={`workspace-editor__add-images${imageCount >= MAX_LISTING_IMAGES ? ' is-disabled' : ''}`}>
              <span>{uploading ? `Uploading${uploadProgress === null ? '…' : ` ${uploadProgress}%`}` : 'Add photographs'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                aria-label="Add photographs"
                disabled={uploading || imageCount >= MAX_LISTING_IMAGES}
                onChange={addImages}
              />
            </label>
          </div>
          <p>Existing photographs stay in place. New photographs are added; they cannot be removed or replaced.</p>
          {uploading && <progress aria-label="Photograph upload progress" max={100} value={uploadProgress ?? 0} />}
          {imageError && <p className="workspace-editor__error" role="alert">{imageError}</p>}
          {imageCount > 0 && (
            <div className="workspace-editor__image-grid">
              {listing.images.map((image) => <img key={image.id} src={image.url} alt={`${listing.title} existing photograph`} loading="lazy" />)}
              {newImages.map((image) => <img key={image.publicId} src={image.secureUrl} alt={`${listing.title} new photograph`} loading="lazy" />)}
            </div>
          )}
        </div>

        <div className="workspace-editor__actions">
          <button className="primary-button" type="submit" disabled={saving || uploading}>
            {saving ? <><span className="spinner" /> Saving changes…</> : uploading ? 'Finish photograph upload first' : 'Save changes'}
          </button>
          <button className="text-button" type="button" disabled={saving || uploading} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  )
}
