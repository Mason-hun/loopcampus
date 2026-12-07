// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext } from '../auth/auth-context'
import type { SafeUser } from '../auth/auth-api'
import { ListingDetailPage } from './listing-detail-page'

const listing = {
  id: 'clisting123456789012345678',
  ownerId: 'cowner1234567890123456789',
  title: 'Calculus textbook',
  description: 'A clear edition with notes in the margins.\nRecently covered.',
  category: 'BOOKS_AND_ACADEMIC_MATERIALS',
  condition: 'GOOD',
  exchangeMethod: 'SALE',
  price: '850.00',
  desiredExchange: null,
  status: 'AVAILABLE',
  createdAt: '2026-01-01T12:00:00.000Z',
  updatedAt: '2026-01-02T12:00:00.000Z',
  owner: { id: 'cowner1234567890123456789', fullName: 'Amina Otieno', institution: 'Kisii University' },
  images: [
    { id: 'cimage1234567890123456789', url: 'https://images.example.test/book.jpg', publicId: 'owner/book', createdAt: '2026-01-01T12:00:00.000Z', updatedAt: '2026-01-01T12:00:00.000Z' },
    { id: 'cimage2234567890123456789', url: 'https://images.example.test/book-back.jpg', publicId: 'owner/book-back', createdAt: '2026-01-01T12:01:00.000Z', updatedAt: '2026-01-01T12:01:00.000Z' },
  ],
}

function listingResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

const signedInUser: SafeUser = {
  id: 'cstudent1234567890123456789', fullName: 'Student One', email: 'student@kisiiuniversity.ac.ke',
  institution: 'Kisii University', emailVerified: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
}

function renderDetail(listingId: string | null, onNavigate = vi.fn(), user: SafeUser | null = null) {
  return render(<AuthContext.Provider value={{ user, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
    <ListingDetailPage listingId={listingId} onNavigate={onNavigate} />
  </AuthContext.Provider>)
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('listing detail page', () => {
  it('retrieves and renders the public listing and seller fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(listingResponse(listing))
    vi.stubGlobal('fetch', fetchMock)
    renderDetail(listing.id)

    expect(await screen.findByRole('heading', { name: 'Calculus textbook' })).toBeTruthy()
    expect(screen.getByText(/A clear edition with notes/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Shared by Amina Otieno' })).toBeTruthy()
    expect(screen.getByText('Kisii University')).toBeTruthy()
    expect(screen.getByText('Available')).toBeTruthy()
    expect(screen.queryByText(/@/)).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(`/api/listings/${listing.id}`, expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })

  it('renders accessible listing photos and allows selecting another image', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse(listing)))
    const user = userEvent.setup()
    renderDetail(listing.id)

    const firstImage = await screen.findByRole('img', { name: 'Calculus textbook, photo 1 of 2' })
    expect(firstImage.getAttribute('src')).toBe(listing.images[0].url)
    await user.click(screen.getByRole('button', { name: 'Show photo 2 of 2' }))
    expect((await screen.findByRole('img', { name: 'Calculus textbook, photo 2 of 2' })).getAttribute('src')).toBe(listing.images[1].url)
  })

  it('shows a deliberate fallback when a listing has no photos', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse({ ...listing, images: [] })))
    renderDetail(listing.id)
    expect(await screen.findByRole('img', { name: 'No listing photos' })).toBeTruthy()
    expect(screen.getByText('Photos were not added to this listing.')).toBeTruthy()
  })

  it('shows method-specific SALE details', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse(listing)))
    renderDetail(listing.id)
    expect(await screen.findByText('KES 850')).toBeTruthy()
    expect(screen.queryByText('Looking for in return')).toBeNull()
  })

  it('shows DONATION without a price or exchange request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse({ ...listing, exchangeMethod: 'DONATION', price: null, desiredExchange: null })))
    renderDetail(listing.id)
    expect(await screen.findByText('Free')).toBeTruthy()
    expect(screen.getByText('Free to a new home')).toBeTruthy()
    expect(screen.queryByText('Looking for in return')).toBeNull()
  })

  it('shows EXCHANGE details without a price', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse({ ...listing, exchangeMethod: 'EXCHANGE', price: null, desiredExchange: 'Introductory chemistry notes' })))
    renderDetail(listing.id)
    expect(await screen.findAllByText('Open to exchange')).toHaveLength(2)
    expect(screen.getByText('Looking for in return')).toBeTruthy()
    expect(screen.getByText('Introductory chemistry notes')).toBeTruthy()
    expect(screen.queryByText(/^KES/)).toBeNull()
  })

  it('handles missing or invalid listing IDs without making a request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const onNavigate = vi.fn()
    const { rerender } = renderDetail(null, onNavigate)
    expect(screen.getByRole('heading', { name: 'This listing link is not valid.' })).toBeTruthy()
    rerender(<AuthContext.Provider value={{ user: null, isLoading: false, login: vi.fn(), logout: vi.fn() }}><ListingDetailPage listingId="bad/id" onNavigate={onNavigate} /></AuthContext.Provider>)
    expect(await screen.findByRole('heading', { name: 'This listing link is not valid.' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows an unavailable state for the backend 404 response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse({ message: 'Listing not found.' }, 404)))
    renderDetail(listing.id)
    expect(await screen.findByRole('heading', { name: 'This item is no longer available.' })).toBeTruthy()
    expect(screen.getByText(/withdrawn, completed/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('shows API failures and can retry successfully', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('network failure'))
      .mockResolvedValueOnce(listingResponse(listing))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderDetail(listing.id)
    expect(await screen.findByRole('heading', { name: 'We couldn’t load this listing.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Calculus textbook' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('navigates back to marketplace discovery', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse(listing)))
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    renderDetail(listing.id, onNavigate)
    await screen.findByRole('heading', { name: 'Calculus textbook' })
    await user.click(screen.getByRole('button', { name: /Back to marketplace/ }))
    expect(onNavigate).toHaveBeenCalledWith('/marketplace')
  })

  it('directs signed-out visitors to the existing login route', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse(listing)))
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    renderDetail(listing.id, onNavigate)
    await user.click(await screen.findByRole('button', { name: 'Log in to request this item' }))
    expect(onNavigate).toHaveBeenCalledWith('/login')
  })

  it('prevents the listing owner from requesting their own available item', async () => {
    localStorage.setItem('loopcampus.accessToken', 'owner-token')
    const fetchMock = vi.fn().mockResolvedValue(listingResponse(listing))
    vi.stubGlobal('fetch', fetchMock)
    renderDetail(listing.id, vi.fn(), { ...signedInUser, id: listing.ownerId })
    expect(await screen.findByText('This is your listing. You can’t request your own item.')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not offer a request form for unavailable listings', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(listingResponse({ ...listing, status: 'RESERVED' })))
    renderDetail(listing.id, vi.fn(), signedInUser)
    expect(await screen.findByText('This item is no longer available to request.')).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: /Add a message/ })).toBeNull()
  })

  it('sends an optional message and confirms the owner must review the request', async () => {
    localStorage.setItem('loopcampus.accessToken', 'student-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(listingResponse(listing))
      .mockResolvedValueOnce(listingResponse([]))
      .mockResolvedValueOnce(listingResponse({ id: 'request-1', listingId: listing.id, status: 'PENDING' }, 201))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderDetail(listing.id, vi.fn(), signedInUser)
    const message = await screen.findByRole('textbox', { name: /Add a message/ })
    await user.type(message, '  I can collect this after class.  ')
    expect(screen.getByText('35/1,000')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText(/The owner will review it and decide whether to accept/)).toBeTruthy()
    expect(fetchMock.mock.calls[1][0]).toBe('/api/requests/mine')
    expect(fetchMock.mock.calls[2][0]).toBe('/api/requests')
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ listingId: listing.id, message: 'I can collect this after class.' })
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer student-token')
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull()
  })

  it('prevents duplicate submission while the request is processing', async () => {
    localStorage.setItem('loopcampus.accessToken', 'student-token')
    let resolvePost!: (response: Response) => void
    const postResponse = new Promise<Response>((resolve) => { resolvePost = resolve })
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(listingResponse(listing))
      .mockResolvedValueOnce(listingResponse([]))
      .mockReturnValueOnce(postResponse)
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderDetail(listing.id, vi.fn(), signedInUser)
    const button = await screen.findByRole('button', { name: 'Send request' })
    await user.dblClick(button)
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/requests')).toHaveLength(1)
    expect(await screen.findByRole('button', { name: /Sending/ })).toBeTruthy()
    resolvePost(listingResponse({ id: 'request-1', listingId: listing.id, status: 'PENDING' }, 201))
    expect(await screen.findByText(/The owner will review it/)).toBeTruthy()
  })

  it('shows a clear request API failure and leaves retry available', async () => {
    localStorage.setItem('loopcampus.accessToken', 'student-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(listingResponse(listing))
      .mockResolvedValueOnce(listingResponse([]))
      .mockResolvedValueOnce(listingResponse({ message: 'A pending request already exists.' }, 409))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderDetail(listing.id, vi.fn(), signedInUser)
    await user.click(await screen.findByRole('button', { name: 'Send request' }))
    expect((await screen.findByRole('alert')).textContent).toContain('A pending request already exists.')
    expect(screen.getByRole('button', { name: 'Send request' })).toBeTruthy()
  })

  it('shows an existing pending request instead of offering a duplicate', async () => {
    localStorage.setItem('loopcampus.accessToken', 'student-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(listingResponse(listing))
      .mockResolvedValueOnce(listingResponse([{ id: 'request-1', listingId: listing.id, status: 'PENDING' }]))
    vi.stubGlobal('fetch', fetchMock)
    renderDetail(listing.id, vi.fn(), signedInUser)
    expect(await screen.findByText(/You’ve already requested this item/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send request' })).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
