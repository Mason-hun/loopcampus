// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createListingRequest, fetchMyListingRequests } from './listings-api'

function response(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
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
})
