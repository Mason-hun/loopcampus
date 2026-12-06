// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MarketplacePage } from './marketplace-page'

const listing = {
  id: 'listing-1',
  title: 'Calculus textbook',
  description: 'A clear edition with notes in the margins.',
  category: 'BOOKS_AND_ACADEMIC_MATERIALS',
  condition: 'GOOD',
  exchangeMethod: 'SALE',
  price: '850.00',
  desiredExchange: null,
  createdAt: '2026-01-01T12:00:00.000Z',
  owner: { id: 'owner-1', fullName: 'Amina Otieno', institution: 'Kisii University' },
  images: [{ id: 'image-1', url: 'https://images.example.test/book.jpg' }],
}

function pageResponse(data = [listing], page = 1, total = data.length) {
  return new Response(JSON.stringify({
    data,
    meta: { page, limit: 12, total, totalPages: Math.ceil(total / 12) },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('marketplace discovery', () => {
  it('loads real listing data and navigates to the listing route', async () => {
    const fetchMock = vi.fn().mockResolvedValue(pageResponse())
    const onNavigate = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<MarketplacePage onNavigate={onNavigate} />)

    expect(await screen.findByRole('heading', { name: 'Calculus textbook' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Calculus textbook' }).getAttribute('src')).toBe(listing.images[0].url)
    expect(screen.getByText('KES 850')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/listings?page=1&limit=12', expect.objectContaining({ signal: expect.any(AbortSignal) }))

    await user.click(screen.getByRole('link', { name: 'View Calculus textbook' }))
    expect(onNavigate).toHaveBeenCalledWith('/listings/listing-1')
  })

  it('sends submitted search and selected filters, then paginates results', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(pageResponse([listing], 1, 25)))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<MarketplacePage onNavigate={vi.fn()} />)
    await screen.findByRole('heading', { name: 'Calculus textbook' })

    await user.type(screen.getByRole('searchbox', { name: 'Search listings' }), 'physics notes')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/listings?page=1&limit=12&q=physics+notes',
      expect.any(Object),
    ))

    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'ELECTRONICS')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/listings?page=1&limit=12&q=physics+notes&category=ELECTRONICS',
      expect.any(Object),
    ))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Condition' }), 'FAIR')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/listings?page=1&limit=12&q=physics+notes&category=ELECTRONICS&condition=FAIR',
      expect.any(Object),
    ))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Exchange method' }), 'DONATION')
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/listings?page=1&limit=12&q=physics+notes&category=ELECTRONICS&condition=FAIR&exchangeMethod=DONATION',
      expect.any(Object),
    ))

    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/listings?page=2&limit=12&q=physics+notes&category=ELECTRONICS&condition=FAIR&exchangeMethod=DONATION',
      expect.any(Object),
    ))
  })

  it('shows an explicit empty state and can clear the search', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(pageResponse([], 1, 0))
      .mockResolvedValueOnce(pageResponse())
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<MarketplacePage onNavigate={vi.fn()} />)

    expect(await screen.findByRole('heading', { name: 'No listings match your search.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    expect(await screen.findByRole('heading', { name: 'Calculus textbook' })).toBeTruthy()
  })

  it('shows a useful error and retries a failed request', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('The marketplace is temporarily unavailable. Please try again.'))
      .mockResolvedValueOnce(pageResponse())
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<MarketplacePage onNavigate={vi.fn()} />)

    expect(await screen.findByRole('alert')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Calculus textbook' })).toBeTruthy()
  })
})
