import { useEffect, useState } from 'react'
import type { FormEvent, MouseEvent } from 'react'
import {
  EXCHANGE_METHODS,
  ITEM_CONDITIONS,
  LISTING_CATEGORIES,
  fetchListings,
} from './listings-api'
import type {
  ExchangeMethod,
  ItemCondition,
  ListingCategory,
  ListingPage,
  ListingSearch,
  MarketplaceListing,
} from './listings-api'
import './marketplace.css'

const PAGE_SIZE = 12

const categoryLabels: Record<ListingCategory, string> = {
  BOOKS_AND_ACADEMIC_MATERIALS: 'Books & academic',
  ELECTRONICS: 'Electronics',
  FURNITURE_AND_HOUSEHOLD_ITEMS: 'Furniture & home',
  CLOTHING_AND_PERSONAL_ITEMS: 'Clothing & personal',
}

const conditionLabels: Record<ItemCondition, string> = {
  LIKE_NEW: 'Like new', GOOD: 'Good', FAIR: 'Fair', POOR: 'Well loved',
}

const methodLabels: Record<ExchangeMethod, string> = {
  SALE: 'For sale', DONATION: 'Free', EXCHANGE: 'Exchange',
}

export function MarketplacePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [queryDraft, setQueryDraft] = useState('')
  const [filters, setFilters] = useState<Omit<ListingSearch, 'page' | 'limit'>>({})
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<ListingPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchListings({ ...filters, page, limit: PAGE_SIZE }, controller.signal)
      .then((nextResult) => setResult(nextResult))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return
        setError(caught instanceof Error ? caught.message : 'Listings could not be loaded.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [filters, page, retryKey])

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    setPage(1)
    setFilters((current) => ({ ...current, q: queryDraft.trim() || undefined }))
  }

  function updateFilter<K extends 'category' | 'condition' | 'exchangeMethod'>(
    key: K,
    value: ListingSearch[K] | '',
  ) {
    setLoading(true)
    setError('')
    setPage(1)
    setFilters((current) => ({ ...current, [key]: value || undefined }))
  }

  function clearFilters() {
    setLoading(true)
    setError('')
    setQueryDraft('')
    setFilters({})
    setPage(1)
  }

  const pageCount = result?.meta.totalPages ?? 0
  const firstItem = result?.meta.total ? (page - 1) * PAGE_SIZE + 1 : 0
  const lastItem = Math.min(page * PAGE_SIZE, result?.meta.total ?? 0)

  return (
    <main className="marketplace-page">
      <section className="marketplace-intro" aria-labelledby="marketplace-title">
        <div className="marketplace-intro__copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> Kisii University · student marketplace</p>
          <h1 id="marketplace-title">Good things<br />find a <em>next life.</em></h1>
          <p className="marketplace-intro__lead">Discover useful finds from around campus. Buy, give, or trade with your university community.</p>
        </div>
        <div className="marketplace-intro__note">
          <span className="marketplace-intro__index">A campus collection</span>
          <p>Useful things,<br /><em>passed forward.</em></p>
          <span className="marketplace-intro__rule" />
          <span className="marketplace-intro__caption">Find your next good thing at Kisii University.</span>
        </div>
      </section>

      <section className="discovery" aria-labelledby="discover-title">
        <div className="discovery__heading">
          <div>
            <p className="eyebrow">The marketplace</p>
            <h2 id="discover-title">Find something useful.</h2>
          </div>
          <span className="discovery__count" aria-live="polite">
            {loading ? 'Finding listings…' : `${result?.meta.total ?? 0} ${result?.meta.total === 1 ? 'listing' : 'listings'}`}
          </span>
        </div>

        <div className="discovery-tools">
          <form className="listing-search" onSubmit={search} role="search">
            <label className="sr-only" htmlFor="listing-search">Search listings</label>
            <span className="listing-search__icon" aria-hidden="true" />
            <input
              id="listing-search"
              type="search"
              maxLength={100}
              placeholder="Search books, furniture, electronics…"
              value={queryDraft}
              onChange={(event) => setQueryDraft(event.target.value)}
            />
            <button className="listing-search__submit" type="submit">Search</button>
          </form>
          <div className="listing-filters" aria-label="Filter listings">
            <label>
              <span className="sr-only">Category</span>
              <select aria-label="Category" value={filters.category ?? ''} onChange={(event) => updateFilter('category', event.target.value as ListingCategory | '')}>
                <option value="">All categories</option>
                {LISTING_CATEGORIES.map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Condition</span>
              <select aria-label="Condition" value={filters.condition ?? ''} onChange={(event) => updateFilter('condition', event.target.value as ItemCondition | '')}>
                <option value="">Any condition</option>
                {ITEM_CONDITIONS.map((condition) => <option key={condition} value={condition}>{conditionLabels[condition]}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Exchange method</span>
              <select aria-label="Exchange method" value={filters.exchangeMethod ?? ''} onChange={(event) => updateFilter('exchangeMethod', event.target.value as ExchangeMethod | '')}>
                <option value="">Any exchange</option>
                {EXCHANGE_METHODS.map((method) => <option key={method} value={method}>{methodLabels[method]}</option>)}
              </select>
            </label>
          </div>
        </div>

        {error ? (
          <div className="marketplace-message marketplace-message--error" role="alert">
            <div><strong>We couldn’t load the marketplace.</strong><p>{error}</p></div>
              <button className="outline-button" type="button" onClick={() => { setLoading(true); setError(''); setRetryKey((key) => key + 1) }}>Try again</button>
          </div>
        ) : loading ? (
          <div className="listing-grid" aria-label="Loading listings" aria-busy="true">
            {Array.from({ length: 6 }, (_, index) => <div className="listing-skeleton" key={index}><div /><span /><span /></div>)}
          </div>
        ) : result?.data.length ? (
          <>
            <div className="listing-grid">
              {result.data.map((listing) => <ListingCard key={listing.id} listing={listing} onNavigate={onNavigate} />)}
            </div>
            {pageCount > 1 && <nav className="pagination" aria-label="Listing pages">
              <span className="pagination__range">Showing {firstItem}–{lastItem} of {result.meta.total}</span>
              <div className="pagination__actions">
                <button type="button" className="pagination__button" disabled={page <= 1} onClick={() => { setLoading(true); setPage((current) => Math.max(1, current - 1)) }}>Previous</button>
                <span aria-live="polite">Page {page} of {pageCount}</span>
                <button type="button" className="pagination__button" disabled={page >= pageCount} onClick={() => { setLoading(true); setPage((current) => Math.min(pageCount, current + 1)) }}>Next</button>
              </div>
            </nav>}
          </>
        ) : (
          <div className="marketplace-message marketplace-message--empty">
            <span className="marketplace-message__eyebrow">Nothing here just yet</span>
            <h3>No listings match your search.</h3>
            <p>Try another phrase or clear a filter to see more of the campus collection.</p>
            <button className="outline-button" type="button" onClick={clearFilters}>Clear search and filters</button>
          </div>
        )}
      </section>
    </main>
  )
}

function ListingCard({ listing, onNavigate }: { listing: MarketplaceListing; onNavigate: (path: string) => void }) {
  const image = listing.images[0]
  const [imageFailed, setImageFailed] = useState(false)
  const detailPath = `/listings/${encodeURIComponent(listing.id)}`

  function openListing(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigate(detailPath)
  }

  return (
    <article className="listing-card">
      <a className="listing-card__link" href={detailPath} onClick={openListing} aria-label={`View ${listing.title}`}>
        <div className={`listing-card__image${!image || imageFailed ? ' listing-card__image--empty' : ''}`}>
          {image && !imageFailed
            ? <img src={image.url} alt={listing.title} loading="lazy" onError={() => setImageFailed(true)} />
            : <span>Image unavailable</span>}
          <span className="listing-card__method">{methodLabels[listing.exchangeMethod]}</span>
        </div>
        <div className="listing-card__body">
          <div className="listing-card__meta"><span>{categoryLabels[listing.category]}</span><span>{conditionLabels[listing.condition]}</span></div>
          <h3>{listing.title}</h3>
          <p className="listing-card__description">{listing.description}</p>
          <div className="listing-card__footer">
            <strong>{priceLabel(listing)}</strong>
            <span>{listing.owner.fullName}</span>
          </div>
        </div>
      </a>
    </article>
  )
}

function priceLabel(listing: MarketplaceListing): string {
  if (listing.exchangeMethod === 'DONATION') return 'Free'
  if (listing.exchangeMethod === 'EXCHANGE') return 'Open to trade'
  const price = Number(listing.price)
  return Number.isFinite(price) ? `KES ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(price)}` : 'Price unavailable'
}
