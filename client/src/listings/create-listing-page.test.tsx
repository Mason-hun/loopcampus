// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CreateListingPage } from './create-listing-page'

const imageMetadata = {
  publicId: 'owner-1_image-1',
  secureUrl: 'https://res.cloudinary.com/loopcampus/image/upload/v123/owner-1_image-1.jpg',
  version: 123,
  signature: 'a'.repeat(40),
  format: 'jpg',
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function completeRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Listing title/), 'Biology textbook')
  await user.type(screen.getByLabelText(/Description/), 'A useful first year biology text in good condition.')
  await user.selectOptions(screen.getByLabelText(/Category/), 'BOOKS_AND_ACADEMIC_MATERIALS')
  await user.selectOptions(screen.getByLabelText(/Condition/), 'GOOD')
}

function stubSuccessfulImageUpload() {
  class TestXhr {
    upload = { onprogress: null as ((event: ProgressEvent) => void) | null }
    status = 201
    responseText = JSON.stringify(imageMetadata)
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    open = vi.fn()
    setRequestHeader = vi.fn()
    send = vi.fn(() => this.onload?.())
  }
  vi.stubGlobal('XMLHttpRequest', TestXhr)
}

describe('listing creation page', () => {
  it('shows fields appropriate to each exchange method', async () => {
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)

    expect(screen.queryByLabelText('Price in Kenyan shillings')).toBeNull()
    expect(screen.queryByLabelText(/What would you like in return/)).toBeNull()

    await user.click(screen.getByLabelText(/Sell/))
    expect(screen.getByLabelText('Price in Kenyan shillings')).toBeTruthy()
    await user.click(screen.getByLabelText(/Give/))
    expect(screen.queryByLabelText('Price in Kenyan shillings')).toBeNull()
    expect(screen.getByText(/offered for free/i)).toBeTruthy()
    await user.click(screen.getByLabelText(/Trade/))
    expect(screen.getByLabelText(/What would you like in return/)).toBeTruthy()
    expect(screen.queryByLabelText('Price in Kenyan shillings')).toBeNull()
  })

  it('clears the exchange description when switching to SALE without losing item details', async () => {
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)
    await user.type(screen.getByLabelText(/Listing title/), 'Biology textbook')
    await user.type(screen.getByLabelText(/Description/), 'Good condition')
    await user.click(screen.getByLabelText(/Trade/))
    await user.type(screen.getByLabelText(/What would you like in return/), 'Chemistry notes')
    await user.click(screen.getByLabelText(/Sell/))

    expect(screen.queryByLabelText(/What would you like in return/)).toBeNull()
    await user.click(screen.getByLabelText(/Trade/))
    expect((screen.getByLabelText(/What would you like in return/) as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByLabelText(/Listing title/) as HTMLInputElement).value).toBe('Biology textbook')
    expect((screen.getByLabelText(/Description/) as HTMLTextAreaElement).value).toBe('Good condition')
  })

  it('clears both method fields for DONATION and does not restore a prior price', async () => {
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)
    await user.click(screen.getByLabelText(/Sell/))
    await user.type(screen.getByLabelText('Price in Kenyan shillings'), '45.00')
    await user.click(screen.getByLabelText(/Give/))

    expect(screen.queryByLabelText('Price in Kenyan shillings')).toBeNull()
    await user.click(screen.getByLabelText(/Sell/))
    expect((screen.getByLabelText('Price in Kenyan shillings') as HTMLInputElement).value).toBe('')

    await user.click(screen.getByLabelText(/Give/))
    await user.click(screen.getByLabelText(/Trade/))
    expect((screen.getByLabelText(/What would you like in return/) as HTMLTextAreaElement).value).toBe('')
  })

  it('clears the price for EXCHANGE and retains unrelated uploaded images', async () => {
    localStorage.setItem('loopcampus.accessToken', 'test-token')
    stubSuccessfulImageUpload()
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)
    await user.click(screen.getByLabelText(/Sell/))
    await user.type(screen.getByLabelText('Price in Kenyan shillings'), '45.00')
    await user.upload(screen.getByLabelText('Add listing images'), new File(['image'], 'book.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByRole('img', { name: 'Listing item preview' })).toBeTruthy()

    await user.click(screen.getByLabelText(/Trade/))
    expect(screen.queryByLabelText('Price in Kenyan shillings')).toBeNull()
    await user.type(screen.getByLabelText(/What would you like in return/), 'Chemistry notes')
    await user.click(screen.getByLabelText(/Sell/))
    expect(screen.queryByLabelText(/What would you like in return/)).toBeNull()
    await user.click(screen.getByLabelText(/Trade/))
    expect((screen.getByLabelText(/What would you like in return/) as HTMLTextAreaElement).value).toBe('')
    expect(screen.getByRole('img', { name: 'Listing item preview' })).toBeTruthy()
  })

  it('validates before submitting and shows the relevant sale validation', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)
    await completeRequiredFields(user)
    await user.click(screen.getByLabelText(/Sell/))
    await user.click(screen.getByRole('button', { name: /Publish listing/ }))

    expect((await screen.findByRole('alert')).textContent).toContain('Enter a positive price')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uploads an image before create and submits its verified metadata with the listing', async () => {
    localStorage.setItem('loopcampus.accessToken', 'test-token')
    stubSuccessfulImageUpload()
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'listing-42' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={onNavigate} />)
    await completeRequiredFields(user)
    await user.click(screen.getByLabelText(/Sell/))
    await user.type(screen.getByLabelText('Price in Kenyan shillings'), '125.50')
    await user.upload(screen.getByLabelText('Add listing images'), new File(['image'], 'textbook.jpg', { type: 'image/jpeg' }))

    expect(await screen.findByRole('img', { name: 'Listing item preview' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Publish listing/ }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/listings')
    expect(options.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer test-token' })
    expect(JSON.parse(String(options.body))).toEqual({
      title: 'Biology textbook',
      description: 'A useful first year biology text in good condition.',
      category: 'BOOKS_AND_ACADEMIC_MATERIALS',
      condition: 'GOOD',
      exchangeMethod: 'SALE',
      price: '125.50',
      images: [imageMetadata],
    })
    expect(await screen.findByRole('heading', { name: 'Your listing is ready.' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /View listing/ }))
    expect(onNavigate).toHaveBeenCalledWith('/listings/listing-42')
  })

  it('shows API submission failures and allows retry', async () => {
    localStorage.setItem('loopcampus.accessToken', 'test-token')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Listing could not be created.' }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'listing-9' }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)
    await completeRequiredFields(user)
    await user.click(screen.getByLabelText(/Give/))
    const submit = screen.getByRole('button', { name: /Publish listing/ })
    await user.click(submit)
    expect((await screen.findByRole('alert')).textContent).toContain('Listing could not be created.')
    await user.click(submit)
    expect(await screen.findByRole('heading', { name: 'Your listing is ready.' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('prevents submitting while an image upload is in progress', async () => {
    localStorage.setItem('loopcampus.accessToken', 'test-token')
    let finishUpload: (() => void) | undefined
    class PendingXhr {
      upload = { onprogress: null }
      status = 201
      responseText = JSON.stringify(imageMetadata)
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      open() {}
      setRequestHeader() {}
      send() { finishUpload = () => this.onload?.() }
    }
    vi.stubGlobal('XMLHttpRequest', PendingXhr)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    render(<CreateListingPage onNavigate={vi.fn()} />)
    await completeRequiredFields(user)
    await user.click(screen.getByLabelText(/Give/))
    await user.upload(screen.getByLabelText('Add listing images'), new File(['image'], 'textbook.jpg', { type: 'image/jpeg' }))
    const submit = screen.getByRole('button', { name: /Finish image upload first/ })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    finishUpload?.()
    await waitFor(() => expect((screen.getByRole('button', { name: /Publish listing/ }) as HTMLButtonElement).disabled).toBe(false))
    await user.click(screen.getByRole('button', { name: /Publish listing/ }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
