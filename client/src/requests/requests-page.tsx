import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useAuth } from '../auth/use-auth'
import { fetchListing } from '../listings/listings-api'
import type { ListingDetail } from '../listings/listings-api'
import {
  fetchMyRequests,
  fetchReceivedRequests,
  updateListingRequest,
} from '../listings/listings-api'
import type {
  ListingRequestAction,
  ManagedListingRequest,
} from '../listings/listings-api'
import './requests-page.css'

type RequestTab = 'mine' | 'received'
type RequestConfirmation = { requestId: string; action: ListingRequestAction } | null
type WorkingAction = { requestId: string; action: ListingRequestAction } | null

const requestTabs: Array<{ id: RequestTab; label: string }> = [
  { id: 'mine', label: 'My Requests' },
  { id: 'received', label: 'Received Requests' },
]

const requestStatusLabels: Record<ManagedListingRequest['status'], string> = {
  PENDING: 'Awaiting response',
  ACCEPTED: 'Accepted',
  REJECTED: 'Not accepted',
  CANCELLED: 'Cancelled',
}

export function RequestsPage({ onNavigate }: { onNavigate?: (path: string) => void } = {}) {
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState<RequestTab>('mine')
  const [requests, setRequests] = useState<ManagedListingRequest[]>([])
  const [listingDetails, setListingDetails] = useState<Record<string, ListingDetail | null>>({})
  const [loading, setLoading] = useState(true)
  const [listingDetailsLoading, setListingDetailsLoading] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [confirmation, setConfirmation] = useState<RequestConfirmation>(null)
  const [working, setWorking] = useState<WorkingAction>(null)
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState('')
  const actionLocks = useRef(new Set<string>())
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setListingDetailsLoading(false)
    setError('')
    setRequests([])
    setListingDetails({})

    const loadRequests = activeTab === 'mine' ? fetchMyRequests : fetchReceivedRequests
    loadRequests(controller.signal)
      .then(async (result) => {
        if (!active) return
        setRequests(result)
        setLoading(false)

        const listingIds = Array.from(new Set(
          result
            .filter((request) => request.listing.status === 'AVAILABLE')
            .map((request) => request.listingId),
        ))
        if (!listingIds.length) return

        setListingDetailsLoading(true)
        const details = await Promise.all(listingIds.map(async (id) => {
          try {
            return [id, await fetchListing(id, controller.signal)] as const
          } catch (caught) {
            if (controller.signal.aborted) throw caught
            return [id, null] as const
          }
        }))
        if (active) setListingDetails(Object.fromEntries(details))
      })
      .catch((caught: unknown) => {
        if (!active || (caught instanceof DOMException && caught.name === 'AbortError')) return
        setError(caught instanceof Error ? caught.message : 'Requests could not be loaded.')
      })
      .finally(() => {
        if (!active) return
        setLoading(false)
        setListingDetailsLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [activeTab, retry, user?.id])

  function chooseTab(tab: RequestTab) {
    setActiveTab(tab)
    setConfirmation(null)
    setFeedback('')
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const currentIndex = requestTabs.findIndex((tab) => tab.id === activeTab)
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? requestTabs.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : requestTabs.length - 1)) % requestTabs.length
    const nextTab = requestTabs[nextIndex]
    chooseTab(nextTab.id)
    tabButtons.current[nextIndex]?.focus()
  }

  function askForConfirmation(requestId: string, action: ListingRequestAction) {
    setConfirmation({ requestId, action })
    setActionErrors((current) => ({ ...current, [requestId]: '' }))
  }

  async function performAction(requestId: string, action: ListingRequestAction) {
    if (actionLocks.current.has(requestId)) return
    actionLocks.current.add(requestId)
    setWorking({ requestId, action })
    setActionErrors((current) => ({ ...current, [requestId]: '' }))
    setFeedback('')
    try {
      await updateListingRequest(requestId, action)
      setConfirmation(null)
      setFeedback(action === 'cancel'
        ? 'Your request was cancelled.'
        : action === 'accept'
          ? 'Request accepted. The listing has been reserved.'
          : 'Request rejected.')
      setRetry((current) => current + 1)
    } catch (caught) {
      setActionErrors((current) => ({
        ...current,
        [requestId]: caught instanceof Error ? caught.message : 'The request could not be updated. Please try again.',
      }))
    } finally {
      actionLocks.current.delete(requestId)
      setWorking(null)
    }
  }

  const requestsByListing = activeTab === 'received' ? groupRequestsByListing(requests) : []

  return (
    <main className="requests-page" aria-labelledby="requests-title">
      <header className="requests-heading">
        <p className="eyebrow"><span className="eyebrow-dot" /> Your LoopCampus activity</p>
        <h1 id="requests-title">Requests.</h1>
        <p>Keep track of items you’ve asked for and the interest in things you’ve listed.</p>
      </header>

      <div className="requests-tabs" role="tablist" aria-label="Request activity">
        {requestTabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => { tabButtons.current[index] = element }}
            className={`requests-tab${activeTab === tab.id ? ' is-active' : ''}`}
            id={`requests-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls="requests-panel"
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => chooseTab(tab.id)}
            onKeyDown={handleTabKeyDown}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <section
        className="requests-panel"
        id="requests-panel"
        role="tabpanel"
        aria-labelledby={`requests-tab-${activeTab}`}
        tabIndex={0}
      >
        {feedback && <p className="requests-feedback" role="status">{feedback}</p>}
        {error ? (
          <div className="requests-state requests-state--error" role="alert">
            <p className="requests-state__eyebrow">A moment, please</p>
            <h2>We couldn’t load your requests.</h2>
            <p>{error}</p>
            <button className="outline-button" type="button" onClick={() => setRetry((current) => current + 1)}>Try again</button>
          </div>
        ) : loading ? (
          <div className="requests-loading" role="status" aria-busy="true">
            <span className="spinner dark" /> Loading {activeTab === 'mine' ? 'your requests' : 'requests for your listings'}…
          </div>
        ) : activeTab === 'mine' ? (
          requests.length ? (
            <div className="my-requests-list">
              {requests.map((request) => (
                <RequestCard
                  key={request.id}
                  request={request}
                  tab="mine"
                  listing={listingDetails[request.listingId] ?? null}
                  listingDetailsLoading={listingDetailsLoading}
                  confirmation={confirmation}
                  working={working}
                  actionError={actionErrors[request.id] ?? ''}
                  onAsk={askForConfirmation}
                  onConfirm={performAction}
                  onDismissConfirmation={() => setConfirmation(null)}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          ) : (
            <EmptyRequests tab="mine" />
          )
        ) : requests.length ? (
          <div className="received-requests-list">
            {requestsByListing.map((group) => (
              <section className="received-listing-group" key={group.listing.id} aria-labelledby={`received-listing-${group.listing.id}`}>
                <ListingOverview
                  request={group.requests[0]}
                  listing={listingDetails[group.listing.id] ?? null}
                  listingDetailsLoading={listingDetailsLoading}
                  titleId={`received-listing-${group.listing.id}`}
                />
                <div className="received-listing-group__requests">
                  {group.requests.map((request) => (
                    <RequestCard
                      key={request.id}
                      request={request}
                      tab="received"
                      listing={listingDetails[request.listingId] ?? null}
                      listingDetailsLoading={listingDetailsLoading}
                      confirmation={confirmation}
                      working={working}
                      actionError={actionErrors[request.id] ?? ''}
                      onAsk={askForConfirmation}
                      onConfirm={performAction}
                      onDismissConfirmation={() => setConfirmation(null)}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <EmptyRequests tab="received" />
        )}
      </section>
    </main>
  )
}

function RequestCard({
  request,
  tab,
  listing,
  listingDetailsLoading,
  confirmation,
  working,
  actionError,
  onAsk,
  onConfirm,
  onDismissConfirmation,
  onNavigate,
}: {
  request: ManagedListingRequest
  tab: RequestTab
  listing: ListingDetail | null
  listingDetailsLoading: boolean
  confirmation: RequestConfirmation
  working: WorkingAction
  actionError: string
  onAsk: (requestId: string, action: ListingRequestAction) => void
  onConfirm: (requestId: string, action: ListingRequestAction) => void
  onDismissConfirmation: () => void
  onNavigate?: (path: string) => void
}) {
  const pendingAction = confirmation?.requestId === request.id ? confirmation.action : null
  const currentAction = working?.requestId === request.id ? working.action : null
  const actionsDisabled = currentAction !== null

  return (
    <article className={`request-card request-card--${tab === 'mine' ? 'mine' : 'received'}`}>
      {tab === 'mine' && (
        <ListingOverview
          request={request}
          listing={listing}
          listingDetailsLoading={listingDetailsLoading}
        />
      )}
      <div className="request-card__content">
        <div className="request-card__topline">
          <span className={`request-status request-status--${request.status.toLowerCase()}`}>{requestStatusLabels[request.status]}</span>
          <time dateTime={request.createdAt}>Requested {formatRequestDate(request.createdAt)}</time>
        </div>

        {tab === 'mine' ? (
          <div className="request-person">
            <span>Listing owner</span>
            {listing?.owner
              ? <strong>{listing.owner.fullName}<small>{listing.owner.institution}</small></strong>
              : <strong className="request-person__unavailable">{listingDetailsLoading ? 'Loading owner details…' : 'Owner details unavailable'}</strong>}
          </div>
        ) : (
          <div className="request-person">
            <span>Requested by</span>
            <strong>{request.requester.fullName}<small>{request.requester.institution}</small></strong>
          </div>
        )}

        {request.message && <div className="request-message"><span>Message</span><p>{request.message}</p></div>}

        {request.status === 'ACCEPTED' && (
          <p className="request-reserved-note" role="status">
            This listing has been reserved. Manage the handover and completion confirmations in My Exchanges.
            {onNavigate && <> <button className="inline-link" type="button" onClick={() => onNavigate('/exchanges')}>Open My Exchanges</button></>}
          </p>
        )}
        {request.status === 'REJECTED' && <p className="request-outcome-note">This request was not accepted.</p>}
        {request.status === 'CANCELLED' && <p className="request-outcome-note">This request was cancelled.</p>}

        {request.status === 'PENDING' && tab === 'mine' && (
          <div className="request-card__actions">
            {pendingAction === 'cancel' ? (
              <ConfirmationActions
                action="cancel"
                busy={currentAction === 'cancel'}
                onConfirm={() => onConfirm(request.id, 'cancel')}
                onDismiss={onDismissConfirmation}
              />
            ) : (
              <button
                className="outline-button"
                type="button"
                disabled={actionsDisabled}
                onClick={() => onAsk(request.id, 'cancel')}
              >
                Cancel request
              </button>
            )}
          </div>
        )}

        {request.status === 'PENDING' && tab === 'received' && (
          <div className="request-card__actions">
            {pendingAction ? (
              <ConfirmationActions
                action={pendingAction}
                busy={currentAction === pendingAction}
                onConfirm={() => onConfirm(request.id, pendingAction)}
                onDismiss={onDismissConfirmation}
              />
            ) : (
              <>
                <button className="primary-button" type="button" disabled={actionsDisabled} onClick={() => onAsk(request.id, 'accept')}>Accept request</button>
                <button className="outline-button" type="button" disabled={actionsDisabled} onClick={() => onAsk(request.id, 'reject')}>Reject</button>
              </>
            )}
          </div>
        )}
        {actionError && <p className="request-action-error" role="alert">{actionError}</p>}
      </div>
    </article>
  )
}

function ConfirmationActions({
  action,
  busy,
  onConfirm,
  onDismiss,
}: {
  action: ListingRequestAction
  busy: boolean
  onConfirm: () => void
  onDismiss: () => void
}) {
  const actionLabel = action === 'cancel' ? 'cancel this request' : action === 'accept' ? 'accept this request' : 'reject this request'
  return (
    <div className="request-confirmation" role="group" aria-label={`Confirm ${actionLabel}`}>
      <p>{action === 'accept'
        ? 'Accepting will reserve this listing for the requester.'
        : `Are you sure you want to ${actionLabel}?`}</p>
      <button className={action === 'accept' ? 'primary-button' : 'outline-button'} type="button" disabled={busy} onClick={onConfirm}>
        {busy ? 'Updating…' : action === 'cancel' ? 'Confirm cancellation' : action === 'accept' ? 'Confirm acceptance' : 'Confirm rejection'}
      </button>
      <button className="text-button" type="button" disabled={busy} onClick={onDismiss}>Keep request</button>
    </div>
  )
}

function ListingOverview({
  request,
  listing,
  listingDetailsLoading,
  titleId,
}: {
  request: ManagedListingRequest
  listing: ListingDetail | null
  listingDetailsLoading: boolean
  titleId?: string
}) {
  return (
    <div className="request-listing">
      <RequestListingImage
        key={listing?.images[0]?.url || request.listing.id}
        url={listing?.images[0]?.url ?? ''}
        title={request.listing.title}
        loading={listingDetailsLoading && request.listing.status === 'AVAILABLE'}
      />
      <div className="request-listing__details">
        <span className="request-listing__eyebrow">Campus listing</span>
        <h2 id={titleId}>{request.listing.title}</h2>
        <p className="request-listing__terms">
          {listing
            ? exchangeTerms(listing)
            : listingDetailsLoading && request.listing.status === 'AVAILABLE'
              ? 'Loading listing details…'
              : 'Price and exchange details are unavailable for this listing state.'}
        </p>
        {listing?.desiredExchange && <p className="request-listing__trade">Looking for: {listing.desiredExchange}</p>}
      </div>
    </div>
  )
}

function RequestListingImage({ url, title, loading }: { url: string; title: string; loading: boolean }) {
  const [failed, setFailed] = useState(false)
  return url && !failed
    ? <img className="request-listing__image" src={url} alt={title} loading="lazy" onError={() => setFailed(true)} />
    : <div className="request-listing__image request-listing__image--fallback" role="img" aria-label={`${title}: ${loading ? 'listing photo loading' : 'listing photo unavailable'}`}>
      {loading ? 'Loading photo…' : 'Photo unavailable'}
    </div>
}

function EmptyRequests({ tab }: { tab: RequestTab }) {
  const mine = tab === 'mine'
  return (
    <div className="requests-state requests-state--empty">
      <p className="requests-state__eyebrow">{mine ? 'A fresh start' : 'Your listings'}</p>
      <h2>{mine ? 'No requests yet.' : 'No incoming requests yet.'}</h2>
      <p>{mine
        ? 'When you ask for an item in the marketplace, it will appear here.'
        : 'When someone requests one of your available listings, you’ll find it here.'}</p>
    </div>
  )
}

function groupRequestsByListing(requests: ManagedListingRequest[]) {
  const groups = new Map<string, ManagedListingRequest[]>()
  for (const request of requests) {
    const existing = groups.get(request.listingId)
    if (existing) existing.push(request)
    else groups.set(request.listingId, [request])
  }
  return Array.from(groups, ([, groupedRequests]) => ({
    listing: groupedRequests[0].listing,
    requests: groupedRequests,
  }))
}

function exchangeTerms(listing: ListingDetail): string {
  if (listing.exchangeMethod === 'DONATION') return 'Free to a new home'
  if (listing.exchangeMethod === 'EXCHANGE') return 'Open to exchange'
  if (listing.price === null) return 'Price unavailable'
  const price = Number(listing.price)
  return Number.isFinite(price)
    ? `KES ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(price)}`
    : 'Price unavailable'
}

function formatRequestDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'date unavailable'
    : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(date)
}
