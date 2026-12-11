import { useRef, useState } from 'react'
import { withdrawListing } from '../listings/listings-api'
import type { ListingDetail, ListingStatus } from '../listings/listings-api'
import { ListingEditor } from './listing-editor'

const categoryLabels: Record<ListingDetail['category'], string> = {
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

export function ListingCard({
  listing,
  onNavigate,
  onMutated,
}: {
  listing: ListingDetail
  onNavigate: (path: string) => void
  onMutated: (message: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [confirmingWithdrawal, setConfirmingWithdrawal] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [error, setError] = useState('')
  const withdrawLock = useRef(false)
  const available = listing.status === 'AVAILABLE'

  async function confirmWithdrawal() {
    if (withdrawLock.current || !available) return
    withdrawLock.current = true
    setWithdrawing(true)
    setError('')
    try {
      await withdrawListing(listing.id)
      setConfirmingWithdrawal(false)
      onMutated('Your listing was withdrawn.')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The listing could not be withdrawn. Please try again.')
    } finally {
      withdrawLock.current = false
      setWithdrawing(false)
    }
  }

  return (
    <article className={`workspace-listing workspace-listing--${listing.status.toLowerCase()}`}>
      <div className="workspace-listing__photo">
        <ListingPhoto listing={listing} />
        {listing.images.length > 1 && <span className="workspace-listing__photo-count">{listing.images.length} photographs</span>}
      </div>
      <div className="workspace-listing__body">
        <div className="workspace-listing__topline">
          <span className={`workspace-listing__status workspace-listing__status--${listing.status.toLowerCase()}`}>
            <span className={`workspace-status-dot workspace-status-dot--${listing.status.toLowerCase()}`} />
            {statusLabels[listing.status]}
          </span>
          <time dateTime={listing.updatedAt}>Updated {formatDate(listing.updatedAt)}</time>
        </div>
        <p className="workspace-listing__category">{categoryLabels[listing.category]}</p>
        <h3>{listing.title}</h3>
        <p className="workspace-listing__description">{listing.description}</p>
        <div className="workspace-listing__details">
          <span>{conditionLabels[listing.condition]}</span>
          <span>{methodLabels[listing.exchangeMethod]}</span>
          {listing.exchangeMethod === 'SALE' && <strong>{formatPrice(listing.price)}</strong>}
          {listing.exchangeMethod === 'EXCHANGE' && listing.desiredExchange && <span className="workspace-listing__desired">Looking for: {listing.desiredExchange}</span>}
        </div>

        {available ? (
          <>
            <div className="workspace-listing__actions">
              <button className="primary-button" type="button" disabled={withdrawing} onClick={() => { setEditing(true); setConfirmingWithdrawal(false); setError('') }}>
                Edit listing
              </button>
              <button className="outline-button" type="button" disabled={withdrawing} onClick={() => { setConfirmingWithdrawal(true); setEditing(false); setError('') }}>
                Withdraw
              </button>
              <button className="workspace-listing__view" type="button" onClick={() => onNavigate(`/listings/${encodeURIComponent(listing.id)}`)}>
                View listing <span aria-hidden="true">↗</span>
              </button>
            </div>

            {editing && (
              <ListingEditor
                listing={listing}
                onCancel={() => setEditing(false)}
                onSaved={() => {
                  setEditing(false)
                  onMutated('Your listing was updated.')
                }}
              />
            )}

            {confirmingWithdrawal && (
              <div className="workspace-withdraw-confirm" role="group" aria-label={`Confirm withdrawal of ${listing.title}`}>
                <strong>Put this listing away?</strong>
                <p>It will no longer appear as available to the campus community.</p>
                <div>
                  <button className="outline-button" type="button" disabled={withdrawing} onClick={confirmWithdrawal}>
                    {withdrawing ? <><span className="spinner dark" /> Withdrawing…</> : 'Confirm withdrawal'}
                  </button>
                  <button className="text-button" type="button" disabled={withdrawing} onClick={() => setConfirmingWithdrawal(false)}>Keep listing</button>
                </div>
              </div>
            )}
            {error && <p className="workspace-action-error" role="alert">{error}</p>}
          </>
        ) : (
          <p className="workspace-listing__note">
            {listing.status === 'RESERVED'
              ? 'Editing and withdrawal are paused while this listing is reserved.'
              : listing.status === 'COMPLETED'
                ? 'This exchange is complete. Listing details are kept for your records.'
                : 'This listing has been withdrawn and is no longer available.'}
          </p>
        )}
      </div>
    </article>
  )
}

function ListingPhoto({ listing }: { listing: ListingDetail }) {
  const [failed, setFailed] = useState(false)
  const image = listing.images[0]
  return image && !failed
    ? <img src={image.url} alt={listing.title} loading="lazy" onError={() => setFailed(true)} />
    : <div className="workspace-listing__photo-fallback" role="img" aria-label={`${listing.title}: ${image ? 'photo unavailable' : 'no photo added'}`}>
      <span>{image ? 'Photo unavailable' : 'No photo yet'}</span>
      <strong>{listing.title}</strong>
    </div>
}

function formatPrice(value: string | number | null): string {
  if (value === null) return 'Price unavailable'
  const price = Number(value)
  return Number.isFinite(price)
    ? `KES ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(price)}`
    : 'Price unavailable'
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'date unavailable'
    : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(date)
}
