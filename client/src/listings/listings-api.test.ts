// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createListingRequest,
  fetchMyListingRequests,
  fetchMyListings,
  updateListing,
  withdrawListing,
} from './listings-api'

function response(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
}

const ownedListing = {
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
    publicId: 'owner-1_book',
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
  }],
}

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('listing request API', () => {
  it('sends a trimmed request message with the stored bearer token', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const fetchMock = vi.fn().mockResolvedValue(response({ id: 'request-1', listingId: 'listing-1', status: 'PENDING' }, 201))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createListingRequest({ listingId: 'listing-1', message: '  Hello owner.  ' })).resolves.toEqual({
      id: 'request-1', listingId: 'listing-1', status: 'PENDING',
    })
    expect(fetchMock).toHaveBeenCalledWith('/api/requests', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer session-token' },
      body: JSON.stringify({ listingId: 'listing-1', message: 'Hello owner.' }),
    }))
  })

  it('omits a blank optional message', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ id: 'request-1', listingId: 'listing-1', status: 'PENDING' }, 201)))
    await createListingRequest({ listingId: 'listing-1', message: '   ' })
    expect(fetch).toHaveBeenCalledWith('/api/requests', expect.objectContaining({ body: JSON.stringify({ listingId: 'listing-1' }) }))
  })

  it('requires an existing session token', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(createListingRequest({ listingId: 'listing-1' })).rejects.toThrow('Log in to request this item.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('surfaces backend errors and gives expired sessions a consistent message', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ message: 'A pending request already exists.' }, 409))
      .mockResolvedValueOnce(response({ message: 'Unauthorized' }, 401)))
    await expect(createListingRequest({ listingId: 'listing-1' })).rejects.toThrow('A pending request already exists.')
    await expect(createListingRequest({ listingId: 'listing-1' })).rejects.toThrow('Your session has expired. Log in and try again.')
  })

  it('loads existing requests using the stored bearer token', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const fetchMock = vi.fn().mockResolvedValue(response([{ id: 'request-1', listingId: 'listing-1', status: 'PENDING' }]))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchMyListingRequests()).resolves.toEqual([{ id: 'request-1', listingId: 'listing-1', status: 'PENDING' }])
    expect(fetchMock).toHaveBeenCalledWith('/api/requests/mine', { headers: { Authorization: 'Bearer session-token' } })
  })

  it('fetches and validates the authenticated owner listing response', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const fetchMock = vi.fn().mockResolvedValue(response([ownedListing]))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchMyListings()).resolves.toEqual([ownedListing])
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/mine', {
      headers: { Authorization: 'Bearer session-token' },
      signal: undefined,
    })
  })

  it('rejects malformed owned listing responses', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([{ id: 'listing-1' }])))
    await expect(fetchMyListings()).rejects.toThrow('LoopCampus returned an invalid listings response.')
  })

  it('updates an owned listing using PATCH and validates the returned listing', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const updated = { ...ownedListing, title: 'Updated biology text' }
    const fetchMock = vi.fn().mockResolvedValue(response(updated))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateListing('listing-1', { title: 'Updated biology text' })).resolves.toEqual(updated)
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/listing-1', expect.objectContaining({
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer session-token' },
      body: JSON.stringify({ title: 'Updated biology text' }),
    }))
  })

  it('withdraws an owned listing using PATCH without a request body', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    const withdrawn = { ...ownedListing, status: 'WITHDRAWN' }
    const fetchMock = vi.fn().mockResolvedValue(response(withdrawn))
    vi.stubGlobal('fetch', fetchMock)

    await expect(withdrawListing('listing-1')).resolves.toEqual(withdrawn)
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/listing-1/withdraw', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer session-token' },
    })
  })

  it('surfaces conflicts, expired sessions and network errors for listing mutations', async () => {
    localStorage.setItem('loopcampus.accessToken', 'session-token')
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response({ message: 'Only available listings can be changed.' }, 409))
      .mockResolvedValueOnce(response({ message: 'Unauthorized' }, 401))
      .mockRejectedValueOnce(new Error('offline')))

    await expect(updateListing('listing-1', { title: 'New title' })).rejects.toThrow('Only available listings can be changed.')
    await expect(withdrawListing('listing-1')).rejects.toThrow('Your session has expired. Log in and try again.')
    await expect(withdrawListing('listing-1')).rejects.toThrow('Unable to reach LoopCampus. Check your connection and try again.')
  })
})
