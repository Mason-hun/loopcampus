import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../auth/use-auth'
import { createListingRequest, fetchListing, fetchMyListingRequests, ListingNotFoundError } from './listings-api'
import type { ListingDetail, ListingStatus } from './listings-api'
import './listing-detail.css'

const categoryLabels: Record<ListingDetail['category'], string> = {
  BOOKS_AND_ACADEMIC_MATERIALS: 'Books & academic materials',
  ELECTRONICS: 'Electronics',
  FURNITURE_AND_HOUSEHOLD_ITEMS: 'Furniture & household items',
  CLOTHING_AND_PERSONAL_ITEMS: 'Clothing & personal items',
}

const conditionLabels: Record<ListingDetail['condition'], string> = {
  LIKE_NEW: 'Like new',
  GOOD: 'Good',
  FAIR: 'Fair',
  POOR: 'Well loved',
}

const methodLabels: Record<ListingDetail['exchangeMethod'], string> = {
  SALE: 'For sale',
  DONATION: 'Free to a new home',
  EXCHANGE: 'Open to exchange',
}

const statusLabels: Record<ListingStatus, string> = {
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  COMPLETED: 'Completed',
  WITHDRAWN: 'Withdrawn',
}

export function ListingDetailPage({
  listingId,
  onNavigate,
}: {
  listingId: string | null
  onNavigate: (path: string) => void
}) {
  const { user, isLoading: authLoading } = useAuth()
  const validListingId = isValidListingId(listingId)
  const [listing, setListing] = useState<ListingDetail | null>(null)
  const [loading, setLoading] = useState(validListingId)
  const [error, setError] = useState<'unavailable' | 'request' | 'invalid' | null>(validListingId ? null : 'invalid')
  const [retryKey, setRetryKey] = useState(0)
  const [activeImage, setActiveImage] = useState(0)
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set())
  const [requestLookup, setRequestLookup] = useState<'idle' | 'none' | 'pending' | 'error'>('idle')
  const [requestLookupError, setRequestLookupError] = useState('')
  const [requestLookupRetry, setRequestLookupRetry] = useState(0)
  const [requestMessage, setRequestMessage] = useState('')
  const [requestSubmitting, setRequestSubmitting] = useState(false)
  const [requestSubmitted, setRequestSubmitted] = useState(false)
  const [requestError, setRequestError] = useState('')
  const requestSubmittingRef = useRef(false)

  useEffect(() => {
    if (!validListingId) return

    const controller = new AbortController()
    fetchListing(listingId, controller.signal)
      .then((result) => { setListing(result); setError(null); setActiveImage(0); setFailedImages(new Set()) })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return
        setError(caught instanceof ListingNotFoundError ? 'unavailable' : 'request')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [listingId, retryKey, validListingId])

  useEffect(() => {
    if (authLoading || !user || !listing || listing.status !== 'AVAILABLE' || listing.ownerId === user.id) {
      return
    }
    let active = true
    fetchMyListingRequests()
      .then((requests) => {
        if (active) setRequestLookup(requests.some((request) => request.listingId === listing.id && request.status === 'PENDING') ? 'pending' : 'none')
      })
      .catch((caught: unknown) => {
        if (!active) return
        setRequestLookupError(caught instanceof Error ? caught.message : 'Your existing requests could not be checked.')
        setRequestLookup('error')
      })
    return () => { active = false }
  }, [authLoading, user, listing, requestLookupRetry])

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (requestSubmittingRef.current || !listing || listing.status !== 'AVAILABLE') return
    requestSubmittingRef.current = true
    setRequestSubmitting(true)
    setRequestError('')
    try {
      await createListingRequest({ listingId: listing.id, ...(requestMessage.trim() ? { message: requestMessage.trim() } : {}) })
      setRequestSubmitted(true)
    } catch (caught) {
      setRequestError(caught instanceof Error ? caught.message : 'Your request could not be sent. Please try again.')
    } finally {
      requestSubmittingRef.current = false
      setRequestSubmitting(false)
    }
  }

  const displayedError = validListingId ? error : 'invalid'

  if (loading && validListingId) {
    return <main className="listing-detail-page" aria-busy="true" aria-label="Loading listing">
      <button className="listing-detail-back" type="button" onClick={() => onNavigate('/marketplace')}>← <span>Back to marketplace</span></button>
      <div className="listing-detail-loading" role="status"><span className="spinner dark" /> Loading listing details…</div>
    </main>
  }

  if (displayedError || !listing) {
    const unavailable = displayedError === 'unavailable'
    const invalid = displayedError === 'invalid'
    return <main className="listing-detail-page">
      <button className="listing-detail-back" type="button" onClick={() => onNavigate('/marketplace')}>← <span>Back to marketplace</span></button>
      <section className="listing-detail-message" role={unavailable || invalid ? 'status' : 'alert'}>
        <p className="eyebrow">{invalid ? 'Invalid link' : unavailable ? 'Listing unavailable' : 'A moment, please'}</p>
        <h1>{invalid ? 'This listing link is not valid.' : unavailable ? 'This item is no longer available.' : 'We couldn’t load this listing.'}</h1>
        <p>{unavailable
          ? 'The listing may have been withdrawn, completed or the link may be incorrect.'
          : invalid
            ? 'Check the address or return to the marketplace to browse available items.'
            : 'The marketplace could not be reached. Check your connection and try again.'}</p>
        <div className="listing-detail-message__actions">
          {!unavailable && !invalid && <button className="primary-button" type="button" onClick={() => {
            setListing(null)
            setError(null)
            setLoading(true)
            setRetryKey((key) => key + 1)
          }}>Try again</button>}
          <button className={unavailable || invalid ? 'primary-button' : 'text-button'} type="button" onClick={() => onNavigate('/marketplace')}>Browse marketplace</button>
        </div>
      </section>
    </main>
  }

  const image = listing.images[activeImage]
  const imageFailed = image ? failedImages.has(image.id) : false

  return <main className="listing-detail-page">
    <button className="listing-detail-back" type="button" onClick={() => onNavigate('/marketplace')}>← <span>Back to marketplace</span></button>
    <div className="listing-detail-layout">
      <section className="listing-detail-gallery" aria-label="Listing photos">
        {image && !imageFailed ? <div className="listing-detail-hero-image">
          <img
            src={image.url}
            alt={`${listing.title}, photo ${activeImage + 1} of ${listing.images.length}`}
            onError={() => setFailedImages((current) => new Set(current).add(image.id))}
          />
          <span className="listing-detail-photo-count">{activeImage + 1} / {listing.images.length}</span>
        </div> : <div className="listing-detail-image-fallback" role="img" aria-label={image ? 'Listing photo could not be loaded' : 'No listing photos'}>
          <span className="listing-detail-image-fallback__index">LOOPCAMPUS · ITEM VIEW</span>
          <strong>{image ? 'Photo unavailable' : 'A useful thing, ready for its next home.'}</strong>
          {!image && <span>Photos were not added to this listing.</span>}
        </div>}
        {listing.images.length > 1 && <div className="listing-detail-thumbnails" role="group" aria-label="Choose a listing photo">
          {listing.images.map((photo, index) => <button
            key={photo.id}
            type="button"
            className={`listing-detail-thumbnail${activeImage === index ? ' is-active' : ''}`}
            aria-label={`Show photo ${index + 1} of ${listing.images.length}`}
            aria-pressed={activeImage === index}
            onClick={() => setActiveImage(index)}
          >
            {failedImages.has(photo.id)
              ? <span aria-hidden="true">Unavailable</span>
              : <img src={photo.url} alt="" onError={() => setFailedImages((current) => new Set(current).add(photo.id))} />}
          </button>)}
        </div>}
      </section>

      <section className="listing-detail-info" aria-labelledby="listing-title">
        <div className="listing-detail-badges">
          <span className={`listing-detail-status listing-detail-status--${listing.status.toLowerCase()}`}>{statusLabels[listing.status]}</span>
          <span className="listing-detail-method">{methodLabels[listing.exchangeMethod]}</span>
        </div>
        <p className="eyebrow">{categoryLabels[listing.category]} <span aria-hidden="true">·</span> {conditionLabels[listing.condition]}</p>
        <h1 id="listing-title">{listing.title}</h1>
        <p className="listing-detail-price">{methodValue(listing)}</p>
        <div className="listing-detail-divider" />
        <section className="listing-detail-description" aria-labelledby="description-title">
          <h2 id="description-title">About this item</h2>
          <p>{listing.description}</p>
        </section>
        {listing.exchangeMethod === 'EXCHANGE' && listing.desiredExchange && <section className="listing-detail-trade" aria-labelledby="trade-title">
          <span className="listing-detail-trade__label">Looking for in return</span>
          <h2 id="trade-title">{listing.desiredExchange}</h2>
        </section>}
        <section className="listing-detail-seller" aria-labelledby="seller-title">
          <span className="listing-detail-seller__avatar" aria-hidden="true">{getInitials(listing.owner.fullName)}</span>
          <div><h2 id="seller-title">Shared by {listing.owner.fullName}</h2><p>{listing.owner.institution}</p></div>
        </section>
        <p className="listing-detail-note">Listing details are provided by the campus community. Arrange any handover directly and thoughtfully.</p>
        <section className="listing-request" aria-labelledby="listing-request-title">
          <p className="eyebrow">Interested in this item?</p>
          <h2 id="listing-request-title">Request this item</h2>
          {listing.status !== 'AVAILABLE' ? <p className="listing-request__message" role="status">This item is no longer available to request.</p>
            : authLoading ? <p className="listing-request__message" role="status">Checking your sign-in status…</p>
              : !user ? <><p className="listing-request__message">Log in to send the owner a request.</p><button className="primary-button" type="button" onClick={() => onNavigate('/login')}>Log in to request this item</button></>
                : listing.ownerId === user.id ? <p className="listing-request__message" role="status">This is your listing. You can’t request your own item.</p>
                  : requestSubmitted ? <p className="listing-request__success" role="status"><span aria-hidden="true">✓</span><strong>Request sent.</strong> The owner will review it and decide whether to accept.</p>
                    : requestLookup === 'idle' ? <p className="listing-request__message" role="status">Checking your existing requests…</p>
                      : requestLookup === 'pending' ? <p className="listing-request__success" role="status"><strong>You’ve already requested this item.</strong> The owner still needs to review your request.</p>
                        : requestLookup === 'error' ? <div className="listing-request__error" role="alert"><p>{requestLookupError}</p><button className="text-button" type="button" onClick={() => { setRequestLookup('idle'); setRequestLookupRetry((value) => value + 1) }}>Try again</button></div>
                          : <form className="listing-request__form" onSubmit={submitRequest}>
                            <label htmlFor="listing-request-message">Add a message <span>(optional)</span></label>
                            <textarea id="listing-request-message" value={requestMessage} maxLength={1000} rows={3} onChange={(event) => setRequestMessage(event.target.value)} placeholder="Introduce yourself or share a good time to connect." aria-describedby="listing-request-count" />
                            <div className="listing-request__form-footer"><span id="listing-request-count" aria-live="polite">{requestMessage.length}/1,000</span><button className="primary-button" type="submit" disabled={requestSubmitting}>{requestSubmitting ? <><span className="spinner" aria-hidden="true" /> Sending…</> : 'Send request'}</button></div>
                            {requestError && <p className="listing-request__error" role="alert">{requestError}</p>}
                          </form>}
        </section>
      </section>
    </div>
  </main>
}

function methodValue(listing: ListingDetail): string {
  if (listing.exchangeMethod === 'DONATION') return 'Free'
  if (listing.exchangeMethod === 'EXCHANGE') return 'Open to exchange'
  if (listing.price === null) return 'Price unavailable'
  const price = Number(listing.price)
  return Number.isFinite(price)
    ? `KES ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(price)}`
    : 'Price unavailable'
}

function getInitials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
}

function isValidListingId(id: string | null): id is string {
  return id !== null && /^[a-z0-9_-]{1,128}$/i.test(id)
}
