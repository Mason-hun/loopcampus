import { getStoredAccessToken } from '../auth/auth-api'

export const MAX_LISTING_IMAGE_BYTES = 8 * 1024 * 1024
export const LISTING_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_LISTING_IMAGES = 5

export interface ListingImageMetadata {
  publicId: string
  secureUrl: string
  version: number
  signature: string
  format: 'jpg' | 'png' | 'webp'
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export function validateListingImageFile(file: File): string | null {
  if (!LISTING_IMAGE_TYPES.includes(file.type as (typeof LISTING_IMAGE_TYPES)[number])) {
    return 'Choose a JPEG, PNG or WebP image.'
  }
  if (file.size <= 0 || file.size > MAX_LISTING_IMAGE_BYTES) {
    return 'Images must be 8 MiB or smaller.'
  }
  return null
}

export async function uploadListingImage(
  file: File,
  listingId?: string,
  onProgress: (percentage: number) => void = () => undefined,
): Promise<ListingImageMetadata> {
  const validationError = validateListingImageFile(file)
  if (validationError) throw new Error(validationError)

  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to upload listing images.')

  const endpoint = listingId
    ? `/listings/${encodeURIComponent(listingId)}/images/upload`
    : '/listings/images/upload'
  const body = new FormData()
  body.append('file', file)
  const result = await uploadToApi(`${API_BASE_URL}${endpoint}`, accessToken, body, onProgress)
  if (
    typeof result.publicId !== 'string' ||
    typeof result.secureUrl !== 'string' ||
    typeof result.version !== 'number' ||
    typeof result.signature !== 'string' ||
    !['jpg', 'png', 'webp'].includes(String(result.format))
  ) {
    throw new Error('LoopCampus returned incomplete image metadata.')
  }
  return {
    publicId: result.publicId,
    secureUrl: result.secureUrl,
    version: result.version,
    signature: result.signature,
    format: result.format as ListingImageMetadata['format'],
  }
}

function uploadToApi(
  endpoint: string,
  accessToken: string,
  body: FormData,
  onProgress: (percentage: number) => void,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', endpoint)
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onerror = () => reject(new Error('Image upload failed. Check your connection and try again.'))
    xhr.onload = () => {
      let payload: Record<string, unknown>
      try {
        payload = JSON.parse(xhr.responseText) as Record<string, unknown>
      } catch {
        reject(new Error('LoopCampus returned an unreadable upload response.'))
        return
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(getUploadErrorMessage(xhr.status, payload)))
        return
      }
      onProgress(100)
      resolve(payload)
    }
    xhr.send(body)
  })
}

function getUploadErrorMessage(status: number, payload: Record<string, unknown>): string {
  if (status === 401) return 'Log in to upload listing images.'
  if (status === 403) return 'You can only upload images to your own available listing.'
  if (status === 413) return 'Images must be 8 MiB or smaller.'
  if (status === 400 && Array.isArray(payload.message)) return 'Choose a valid JPEG, PNG or WebP image.'
  if (status === 400 && typeof payload.message === 'string') return payload.message
  if (status === 502 || status === 503) return 'Image storage is temporarily unavailable. Try again shortly.'
  return 'Image upload failed. Please try again.'
}
