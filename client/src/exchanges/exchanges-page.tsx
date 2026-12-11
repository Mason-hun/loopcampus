import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useAuth } from '../auth/use-auth'
import { fetchMyExchanges, updateExchange } from './exchanges-api'
import type { ExchangeStatus, ExchangeTransaction } from './exchanges-api'
import './exchanges-page.css'

type ExchangeFilter = 'all' | ExchangeStatus
type Confirmation = { exchangeId: string; action: 'cancel' } | null

const filters: Array<{ id: ExchangeFilter; label: string }> = [
  { id: 'all', label: 'All exchanges' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'CANCELLED', label: 'Cancelled' },
]

export function ExchangesPage() {
  const { user } = useAuth()
  const [exchanges, setExchanges] = useState<ExchangeTransaction[]>([])
  const [filter, setFilter] = useState<ExchangeFilter>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [confirmation, setConfirmation] = useState<Confirmation>(null)
  const [working, setWorking] = useState<{ exchangeId: string; action: 'cancel' | 'confirm-completion' } | null>(null)
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState('')
  const actionLocks = useRef(new Set<string>())
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setError('')
    fetchMyExchanges(controller.signal)
      .then((result) => { if (active) setExchanges(result) })
      .catch((caught: unknown) => {
        if (!active || (caught instanceof DOMException && caught.name === 'AbortError')) return
        setError(caught instanceof Error ? caught.message : 'Exchanges could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => {
      active = false
      controller.abort()
    }
  }, [retry, user?.id])

  const visibleExchanges = exchanges.filter((exchange) => filter === 'all' || exchange.status === filter)

  function chooseFilter(nextFilter: ExchangeFilter) {
    setFilter(nextFilter)
    setConfirmation(null)
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const currentIndex = filters.findIndex((item) => item.id === filter)
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? filters.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : filters.length - 1)) % filters.length
    chooseFilter(filters[nextIndex].id)
    tabButtons.current[nextIndex]?.focus()
  }

  async function performAction(exchange: ExchangeTransaction, action: 'cancel' | 'confirm-completion') {
    if (actionLocks.current.size > 0) return
    actionLocks.current.add(exchange.id)
    setWorking({ exchangeId: exchange.id, action })
    setActionErrors((current) => ({ ...current, [exchange.id]: '' }))
    setFeedback('')
    try {
      await updateExchange(exchange.id, action)
      setConfirmation(null)
      setFeedback(action === 'cancel'
        ? 'The exchange was cancelled.'
        : 'Your completion confirmation was recorded.')
      setRetry((current) => current + 1)
    } catch (caught) {
      setActionErrors((current) => ({
        ...current,
        [exchange.id]: caught instanceof Error ? caught.message : 'The exchange could not be updated. Please try again.',
      }))
    } finally {
      actionLocks.current.delete(exchange.id)
      setWorking(null)
    }
  }

  return (
    <main className="exchanges-page" aria-labelledby="exchanges-title">
      <header className="exchanges-heading">
        <p className="eyebrow"><span className="eyebrow-dot" /> Your LoopCampus activity</p>
        <h1 id="exchanges-title">My Exchanges.</h1>
        <p>Follow each handover, see who still needs to confirm, and keep your campus exchanges in one place.</p>
      </header>

      <div className="exchanges-tabs" role="tablist" aria-label="Filter exchanges">
        {filters.map((item, index) => (
          <button
            key={item.id}
            ref={(element) => { tabButtons.current[index] = element }}
            className={`exchanges-tab${filter === item.id ? ' is-active' : ''}`}
            id={`exchanges-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            aria-controls="exchanges-panel"
            tabIndex={filter === item.id ? 0 : -1}
            onClick={() => chooseFilter(item.id)}
            onKeyDown={handleTabKeyDown}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section
        className="exchanges-panel"
        id="exchanges-panel"
        role="tabpanel"
        aria-labelledby={`exchanges-tab-${filter}`}
        tabIndex={0}
      >
        {feedback && <p className="exchanges-feedback" role="status">{feedback}</p>}
        {error ? (
          <div className="exchanges-state exchanges-state--error" role="alert">
            <p className="exchanges-state__eyebrow">A moment, please</p>
            <h2>We couldn’t load your exchanges.</h2>
            <p>{error}</p>
            <button className="outline-button" type="button" onClick={() => setRetry((current) => current + 1)}>Try again</button>
          </div>
        ) : loading ? (
          <div className="exchanges-loading" role="status" aria-busy="true">
            <span className="spinner dark" /> Loading your exchanges…
          </div>
        ) : !exchanges.length ? (
          <div className="exchanges-state exchanges-state--empty">
            <p className="exchanges-state__eyebrow">A fresh start</p>
            <h2>No exchanges yet.</h2>
            <p>When a listing owner accepts your request, the exchange will appear here.</p>
          </div>
        ) : !visibleExchanges.length ? (
          <div className="exchanges-state exchanges-state--empty">
            <p className="exchanges-state__eyebrow">Nothing in this collection</p>
            <h2>No {filters.find((item) => item.id === filter)?.label.toLowerCase()}.</h2>
            <p>Choose another tab to see your other exchanges.</p>
          </div>
        ) : (
          <div className="exchanges-list">
            {visibleExchanges.map((exchange) => (
              <ExchangeCard
                key={exchange.id}
                exchange={exchange}
                userId={user?.id ?? ''}
                confirmation={confirmation?.exchangeId === exchange.id ? confirmation : null}
                working={working?.exchangeId === exchange.id ? working.action : null}
                mutationInProgress={working !== null}
                actionError={actionErrors[exchange.id] ?? ''}
                onAskCancel={() => {
                  setConfirmation({ exchangeId: exchange.id, action: 'cancel' })
                  setActionErrors((current) => ({ ...current, [exchange.id]: '' }))
                }}
                onDismissCancel={() => setConfirmation(null)}
                onAction={(action) => performAction(exchange, action)}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

function ExchangeCard({
  exchange,
  userId,
  confirmation,
  working,
  mutationInProgress,
  actionError,
  onAskCancel,
  onDismissCancel,
  onAction,
}: {
  exchange: ExchangeTransaction
  userId: string
  confirmation: Confirmation
  working: 'cancel' | 'confirm-completion' | null
  mutationInProgress: boolean
  actionError: string
  onAskCancel: () => void
  onDismissCancel: () => void
  onAction: (action: 'cancel' | 'confirm-completion') => void
}) {
  const { request, status, requesterConfirmedAt, ownerConfirmedAt } = exchange
  const { listing, requester } = request
  const listingMethod = listing.exchangeMethod === 'SALE'
    ? `FOR SALE · ${formatPrice(listing.price)}`
    : listing.exchangeMethod === 'DONATION'
      ? 'FREE TO A NEW HOME'
      : 'OPEN TO EXCHANGE'
  const isRequester = userId === requester.id
  const currentParticipant = isRequester ? requester : listing.owner
  const otherParticipant = isRequester ? listing.owner : requester
  const currentConfirmation = isRequester ? requesterConfirmedAt : ownerConfirmedAt
  const otherConfirmation = isRequester ? ownerConfirmedAt : requesterConfirmedAt
  const statusLabel = status === 'IN_PROGRESS'
    ? currentConfirmation ? 'Awaiting other participant' : otherConfirmation ? 'Awaiting your confirmation' : 'In progress'
    : status === 'COMPLETED' ? 'Completed' : 'Cancelled'

  return (
    <article className={`exchange-card exchange-card--${status.toLowerCase()}`}>
      <div className="exchange-card__listing">
        <div className="exchange-card__monogram" aria-hidden="true">{getInitials(listing.title)}</div>
        <div className="exchange-card__listing-copy">
          <span className="exchange-card__eyebrow">Campus listing · {listingMethod}</span>
          <h2>{listing.title}</h2>
        </div>
      </div>

      <div className="exchange-card__content">
        <div className="exchange-card__topline">
          <span className={`exchange-status exchange-status--${status.toLowerCase()}${status === 'IN_PROGRESS' && (currentConfirmation || otherConfirmation) ? ' exchange-status--waiting' : ''}`}>
            {statusLabel}
          </span>
          <time dateTime={exchange.createdAt}>Started {formatDate(exchange.createdAt)}</time>
        </div>

        <div className="exchange-participants">
          <Participant
            label="Listing owner"
            participant={listing.owner}
            confirmedAt={ownerConfirmedAt}
            status={status}
          />
          <Participant
            label="Requester"
            participant={requester}
            confirmedAt={requesterConfirmedAt}
            status={status}
          />
        </div>

        {status === 'IN_PROGRESS' && (
          <div className="exchange-next-step" role="status">
            <strong>{currentConfirmation ? 'Your confirmation is recorded.' : otherConfirmation ? 'The other participant has confirmed.' : 'Next step'}</strong>
            <p>{currentConfirmation
              ? `Waiting for ${otherParticipant.fullName} to confirm completion.`
              : otherConfirmation
                ? 'Confirm completion once the handover is complete.'
                : 'After the handover, either participant can confirm. Both confirmations are needed to complete the exchange.'}</p>
          </div>
        )}
        {status === 'COMPLETED' && (
          <p className="exchange-outcome" role="status">
            Completed{exchange.completedAt ? ` ${formatDate(exchange.completedAt)}` : ''}.
            {exchange.handoverAt && <> Handover recorded {formatDate(exchange.handoverAt)}.</>}
          </p>
        )}
        {status === 'CANCELLED' && <p className="exchange-outcome" role="status">This exchange was cancelled.</p>}

        {status === 'IN_PROGRESS' && (
          <div className="exchange-card__actions">
            {!currentConfirmation && (
              <button
                className="primary-button"
                type="button"
                disabled={mutationInProgress}
                onClick={() => onAction('confirm-completion')}
              >
                {working === 'confirm-completion' ? <><span className="spinner" aria-hidden="true" /> Confirming…</> : 'Confirm completion'}
              </button>
            )}
            {confirmation?.action === 'cancel' ? (
              <div className="exchange-cancel-confirm" role="group" aria-label="Confirm exchange cancellation">
                <p>Cancel this exchange? The listing will become available again.</p>
                <button className="outline-button" type="button" disabled={mutationInProgress} onClick={() => onAction('cancel')}>
                  {working === 'cancel' ? 'Cancelling…' : 'Confirm cancellation'}
                </button>
                <button className="text-button" type="button" disabled={mutationInProgress} onClick={onDismissCancel}>Keep exchange</button>
              </div>
            ) : (
              <button className="outline-button" type="button" disabled={mutationInProgress} onClick={onAskCancel}>Cancel exchange</button>
            )}
          </div>
        )}
        {actionError && <p className="exchange-action-error" role="alert">{actionError}</p>}
        <p className="exchange-current-user">You are listed as {currentParticipant.fullName}.</p>
      </div>
    </article>
  )
}

function Participant({
  label,
  participant,
  confirmedAt,
  status,
}: {
  label: string
  participant: { fullName: string; institution: string }
  confirmedAt: string | null
  status: ExchangeStatus
}) {
  return (
    <div className="exchange-participant">
      <span>{label}</span>
      <strong>{participant.fullName}<small>{participant.institution}</small></strong>
      <span className={`exchange-confirmation${confirmedAt ? ' is-confirmed' : ''}`}>
        {status === 'CANCELLED'
          ? 'Not applicable'
          : confirmedAt
            ? `Confirmed ${formatDate(confirmedAt)}`
            : status === 'COMPLETED'
              ? 'Confirmation recorded'
              : 'Awaiting confirmation'}
      </span>
    </div>
  )
}

function getInitials(title: string): string {
  return title.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'date unavailable'
    : new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(date)
}

function formatPrice(value: string | number | null): string {
  if (value === null) return 'PRICE UNAVAILABLE'
  const price = Number(value)
  return Number.isFinite(price)
    ? `KES ${new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 }).format(price)}`
    : 'PRICE UNAVAILABLE'
}
