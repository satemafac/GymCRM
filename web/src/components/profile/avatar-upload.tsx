'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CameraIcon } from '@heroicons/react/24/outline'
import { removeAvatar, uploadAvatar } from '@/app/actions/profile'
import { Avatar } from '@/components/profile/avatar'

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
    setPreview(URL.createObjectURL(file))
    startTransition(async () => {
      const res = await uploadAvatar(file)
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
