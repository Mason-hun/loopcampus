// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../auth/auth-context'
import type { SafeUser } from '../auth/auth-api'
import type { ManagedListingRequest } from '../listings/listings-api'
import { RequestsPage } from './requests-page'

const userProfile: SafeUser = {
  id: 'student-1',
  fullName: 'Maya Requester',
  email: 'maya@kisiiuniversity.ac.ke',
  institution: 'Kisii University',
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const listingDetail = {
  id: 'listing-1',
  ownerId: 'owner-1',
  title: 'Field biology textbook',
  description: 'Useful course book.',
  category: 'BOOKS_AND_ACADEMIC_MATERIALS',
  condition: 'GOOD',
  exchangeMethod: 'SALE',
  price: '850.00',
  desiredExchange: null,
  status: 'AVAILABLE',
  createdAt: '2026-01-01T12:00:00.000Z',
  updatedAt: '2026-01-02T12:00:00.000Z',
  owner: { id: 'owner-1', fullName: 'Amina Otieno', institution: 'Kisii University' },
  images: [{
    id: 'image-1',
    url: 'https://images.example.test/book.jpg',
    publicId: null,
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
  }],
}

function requestRecord(
  id: string,
  status: ManagedListingRequest['status'] = 'PENDING',
  overrides: Partial<ManagedListingRequest> = {},
): ManagedListingRequest {
  return {
    id,
    listingId: 'listing-1',
    requesterId: 'student-1',
    message: 'I can collect this after class.',
    status,
    createdAt: '2026-01-03T10:00:00.000Z',
    updatedAt: '2026-01-03T10:00:00.000Z',
    requester: { id: 'student-1', fullName: 'Maya Requester', institution: 'Kisii University' },
    listing: {
      id: 'listing-1',
      ownerId: 'owner-1',
      title: 'Field biology textbook',
      status: status === 'ACCEPTED' ? 'RESERVED' : 'AVAILABLE',
    },
    ...overrides,
  }
}

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderPage() {
  if (!localStorage.getItem('loopcampus.accessToken')) {
    localStorage.setItem('loopcampus.accessToken', 'test-token')
  }
  return render(
    <AuthContext.Provider value={{ user: userProfile, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
      <RequestsPage />
    </AuthContext.Provider>,
  )
}

function mockRequestsFetch({
  mine = [],
  received = [],
  listing = listingDetail,
  onAction,
  onRequests,
}: {
  mine?: ManagedListingRequest[]
  received?: ManagedListingRequest[]
  listing?: typeof listingDetail | null
  onAction?: (id: string, action: string) => Promise<Response> | Response
  onRequests?: (view: 'mine' | 'received', call: number) => ManagedListingRequest[]
} = {}) {
  const calls = { mine: 0, received: 0 }
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/requests/mine' || url === '/api/requests/received') {
      const view = url.endsWith('/mine') ? 'mine' : 'received'
      calls[view] += 1
      return jsonResponse(onRequests?.(view, calls[view]) ?? (view === 'mine' ? mine : received))
    }
    if (url === '/api/listings/listing-1') {
      return listing ? jsonResponse(listing) : jsonResponse({ message: 'Listing not found.' }, 404)
    }
    const actionMatch = url.match(/^\/api\/requests\/([^/]+)\/(cancel|accept|reject)$/)
    if (actionMatch && init?.method === 'PATCH') {
      return onAction
        ? onAction(actionMatch[1], actionMatch[2])
        : jsonResponse(actionResponse(actionMatch[1], actionMatch[2]))
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function actionResponse(id: string, action: string) {
  const record = requestRecord(id, action === 'cancel' ? 'CANCELLED' : action === 'accept' ? 'ACCEPTED' : 'REJECTED', {
    ...(action === 'accept' ? { listing: { ...requestRecord(id).listing, status: 'RESERVED' } } : {}),
  })
  if (action !== 'accept') return record
  return {
    request: record,
    transaction: { id: 'transaction-1', requestId: id, status: 'IN_PROGRESS', createdAt: '2026-01-03T10:01:00.000Z' },
  }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('requests page', () => {
  it('renders My Requests with listing details, owner information and pending-only actions', async () => {
    const records = [
      requestRecord('pending-1'),
      requestRecord('accepted-1', 'ACCEPTED'),
      requestRecord('rejected-1', 'REJECTED'),
      requestRecord('cancelled-1', 'CANCELLED'),
    ]
    const fetchMock = mockRequestsFetch({ mine: records })
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    renderPage()

    expect(await screen.findAllByRole('heading', { name: 'Field biology textbook' })).toHaveLength(4)
    expect(screen.getAllByRole('img', { name: 'Field biology textbook' })[0].getAttribute('src')).toBe(listingDetail.images[0].url)
    expect(screen.getAllByText('KES 850')).toHaveLength(4)
    expect(screen.getAllByText('Amina Otieno')).toHaveLength(4)
    expect(screen.getAllByText('I can collect this after class.')).toHaveLength(4)
    expect(screen.getAllByRole('button', { name: /Cancel request/i })).toHaveLength(1)
    expect(screen.getByText('Accepted')).toBeTruthy()
    expect(screen.getByText('Not accepted')).toBeTruthy()
    expect(screen.getByText('Cancelled')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/mine', expect.objectContaining({
      headers: { Authorization: 'Bearer session-token' },
    }))
  })

  it('shows a useful empty state for My Requests', async () => {
    mockRequestsFetch({ mine: [] })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'No requests yet.' })).toBeTruthy()
    expect(screen.getByText(/When you ask for an item/)).toBeTruthy()
  })

  it('renders received requests grouped by listing and only offers actions for pending requests', async () => {
    const records = [
      requestRecord('pending-1', 'PENDING', {
        requester: { id: 'student-2', fullName: 'Ruth Student', institution: 'Kisii University' },
      }),
      requestRecord('accepted-1', 'ACCEPTED', {
        requester: { id: 'student-3', fullName: 'Jon Student', institution: 'Kisii University' },
      }),
      requestRecord('rejected-1', 'REJECTED'),
      requestRecord('cancelled-1', 'CANCELLED'),
    ]
    const fetchMock = mockRequestsFetch({ received: records })
    renderPage()
    const user = userEvent.setup()

    await user.click(screen.getByRole('tab', { name: 'Received Requests' }))
    expect(await screen.findByRole('heading', { name: 'Field biology textbook' })).toBeTruthy()
    expect(screen.getByText('Ruth Student')).toBeTruthy()
    expect(screen.getByText('Jon Student')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Accept request' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Reject' })).toHaveLength(1)
    expect(screen.getByText(/listing has been reserved/i)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/received', expect.objectContaining({
      headers: { Authorization: 'Bearer test-token' },
    }))
  })

  it('shows a useful empty state for Received Requests', async () => {
    mockRequestsFetch({ received: [] })
    renderPage()
    await userEvent.click(screen.getByRole('tab', { name: 'Received Requests' }))
    expect(await screen.findByRole('heading', { name: 'No incoming requests yet.' })).toBeTruthy()
    expect(screen.getByText(/When someone requests one of your available listings/)).toBeTruthy()
  })

  it('shows a loading state while the request list is being fetched', async () => {
    let resolveList!: (response: Response) => void
    const pendingList = new Promise<Response>((resolve) => { resolveList = resolve })
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input) === '/api/requests/mine') return pendingList
      throw new Error(`Unexpected request: ${String(input)}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage()

    expect(screen.getByRole('status').textContent).toContain('Loading your requests')
    resolveList(jsonResponse([]))
    expect(await screen.findByRole('heading', { name: 'No requests yet.' })).toBeTruthy()
  })

  it('cancels a pending request after confirmation and refreshes its status', async () => {
    const fetchMock = mockRequestsFetch({
      mine: [requestRecord('pending-1')],
      onRequests: (_view, call) => [requestRecord('pending-1', call > 1 ? 'CANCELLED' : 'PENDING')],
    })
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Cancel request/i }))
    await user.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText('Your request was cancelled.')).toBeTruthy()
    expect(await screen.findByText('Cancelled')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/pending-1/cancel', expect.objectContaining({
      method: 'PATCH',
      headers: { Authorization: 'Bearer session-token' },
    }))
    expect(screen.queryByRole('button', { name: /Cancel request/i })).toBeNull()
  })

  it('accepts a pending request, then displays the reserved listing state', async () => {
    const fetchMock = mockRequestsFetch({
      received: [requestRecord('pending-1', 'PENDING', {
        requester: { id: 'student-2', fullName: 'Ruth Student', institution: 'Kisii University' },
      })],
      onRequests: (_view, call) => [requestRecord('pending-1', call > 1 ? 'ACCEPTED' : 'PENDING', {
        listing: { ...requestRecord('pending-1').listing, status: call > 1 ? 'RESERVED' : 'AVAILABLE' },
        requester: { id: 'student-2', fullName: 'Ruth Student', institution: 'Kisii University' },
      })],
    })
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Received Requests' }))
    await user.click(await screen.findByRole('button', { name: 'Accept request' }))
    await user.click(screen.getByRole('button', { name: 'Confirm acceptance' }))

    expect(await screen.findByText(/Request accepted\. The listing has been reserved/)).toBeTruthy()
    expect(await screen.findByText(/exchange can be managed through the upcoming exchange experience/)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/pending-1/accept', expect.objectContaining({ method: 'PATCH' }))
  })

  it('rejects a pending request after confirmation', async () => {
    const fetchMock = mockRequestsFetch({
      received: [requestRecord('pending-1')],
      onRequests: (_view, call) => [requestRecord('pending-1', call > 1 ? 'REJECTED' : 'PENDING')],
    })
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Received Requests' }))
    await user.click(await screen.findByRole('button', { name: 'Reject' }))
    await user.click(screen.getByRole('button', { name: 'Confirm rejection' }))

    expect(await screen.findByText('Request rejected.')).toBeTruthy()
    expect(await screen.findByText('Not accepted')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/pending-1/reject', expect.objectContaining({ method: 'PATCH' }))
  })

  it('shows action errors and allows retrying a failed cancellation', async () => {
    let actionCount = 0
    const fetchMock = mockRequestsFetch({
      mine: [requestRecord('pending-1')],
      onAction: () => {
        actionCount += 1
        return actionCount === 1
          ? jsonResponse({ message: 'The request changed concurrently.' }, 409)
          : jsonResponse(actionResponse('pending-1', 'cancel'))
      },
    })
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Cancel request/i }))
    await user.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect((await screen.findByRole('alert')).textContent).toContain('The request changed concurrently.')
    await user.click(screen.getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText('Your request was cancelled.')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')).toHaveLength(2)
  })

  it('retries a failed list load and prevents duplicate in-flight acceptance actions', async () => {
    let resolveAction!: (response: Response) => void
    const delayedAction = new Promise<Response>((resolve) => { resolveAction = resolve })
    let listCalls = 0
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/requests/received') {
        listCalls += 1
        return listCalls === 1
          ? jsonResponse({ message: 'Service unavailable.' }, 503)
          : jsonResponse([requestRecord('pending-1')])
      }
      if (url === '/api/listings/listing-1') return jsonResponse(listingDetail)
      if (url === '/api/requests/pending-1/accept' && init?.method === 'PATCH') return delayedAction
      throw new Error(`Unexpected request: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('tab', { name: 'Received Requests' }))
    expect(await screen.findByRole('heading', { name: 'We couldn’t load your requests.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await user.click(await screen.findByRole('button', { name: 'Accept request' }))
    const accept = await screen.findByRole('button', { name: 'Confirm acceptance' })
    await user.dblClick(accept)
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/requests/pending-1/accept')).toHaveLength(1)
    expect((await screen.findByRole('button', { name: 'Updating…' })).hasAttribute('disabled')).toBe(true)

    resolveAction(jsonResponse(actionResponse('pending-1', 'accept')))
    expect(await screen.findByText(/Request accepted\. The listing has been reserved/)).toBeTruthy()
  })

  it('supports arrow-key navigation between request tabs', async () => {
    mockRequestsFetch()
    renderPage()
    await screen.findByRole('tab', { name: 'My Requests' })
    screen.getByRole('tab', { name: 'My Requests' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Received Requests' }).getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Received Requests' }))
  })
})
