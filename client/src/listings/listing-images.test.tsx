// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ListingImagePicker } from './listing-image-picker'
import {
  MAX_LISTING_IMAGE_BYTES,
  uploadListingImage,
  validateListingImageFile,
} from './listing-images-api'

const publicId = 'owner-1_550e8400-e29b-41d4-a716-446655440000'
const metadata = {
  publicId,
  secureUrl: `https://res.cloudinary.com/test-cloud/image/upload/v123/${publicId}.jpg`,
  version: 123,
  signature: 'a'.repeat(40),
  format: 'jpg' as const,
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('listing image upload', () => {
  it('rejects unsupported formats and files above 8 MiB before requesting a signature', async () => {
    expect(validateListingImageFile(new File(['x'], 'unsafe.svg', { type: 'image/svg+xml' }))).toContain('JPEG, PNG or WebP')
    expect(validateListingImageFile(new File([new Uint8Array(MAX_LISTING_IMAGE_BYTES + 1)], 'large.png', { type: 'image/png' }))).toContain('8 MiB')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await expect(uploadListingImage(new File(['x'], 'unsafe.svg', { type: 'image/svg+xml' }), 'listing-1')).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows upload progress, previews the completed image and returns association metadata', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      cloudName: 'test-cloud',
      apiKey: '123456789012345',
      timestamp: 123,
      folder: 'loopcampus/listings',
      assetFolder: 'loopcampus/listings',
      publicId,
      allowedFormats: ['jpg', 'png', 'webp'],
      overwrite: false,
      signature: 'upload-signature',
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:listing-preview'),
      revokeObjectURL: vi.fn(),
    })
    class TestXhr {
      upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null }
      status = 200
      responseText = JSON.stringify({ ...metadata, public_id: publicId, secure_url: metadata.secureUrl })
      onload: ((event: ProgressEvent) => void) | null = null
      onerror: (() => void) | null = null
      open() {}
      send() {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 } as ProgressEvent)
        this.onload?.(new ProgressEvent('load'))
      }
    }
    vi.stubGlobal('XMLHttpRequest', TestXhr)
    const onChange = vi.fn()
    localStorage.setItem('loopcampus.accessToken', 'token')
    const user = userEvent.setup()
    render(<ListingImagePicker images={[]} onChange={onChange} />)
    await user.upload(screen.getByLabelText('Add listing images'), new File(['image'], 'book.jpg', { type: 'image/jpeg' }))

    expect((await screen.findByRole('img', { name: 'Listing item preview' })).getAttribute('src')).toBe('blob:listing-preview')
    expect(onChange).toHaveBeenCalledWith([metadata])
    expect(fetchMock).toHaveBeenCalledWith('/api/listings/images/sign', expect.objectContaining({ method: 'POST' }))
    expect(screen.getByText(/up to 8 MiB each/)).toBeTruthy()
  })

  it('retains listing-owned signing for edit uploads', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      cloudName: 'test-cloud',
      apiKey: '123456789012345',
      timestamp: 123,
      folder: 'loopcampus/listings',
      assetFolder: 'loopcampus/listings',
      publicId,
      allowedFormats: ['jpg', 'png', 'webp'],
      overwrite: false,
      signature: 'upload-signature',
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    class TestXhr {
      upload = { onprogress: null }
      status = 200
      responseText = JSON.stringify({ ...metadata, public_id: publicId, secure_url: metadata.secureUrl })
      onload: (() => void) | null = null
      open() {}
      send() { this.onload?.() }
    }
    vi.stubGlobal('XMLHttpRequest', TestXhr)
    localStorage.setItem('loopcampus.accessToken', 'token')

    await uploadListingImage(new File(['image'], 'book.jpg', { type: 'image/jpeg' }), 'listing-1')

    expect(fetchMock).toHaveBeenCalledWith('/api/listings/listing-1/images/sign', expect.objectContaining({ method: 'POST' }))
  })
})
