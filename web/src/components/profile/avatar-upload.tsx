'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CameraIcon } from '@heroicons/react/24/outline'
import { removeAvatar, uploadAvatar } from '@/app/actions/profile'
import { Avatar } from '@/components/profile/avatar'

// Decode a file to something canvas can draw. createImageBitmap is fastest and applies EXIF
// orientation (an iPhone shot would otherwise upload sideways); an <img> element is the
// fallback, and is also the path that decodes HEIC on iOS Safari.
async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return await new Promise((resolve) => {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        URL.revokeObjectURL(url)
        resolve(img)
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        resolve(null)
      }
      img.src = url
    })
  }
}

// Shrink any photo to a small avatar thumbnail before upload.
//
// This is the real fix for the "server error" on upload: a raw phone photo is several MB
// and blew past the server action's body limit. A 512px WebP is tens of KB — it uploads
// reliably, renders fast everywhere, and the size limit stops mattering. Returns null if
// the image can't be decoded, and the caller falls back to the original file.
async function downscale(file: File, maxDim = 512, quality = 0.82): Promise<File | null> {
  const source = await loadImage(file)
  if (!source) return null

  const scale = Math.min(1, maxDim / Math.max(source.width, source.height))
  const w = Math.max(1, Math.round(source.width * scale))
  const h = Math.max(1, Math.round(source.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(source, 0, 0, w, h)

  const blob =
    (await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', quality))) ??
    (await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality)))
  if (!blob) return null

  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg'
  return new File([blob], `avatar.${ext}`, { type: blob.type })
}

export function AvatarUpload({
  name,
  signedUrl,
}: {
  name: string | null
  /** Signed URL of the current avatar, or null. */
  signedUrl: string | null
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // A local object URL so the new photo shows the instant it's chosen, before the upload
  // round trip and re-sign land.
  const [preview, setPreview] = useState<string | null>(null)

  const shown = preview ?? signedUrl

  function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    // Show the chosen photo immediately, from the original, while it processes and uploads.
    setPreview(URL.createObjectURL(file))
    startTransition(async () => {
      // Downscale so the upload is a small thumbnail; fall back to the original only if the
      // image can't be decoded.
      const small = (await downscale(file).catch(() => null)) ?? file
      if (small.size > 2 * 1024 * 1024) {
        setError("Couldn't shrink that photo enough — try a different one.")
        setPreview(null)
        return
      }
      const res = await uploadAvatar(small)
      if (res.error) {
        setError(res.error)
        setPreview(null)
      } else {
        router.refresh()
      }
    })
  }

  return (
    <div className="flex items-center gap-4">
      <Avatar url={shown} name={name} size="lg" />

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={pending}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-sm text-fg transition-[transform,border-color] duration-100 ease-out hover:border-border-strong active:scale-[0.98] disabled:opacity-50"
          >
            <CameraIcon className="h-4 w-4" aria-hidden />
            {pending ? 'Uploading…' : shown ? 'Change photo' : 'Add photo'}
          </button>
          {shown && !pending && (
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  setPreview(null)
                  const res = await removeAvatar()
                  if (res.error) setError(res.error)
                  else router.refresh()
                })
              }
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-danger"
            >
              Remove
            </button>
          )}
        </div>
        <p className="text-xs text-subtle">JPG, PNG or WebP, up to 2 MB.</p>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </div>
  )
}
