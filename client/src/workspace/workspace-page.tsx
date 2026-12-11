import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useAuth } from '../auth/use-auth'
import { fetchMyListings } from '../listings/listings-api'
import type { ListingDetail, ListingStatus } from '../listings/listings-api'
import { ListingCard } from './listing-card'
import './workspace.css'

type ListingFilter = 'ALL' | ListingStatus

const listingFilters: Array<{ id: ListingFilter; label: string }> = [
  { id: 'ALL', label: 'All listings' },
  { id: 'AVAILABLE', label: 'Available' },
  { id: 'RESERVED', label: 'Reserved' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'WITHDRAWN', label: 'Withdrawn' },
]

const listingStatuses: ListingStatus[] = ['AVAILABLE', 'RESERVED', 'COMPLETED', 'WITHDRAWN']

export function WorkspacePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user } = useAuth()
  const [listings, setListings] = useState<ListingDetail[]>([])
  const [filter, setFilter] = useState<ListingFilter>('ALL')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [feedback, setFeedback] = useState('')
  const filterButtons = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    fetchMyListings(controller.signal)
      .then((result) => {
        if (!active) return
        setListings(result)
        setError('')
      })
      .catch((caught: unknown) => {
        if (!active || (caught instanceof DOMException && caught.name === 'AbortError')) return
        setError(caught instanceof Error ? caught.message : 'Your listings could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => {
      active = false
      controller.abort()
    }
  }, [retry, user?.id])

  const counts = countListings(listings)
  const sortedListings = [...listings].sort((first, second) => {
    const firstDate = Date.parse(first.updatedAt)
    const secondDate = Date.parse(second.updatedAt)
    return (Number.isNaN(secondDate) ? 0 : secondDate) - (Number.isNaN(firstDate) ? 0 : firstDate)
  })
  const visibleListings = sortedListings.filter((listing) => filter === 'ALL' || listing.status === filter)

  function chooseFilter(nextFilter: ListingFilter) {
    setFilter(nextFilter)
    setFeedback('')
  }

  function handleFilterKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const currentIndex = listingFilters.findIndex((item) => item.id === filter)
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? listingFilters.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : listingFilters.length - 1)) % listingFilters.length
    chooseFilter(listingFilters[nextIndex].id)
    filterButtons.current[nextIndex]?.focus()
  }

  function handleMutation(message: string) {
    setFeedback(message)
    setError('')
    setLoading(true)
    setRetry((current) => current + 1)
  }

  function retryListings() {
    setError('')
    setLoading(true)
    setRetry((current) => current + 1)
  }

  return (
    <main className="workspace-page" aria-labelledby="workspace-title">
      <header className="workspace-heading">
        <div className="workspace-heading__copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> Your LoopCampus workspace</p>
          <h1 id="workspace-title">Make room for<br /><em>what’s next.</em></h1>
          <p>Keep an eye on the useful things you’ve shared with the campus community.</p>
        </div>
        <aside className="workspace-heading__aside">
          <span className="workspace-heading__mark" aria-hidden="true">↻</span>
          <p>Good things find<br />a next life.</p>
          <span>KISII UNIVERSITY · CIRCULAR CAMPUS</span>
        </aside>
      </header>

      <section className="workspace-overview" aria-label="Listing overview">
        <div className="workspace-overview__total">
          <span>All your listings</span>
          <strong>{counts.total}</strong>
          <small>{counts.total === 1 ? 'useful thing in circulation' : 'useful things in circulation'}</small>
        </div>
        {listingStatuses.map((status) => (
          <button
            className="workspace-overview__stat"
            key={status}
            type="button"
            onClick={() => chooseFilter(status)}
            aria-label={`Show ${statusLabel(status).toLowerCase()} listings, ${counts[status]}`}
          >
            <span className={`workspace-status-dot workspace-status-dot--${status.toLowerCase()}`} />
            <span>{statusLabel(status)}</span>
            <strong>{counts[status]}</strong>
          </button>
        ))}
      </section>

      <section className="workspace-listings" aria-labelledby="workspace-listings-title">
        <div className="workspace-listings__heading">
          <div>
            <p className="eyebrow">Your contributions</p>
            <h2 id="workspace-listings-title">My Listings.</h2>
          </div>
          <button className="primary-button workspace-add-button" type="button" onClick={() => onNavigate('/listings/new')}>
            List an item <span aria-hidden="true">↗</span>
          </button>
        </div>

        <div className="workspace-filters" role="tablist" aria-label="Filter my listings">
          {listingFilters.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => { filterButtons.current[index] = element }}
              className={`workspace-filter${filter === item.id ? ' is-active' : ''}`}
              id={`workspace-filter-${item.id.toLowerCase()}`}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              aria-controls="workspace-listing-panel"
              tabIndex={filter === item.id ? 0 : -1}
              aria-label={`${item.label}, ${item.id === 'ALL' ? counts.total : counts[item.id]}`}
              onClick={() => chooseFilter(item.id)}
              onKeyDown={handleFilterKeyDown}
            >
              {item.label}<span>{item.id === 'ALL' ? counts.total : counts[item.id]}</span>
            </button>
          ))}
        </div>

        <section
          className="workspace-listing-panel"
          id="workspace-listing-panel"
          role="tabpanel"
          aria-labelledby={`workspace-filter-${filter.toLowerCase()}`}
          tabIndex={0}
        >
          {feedback && <p className="workspace-feedback" role="status">{feedback}</p>}
          {error ? (
            <div className="workspace-state workspace-state--error" role="alert">
              <p className="workspace-state__eyebrow">A moment, please</p>
              <h3>We couldn’t load your listings.</h3>
              <p>{error}</p>
              <button className="outline-button" type="button" onClick={retryListings}>Try again</button>
            </div>
          ) : loading ? (
            <div className="workspace-loading" role="status" aria-busy="true">
              <span className="spinner dark" /> Gathering your listings…
            </div>
          ) : !listings.length ? (
            <div className="workspace-state workspace-state--empty">
              <p className="workspace-state__eyebrow">A fresh start</p>
              <h3>Your shelf is still open.</h3>
              <p>List something useful and give it a chance to find its next home.</p>
              <button className="primary-button" type="button" onClick={() => onNavigate('/listings/new')}>Create your first listing <span aria-hidden="true">↗</span></button>
            </div>
          ) : !visibleListings.length ? (
            <div className="workspace-state workspace-state--empty">
              <p className="workspace-state__eyebrow">Nothing in this collection</p>
              <h3>No {listingFilters.find((item) => item.id === filter)?.label.toLowerCase()}.</h3>
              <p>Try another status to see more of your listings.</p>
              <button className="text-button" type="button" onClick={() => chooseFilter('ALL')}>Show all listings</button>
            </div>
          ) : (
            <div className="workspace-list">
              {visibleListings.map((listing) => (
                <ListingCard
                  key={listing.id}
                  listing={listing}
                  onNavigate={onNavigate}
                  onMutated={handleMutation}
                />
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  )
}

function countListings(listings: ListingDetail[]): Record<'total' | ListingStatus, number> {
  return listings.reduce<Record<'total' | ListingStatus, number>>((counts, listing) => {
    counts.total += 1
    counts[listing.status] += 1
    return counts
  }, { total: 0, AVAILABLE: 0, RESERVED: 0, COMPLETED: 0, WITHDRAWN: 0 })
}

function statusLabel(status: ListingStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase()
}
