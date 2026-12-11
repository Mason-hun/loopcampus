// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../auth/auth-context'
import type { SafeUser } from '../auth/auth-api'
import type { ExchangeTransaction } from './exchanges-api'
import { ExchangesPage } from './exchanges-page'

const userProfile: SafeUser = {
  id: 'requester-1',
  fullName: 'Maya Requester',
  email: 'maya@kisiiuniversity.ac.ke',
  institution: 'Kisii University',
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const ownerProfile = { ...userProfile, id: 'owner-1', fullName: 'Amina Otieno', email: 'amina@kisiiuniversity.ac.ke' }

function exchangeRecord(
  status: ExchangeTransaction['status'] = 'IN_PROGRESS',
  overrides: Partial<ExchangeTransaction> = {},
): ExchangeTransaction {
  return {
    id: 'transaction-1',
    requestId: 'request-1',
    status,
    handoverAt: status === 'COMPLETED' ? '2026-01-06T11:00:00.000Z' : null,
    completedAt: status === 'COMPLETED' ? '2026-01-06T11:00:00.000Z' : null,
    requesterConfirmedAt: status === 'COMPLETED' ? '2026-01-06T10:00:00.000Z' : null,
    ownerConfirmedAt: status === 'COMPLETED' ? '2026-01-06T10:30:00.000Z' : null,
    createdAt: '2026-01-03T10:00:00.000Z',
    updatedAt: '2026-01-03T10:00:00.000Z',
    request: {
      id: 'request-1',
      status: status === 'CANCELLED' ? 'CANCELLED' : 'ACCEPTED',
      requester: { id: 'requester-1', fullName: 'Maya Requester', institution: 'Kisii University' },
      listing: {
        id: 'listing-1',
        ownerId: 'owner-1',
        title: 'Field biology textbook',
        exchangeMethod: 'DONATION',
        price: null,
        status: status === 'COMPLETED' ? 'COMPLETED' : status === 'CANCELLED' ? 'AVAILABLE' : 'RESERVED',
        owner: { id: 'owner-1', fullName: 'Amina Otieno', institution: 'Kisii University' },
      },
    },
    ...overrides,
  }
}

function saleExchangeRecord(): ExchangeTransaction {
  const exchange = exchangeRecord()
  return {
    ...exchange,
    request: {
      ...exchange.request,
      listing: {
        ...exchange.request.listing,
        title: 'USB Flash Drive — 32GB',
        exchangeMethod: 'SALE',
        price: '800.00',
      },
    },
  }
}

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderPage(profile: SafeUser = userProfile) {
  localStorage.setItem('loopcampus.accessToken', 'test-token')
  return render(
    <AuthContext.Provider value={{ user: profile, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
      <ExchangesPage />
    </AuthContext.Provider>,
  )
}

function mockExchangeFetch({
  exchanges = [exchangeRecord()],
  afterAction,
  actionResponse,
}: {
  exchanges?: ExchangeTransaction[]
  afterAction?: ExchangeTransaction[]
  actionResponse?: (action: string) => Response | Promise<Response>
} = {}) {
  let listCalls = 0
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/transactions/mine') {
      listCalls += 1
      return jsonResponse(listCalls > 1 && afterAction ? afterAction : exchanges)
    }
    const actionMatch = url.match(/^\/api\/transactions\/([^/]+)\/(confirm-completion|cancel)$/)
    if (actionMatch && init?.method === 'PATCH') {
      return actionResponse?.(actionMatch[2]) ?? jsonResponse(exchangeRecord(
        actionMatch[2] === 'cancel' ? 'CANCELLED' : 'IN_PROGRESS',
        actionMatch[2] === 'confirm-completion'
          ? { requesterConfirmedAt: '2026-01-06T10:00:00.000Z' }
          : {},
      ))
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('My Exchanges page', () => {
  it('renders participants, confirmation states, listing details and the authenticated contract', async () => {
    const fetchMock = mockExchangeFetch({
      exchanges: [exchangeRecord('IN_PROGRESS', { ownerConfirmedAt: '2026-01-05T10:00:00.000Z' })],
    })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Field biology textbook' })).toBeTruthy()
    expect(screen.getByText('Amina Otieno')).toBeTruthy()
    expect(screen.getByText('Maya Requester')).toBeTruthy()
    expect(screen.getByText('Awaiting your confirmation')).toBeTruthy()
    expect(screen.getByText('Confirmed 5 Jan 2026')).toBeTruthy()
    expect(screen.getByText(/The other participant has confirmed/)).toBeTruthy()
    expect(screen.getByText('Campus listing · FREE TO A NEW HOME')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/transactions/mine', expect.objectContaining({
      headers: { Authorization: 'Bearer test-token' },
    }))
  })

  it('shows the method and KES price for a SALE listing', async () => {
    mockExchangeFetch({ exchanges: [saleExchangeRecord()] })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'USB Flash Drive — 32GB' })).toBeTruthy()
    expect(screen.getByText('Campus listing · FOR SALE · KES 800')).toBeTruthy()
    expect(screen.queryByText(/method isn’t included/i)).toBeNull()
  })

  it('confirms completion and refreshes the exchange confirmations', async () => {
    const updated = exchangeRecord('IN_PROGRESS', { requesterConfirmedAt: '2026-01-06T10:00:00.000Z' })
    const fetchMock = mockExchangeFetch({
      afterAction: [updated],
      actionResponse: () => jsonResponse(updated),
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Confirm completion' }))
    expect(await screen.findByText('Your completion confirmation was recorded.')).toBeTruthy()
    expect(await screen.findByText(/Waiting for Amina Otieno to confirm completion/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirm completion' })).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('/api/transactions/transaction-1/confirm-completion', expect.objectContaining({
      method: 'PATCH',
      headers: { Authorization: 'Bearer test-token' },
    }))
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/transactions/mine')).toHaveLength(2)
  })

  it('allows the listing owner to confirm and shows that the requester still needs to confirm', async () => {
    const updated = exchangeRecord('IN_PROGRESS', { ownerConfirmedAt: '2026-01-06T10:30:00.000Z' })
    mockExchangeFetch({
      exchanges: [exchangeRecord()],
      afterAction: [updated],
      actionResponse: () => jsonResponse(updated),
    })
    const user = userEvent.setup()
    renderPage(ownerProfile)

    expect(await screen.findByText('In progress')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Confirm completion' }))
    expect(await screen.findByText(/Waiting for Maya Requester to confirm completion/)).toBeTruthy()
    expect(screen.getByText('You are listed as Amina Otieno.')).toBeTruthy()
  })

  it('prevents duplicate confirmation while a mutation is pending and allows retry after an error', async () => {
    let resolveAction!: (response: Response) => void
    const pendingAction = new Promise<Response>((resolve) => { resolveAction = resolve })
    const updated = exchangeRecord('IN_PROGRESS', { requesterConfirmedAt: '2026-01-06T10:00:00.000Z' })
    let actionCount = 0
    const fetchMock = mockExchangeFetch({
      afterAction: [updated],
      actionResponse: () => {
        actionCount += 1
        return actionCount === 1
          ? pendingAction
          : jsonResponse(updated)
      },
    })
    const user = userEvent.setup()
    renderPage()

    const confirmButton = await screen.findByRole('button', { name: 'Confirm completion' })
    await user.click(confirmButton)
    expect(await screen.findByRole('button', { name: 'Confirming…' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirming…' }).hasAttribute('disabled')).toBe(true)
    await user.dblClick(screen.getByRole('button', { name: 'Confirming…' }))
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/transactions/transaction-1/confirm-completion')).toHaveLength(1)

    resolveAction(jsonResponse({ message: 'The transaction changed. Please refresh and try again.' }, 409))
    expect((await screen.findByRole('alert')).textContent).toContain('The transaction changed.')
    await user.click(screen.getByRole('button', { name: 'Confirm completion' }))
    expect(await screen.findByText('Your completion confirmation was recorded.')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/transactions/transaction-1/confirm-completion')).toHaveLength(2)
  })

  it('requires explicit cancellation confirmation and refreshes the cancelled status', async () => {
    const fetchMock = mockExchangeFetch({
      afterAction: [exchangeRecord('CANCELLED')],
      actionResponse: () => jsonResponse(exchangeRecord('CANCELLED')),
    })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Cancel exchange' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
    expect(screen.getByText(/Cancel this exchange\?/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText('The exchange was cancelled.')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Cancelled' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Cancel exchange' })).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith('/api/transactions/transaction-1/cancel', expect.objectContaining({ method: 'PATCH' }))
  })

  it('does not offer actions for completed exchanges and filters by status', async () => {
    mockExchangeFetch({ exchanges: [exchangeRecord('COMPLETED'), exchangeRecord('CANCELLED', { id: 'transaction-2' })] })
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findAllByRole('heading', { name: 'Field biology textbook' })).toHaveLength(2)
    expect(screen.getAllByText('Completed')).toHaveLength(2)
    expect(screen.getAllByText('Cancelled')).toHaveLength(2)
    await user.click(screen.getByRole('tab', { name: 'Completed' }))
    expect(screen.getAllByRole('heading', { name: 'Field biology textbook' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Confirm completion' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancel exchange' })).toBeNull()
  })

  it('shows loading, empty and expired-session error states', async () => {
    let resolveList!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => { resolveList = resolve })
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => pending)
      .mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, 401))
      .mockResolvedValueOnce(jsonResponse([])))
    const user = userEvent.setup()
    const { unmount } = renderPage()

    expect(screen.getByRole('status').textContent).toContain('Loading your exchanges')
    resolveList(jsonResponse([]))
    expect(await screen.findByRole('heading', { name: 'No exchanges yet.' })).toBeTruthy()
    unmount()

    renderPage()
    expect(await screen.findByRole('heading', { name: 'We couldn’t load your exchanges.' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Your session has expired.')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'No exchanges yet.' })).toBeTruthy())
  })
})
