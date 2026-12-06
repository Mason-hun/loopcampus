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

interface UploadSignature {
  cloudName: string
  apiKey: string
  timestamp: number
  folder: string
  assetFolder: string
  publicId: string
  allowedFormats: string[]
  overwrite: boolean
  signature: string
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

  const signature = await requestUploadSignature(listingId)
  const body = new FormData()
  body.append('file', file)
  body.append('api_key', signature.apiKey)
  body.append('timestamp', String(signature.timestamp))
  body.append('signature', signature.signature)
  body.append('folder', signature.folder)
  body.append('asset_folder', signature.assetFolder)
  body.append('public_id', signature.publicId)
  body.append('allowed_formats', signature.allowedFormats.join(','))
  body.append('overwrite', String(signature.overwrite))

  const result = await sendCloudinaryUpload(signature.cloudName, body, onProgress)
  if (
    typeof result.public_id !== 'string' ||
    typeof result.secure_url !== 'string' ||
    typeof result.version !== 'number' ||
    typeof result.signature !== 'string' ||
    !['jpg', 'png', 'webp'].includes(String(result.format))
  ) {
    throw new Error('Cloudinary returned incomplete image metadata.')
  }
  return {
    publicId: result.public_id,
    secureUrl: result.secure_url,
    version: result.version,
    signature: result.signature,
    format: result.format as ListingImageMetadata['format'],
  }
}

async function requestUploadSignature(listingId?: string): Promise<UploadSignature> {
  const accessToken = getStoredAccessToken()
  if (!accessToken) throw new Error('Log in to upload listing images.')
  let response: Response
  try {
    const signingPath = listingId
      ? `/listings/${encodeURIComponent(listingId)}/images/sign`
      : '/listings/images/sign'
    response = await fetch(`${API_BASE_URL}${signingPath}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  } catch {
    throw new Error('Unable to reach LoopCampus. Check your connection and try again.')
  }
  if (!response.ok) {
    throw new Error(response.status === 401 ? 'Log in to upload listing images.' : 'Could not prepare the image upload.')
  }
  return (await response.json()) as UploadSignature
}

function sendCloudinaryUpload(
  cloudName: string,
  body: FormData,
  onProgress: (percentage: number) => void,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onerror = () => reject(new Error('Image upload failed. Check your connection and try again.'))
    xhr.onload = () => {
      let payload: Record<string, unknown>
      try {
        payload = JSON.parse(xhr.responseText) as Record<string, unknown>
      } catch {
        reject(new Error('Cloudinary returned an unreadable response.'))
        return
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const message = typeof payload.error === 'object' && payload.error !== null && 'message' in payload.error
          ? String(payload.error.message)
          : 'Cloudinary rejected the image upload.'
        reject(new Error(message))
        return
      }
      onProgress(100)
      resolve(payload)
    }
    xhr.send(body)
  })
}
