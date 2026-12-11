// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../auth/auth-context'
import type { SafeUser } from '../auth/auth-api'
import type { ListingImageMetadata } from '../listings/listing-images-api'
import type { ListingDetail } from '../listings/listings-api'
import { WorkspacePage } from './workspace-page'

const userProfile: SafeUser = {
  id: 'owner-1',
  fullName: 'Amina Otieno',
  email: 'amina@kisiiuniversity.ac.ke',
  institution: 'Kisii University',
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}
const addedImage = {
  publicId: 'owner-1_added-photo',
  secureUrl: 'https://images.example.test/added-photo.jpg',
  version: 123,
  signature: 'a'.repeat(40),
  format: 'jpg',
}

function listingRecord(
  status: ListingDetail['status'] = 'AVAILABLE',
  overrides: Partial<ListingDetail> = {},
): ListingDetail {
  return {
    id: 'listing-1',
    ownerId: 'owner-1',
    title: 'Field biology textbook',
    description: 'Useful course book in good condition.',
    category: 'BOOKS_AND_ACADEMIC_MATERIALS',
    condition: 'GOOD',
    exchangeMethod: 'SALE',
    price: '850.00',
    desiredExchange: null,
    status,
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-02T12:00:00.000Z',
    owner: { id: 'owner-1', fullName: 'Amina Otieno', institution: 'Kisii University' },
    images: [{
      id: 'image-1',
      url: 'https://images.example.test/book.jpg',
      publicId: 'owner-1_book',
      createdAt: '2026-01-01T12:00:00.000Z',
      updatedAt: '2026-01-01T12:00:00.000Z',
    }],
    ...overrides,
  }
}

function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderPage() {
  localStorage.setItem('loopcampus.accessToken', 'test-token')
  return render(
    <AuthContext.Provider value={{ user: userProfile, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
      <WorkspacePage onNavigate={vi.fn()} />
    </AuthContext.Provider>,
  )
}

function mockWorkspaceFetch({
  initialListings = [listingRecord()],
  onAction,
  onList,
}: {
  initialListings?: ListingDetail[]
  onAction?: (url: string, input: RequestInit) => Response | Promise<Response>
  onList?: (call: number, listings: ListingDetail[]) => Response
} = {}) {
  let listings = initialListings
  let listCalls = 0
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    if (url === '/api/listings/mine') {
      listCalls += 1
      return onList?.(listCalls, listings) ?? jsonResponse(listings)
    }

    const match = url.match(/^\/api\/listings\/([^/]+)(\/withdraw)?$/)
    if (match && init.method === 'PATCH') {
      if (onAction) {
        const actionResponse = await onAction(url, init)
        if (actionResponse.ok) {
          const updated = await actionResponse.clone().json() as ListingDetail
          listings = listings.map((listing) => listing.id === updated.id ? updated : listing)
        }
        return actionResponse
      }
      const listingId = match[1]
      const current = listings.find((listing) => listing.id === listingId)
      if (!current) return jsonResponse({ message: 'Listing not found.' }, 404)
      const updated = match[2]
        ? { ...current, status: 'WITHDRAWN' as const }
        : updateFixture(current, JSON.parse(String(init.body)) as Record<string, unknown>)
      listings = listings.map((listing) => listing.id === listingId ? updated : listing)
      return jsonResponse(updated)
    }

    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function updateFixture(listing: ListingDetail, input: Record<string, unknown>): ListingDetail {
  const exchangeMethod = (input.exchangeMethod ?? listing.exchangeMethod) as ListingDetail['exchangeMethod']
  const additions = Array.isArray(input.images) ? input.images as ListingImageMetadata[] : []
  return {
    ...listing,
    ...input,
    images: [
      ...listing.images,
      ...additions.map((image, index) => ({
        id: `added-image-${index + 1}`,
        url: image.secureUrl,
        publicId: image.publicId,
        createdAt: '2026-01-04T12:00:00.000Z',
        updatedAt: '2026-01-04T12:00:00.000Z',
      })),
    ],
    exchangeMethod,
    price: exchangeMethod === 'SALE' ? (input.price ?? listing.price) as string | number | null : null,
    desiredExchange: exchangeMethod === 'EXCHANGE' ? (input.desiredExchange ?? listing.desiredExchange) as string | null : null,
    updatedAt: '2026-01-04T12:00:00.000Z',
  }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Workspace page', () => {
  it('fetches and displays owned listing photographs, terms and status totals', async () => {
    const records = [
      listingRecord('AVAILABLE'),
      listingRecord('RESERVED', { id: 'listing-2', title: 'Desk lamp' }),
      listingRecord('COMPLETED', { id: 'listing-3', title: 'Campus backpack' }),
      listingRecord('WITHDRAWN', { id: 'listing-4', title: 'Drawing set' }),
    ]
    const fetchMock = mockWorkspaceFetch({ initialListings: records })
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Field biology textbook' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Field biology textbook' }).getAttribute('src')).toBe(records[0].images[0].url)
    expect(screen.getAllByText('KES 850')).toHaveLength(4)
    expect(screen.getAllByText('Books & academic materials')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Show available listings, 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show reserved listings, 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show completed listings, 1' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Show withdrawn listings, 1' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/mine', expect.objectContaining({
      headers: { Authorization: 'Bearer test-token' },
    }))
  })

  it('filters by status without changing the source listing collection', async () => {
    const user = userEvent.setup()
    const records = [
      listingRecord('AVAILABLE', { updatedAt: '2026-01-01T12:00:00.000Z' }),
      listingRecord('RESERVED', { id: 'listing-2', title: 'Desk lamp', updatedAt: '2026-01-03T12:00:00.000Z' }),
      listingRecord('COMPLETED', { id: 'listing-3', title: 'Campus backpack', updatedAt: '2026-01-02T12:00:00.000Z' }),
    ]
    mockWorkspaceFetch({
      initialListings: records,
    })
    renderPage()

    await user.click(await screen.findByRole('tab', { name: 'Reserved, 1' }))
    expect(screen.getByRole('heading', { name: 'Desk lamp' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Field biology textbook' })).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'All listings, 3' }))
    expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Desk lamp',
      'Campus backpack',
      'Field biology textbook',
    ])
    expect(records.map((listing) => listing.title)).toEqual(['Field biology textbook', 'Desk lamp', 'Campus backpack'])
  })

  it('edits available listings and submits conditional method details', async () => {
    const fetchMock = mockWorkspaceFetch()
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit listing' }))
    await user.clear(screen.getByLabelText(/^Listing title/))
    await user.type(screen.getByLabelText(/^Listing title/), 'Revised biology text')
    await user.selectOptions(screen.getByLabelText('Exchange method'), 'DONATION')
    expect(screen.getByText(/offered for free/i)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Your listing was updated.')).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Revised biology text' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/listing-1', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({
        title: 'Revised biology text',
        description: 'Useful course book in good condition.',
        category: 'BOOKS_AND_ACADEMIC_MATERIALS',
        condition: 'GOOD',
        exchangeMethod: 'DONATION',
      }),
    }))
  })

  it('switches the editor from a sale price to desired exchange details', async () => {
    const fetchMock = mockWorkspaceFetch()
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit listing' }))
    expect((screen.getByLabelText('Price in Kenyan shillings') as HTMLInputElement).value).toBe('850.00')
    await user.selectOptions(screen.getByLabelText('Exchange method'), 'EXCHANGE')
    expect(screen.queryByLabelText('Price in Kenyan shillings')).toBeNull()
    await user.type(screen.getByLabelText(/^What would you like in return/), 'A chemistry textbook')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Your listing was updated.')).toBeTruthy()

    const patchCall = fetchMock.mock.calls.find(([url]) => url === '/api/listings/listing-1')
    expect(patchCall?.[1]?.body).toBe(JSON.stringify({
      title: 'Field biology textbook',
      description: 'Useful course book in good condition.',
      category: 'BOOKS_AND_ACADEMIC_MATERIALS',
      condition: 'GOOD',
      exchangeMethod: 'EXCHANGE',
      desiredExchange: 'A chemistry textbook',
    }))
  })

  it('only appends uploaded photographs and does not offer removal controls', async () => {
    localStorage.setItem('loopcampus.accessToken', 'test-token')
    class TestXhr {
      upload = { onprogress: null as ((event: ProgressEvent) => void) | null }
      status = 201
      responseText = JSON.stringify(addedImage)
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      open = vi.fn()
      setRequestHeader = vi.fn()
      send = vi.fn(() => this.onload?.())
    }
    vi.stubGlobal('XMLHttpRequest', TestXhr)
    const fetchMock = mockWorkspaceFetch()
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Edit listing' }))
    expect(screen.queryByRole('button', { name: 'Remove image' })).toBeNull()
    await user.upload(screen.getByLabelText('Add photographs'), new File(['image'], 'additional.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('img', { name: /new photograph/ })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Your listing was updated.')

    expect(fetchMock).toHaveBeenCalledWith('/api/listings/listing-1', expect.objectContaining({
      method: 'PATCH',
      body: expect.stringContaining(JSON.stringify(addedImage)),
    }))
  })

  it('does not expose edit or withdrawal controls for non-AVAILABLE listings', async () => {
    mockWorkspaceFetch({
      initialListings: [
        listingRecord('RESERVED'),
        listingRecord('COMPLETED', { id: 'listing-2' }),
        listingRecord('WITHDRAWN', { id: 'listing-3' }),
      ],
    })
    renderPage()

    expect(await screen.findAllByRole('heading', { name: 'Field biology textbook' })).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Edit listing' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Withdraw' })).toBeNull()
    expect(screen.getByText(/Editing and withdrawal are paused while this listing is reserved/)).toBeTruthy()
  })

  it('requires withdrawal confirmation and refreshes the withdrawn listing', async () => {
    const fetchMock = mockWorkspaceFetch()
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Withdraw' }))
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false)
    expect(screen.getByText(/It will no longer appear as available/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }))

    expect(await screen.findByText('Your listing was withdrawn.')).toBeTruthy()
    expect(await screen.findByText('Withdrawn', { selector: '.workspace-listing__status' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/listing-1/withdraw', expect.objectContaining({ method: 'PATCH' }))
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/listings/mine')).toHaveLength(2)
  })

  it('prevents duplicate withdrawal submissions while the request is in progress', async () => {
    let resolveWithdrawal!: (response: Response) => void
    const pendingWithdrawal = new Promise<Response>((resolve) => { resolveWithdrawal = resolve })
    const fetchMock = mockWorkspaceFetch({ onAction: () => pendingWithdrawal })
    const user = userEvent.setup()
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Withdraw' }))
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }))
    const withdrawingButton = await screen.findByRole('button', { name: 'Withdrawing…' })
    expect((withdrawingButton as HTMLButtonElement).disabled).toBe(true)
    await user.dblClick(withdrawingButton)
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/listings/listing-1/withdraw')).toHaveLength(1)

    resolveWithdrawal(jsonResponse(listingRecord('WITHDRAWN')))
    expect(await screen.findByText('Your listing was withdrawn.')).toBeTruthy()
  })

  it('retries list failures and allows retrying a conflicted withdrawal', async () => {
    let actionCount = 0
    const fetchMock = mockWorkspaceFetch({
      onList: (call, listings) => call === 1
        ? jsonResponse({ message: 'Service unavailable.' }, 503)
        : jsonResponse(listings),
      onAction: () => {
        actionCount += 1
        return actionCount === 1
          ? jsonResponse({ message: 'This listing has already changed.' }, 409)
          : jsonResponse({ ...listingRecord('WITHDRAWN') })
      },
    })
    const user = userEvent.setup()
    renderPage()

    expect(await screen.findByRole('heading', { name: 'We couldn’t load your listings.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await user.click(await screen.findByRole('button', { name: 'Withdraw' }))
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }))
    expect((await screen.findByRole('alert')).textContent).toContain('This listing has already changed.')
    await user.click(screen.getByRole('button', { name: 'Confirm withdrawal' }))
    expect(await screen.findByText('Your listing was withdrawn.')).toBeTruthy()
    expect(actionCount).toBe(2)
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/listings/mine')).toHaveLength(3)
  })

  it('shows a useful empty state and zero listing counts', async () => {
    mockWorkspaceFetch({ initialListings: [] })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Your shelf is still open.' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create your first listing' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'All listings, 0' })).toBeTruthy()
  })
})
