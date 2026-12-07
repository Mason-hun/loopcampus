import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  MAX_LISTING_IMAGES,
  uploadListingImage,
  validateListingImageFile,
} from './listing-images-api'
import type { ListingImageMetadata } from './listing-images-api'
import './listing-image-picker.css'

interface PreviewImage extends ListingImageMetadata {
  previewUrl: string
}

export function ListingImagePicker({
  listingId,
  images,
  onChange,
  onUploadingChange,
}: {
  listingId?: string
  images: ListingImageMetadata[]
  onChange: (images: ListingImageMetadata[]) => void
  onUploadingChange?: (uploading: boolean) => void
}) {
  const [previews, setPreviews] = useState<PreviewImage[]>([])
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const previewUrls = useRef<string[]>([])

  useEffect(() => () => previewUrls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    setError('')
    if (images.length + files.length > MAX_LISTING_IMAGES) {
      setError(`Choose up to ${MAX_LISTING_IMAGES} images.`)
      return
    }
    const invalid = files.find(validateListingImageFile)
    if (invalid) {
      setError(validateListingImageFile(invalid) ?? 'This image cannot be uploaded.')
      return
    }

    setBusy(true)
    onUploadingChange?.(true)
    let nextImages = [...images]
    try {
      for (const file of files) {
        const metadata = await uploadListingImage(file, listingId, setProgress)
        const previewUrl = URL.createObjectURL(file)
        previewUrls.current.push(previewUrl)
        const uploaded = { ...metadata, previewUrl }
        setPreviews((current) => [...current, uploaded])
        nextImages = [...nextImages, metadata]
        onChange(nextImages)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Image upload failed.')
    } finally {
      setBusy(false)
      onUploadingChange?.(false)
      setProgress(null)
    }
  }

  function removeImage(publicId: string) {
    const preview = previews.find((image) => image.publicId === publicId)
    if (preview) {
      URL.revokeObjectURL(preview.previewUrl)
      previewUrls.current = previewUrls.current.filter((url) => url !== preview.previewUrl)
      setPreviews((current) => current.filter((image) => image.publicId !== publicId))
    }
    onChange(images.filter((image) => image.publicId !== publicId))
  }

  const displayedImages = [
    ...images,
    ...previews.filter((preview) => !images.some((image) => image.publicId === preview.publicId)),
  ]

  return <section className="listing-image-picker" aria-label="Listing images">
    <label className="listing-image-picker__button">
      <span>{busy ? `Uploading${progress === null ? '…' : ` ${progress}%`}` : 'Add images'}</span>
      <input
        aria-label="Add listing images"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={busy || images.length >= MAX_LISTING_IMAGES}
        onChange={addFiles}
      />
    </label>
    <p className="listing-image-picker__hint">JPEG, PNG or WebP · up to 8 MiB each · 5 images maximum</p>
    {busy && <progress aria-label="Image upload progress" max={100} value={progress ?? 0} />}
    {error && <p className="listing-image-picker__error" role="alert">{error}</p>}
    {displayedImages.length > 0 && <ul className="listing-image-picker__grid">
      {displayedImages.map((image) => {
        const previewUrl = previews.find((preview) => preview.publicId === image.publicId)?.previewUrl ?? image.secureUrl
        return <li key={image.publicId}>
          <img src={previewUrl} alt="Listing item preview" />
          <button type="button" onClick={() => removeImage(image.publicId)} aria-label="Remove image">×</button>
        </li>
      })}
    </ul>}
  </section>
}
