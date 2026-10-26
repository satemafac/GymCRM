'use client'

import { useActionState, useEffect, useEffectEvent, useRef, useState } from 'react'
import { CameraIcon, XMarkIcon } from '@heroicons/react/24/outline'
import { logFood, type ActionState } from '@/app/actions/nutrition'
import { Input, Label } from '@/components/ui/form'
import { useActionRefresh } from '@/lib/use-action-refresh'
import { barcodeCandidates, offFoodId } from '@/lib/barcode'
import { createReader } from '@/lib/barcode-reader'
import type { CatalogFood } from '@/lib/nutrition-data'
import { OFF_CREDIT, PortionChooser } from '@/components/nutrition/portion-chooser'

type Found = { food: CatalogFood; stored: boolean; code: string }
type Mode = 'closed' | 'camera' | 'typing'

/**
 * Scan a packet's barcode (O7, step 3) and log it in the chooser food search uses. The product
 * comes from Open Food Facts through `/api/foods/barcode`, which checks the number and keeps a
 * copy. A camera can always be refused, missing or unable to read a crumpled wrapper, so typing
 * the number is always on offer.
 */
export function BarcodeScanner({ day }: { day: string }) {
  const [state, act] = useActionState<ActionState, FormData>(logFood, undefined)
  useActionRefresh(state)
  const [mode, setMode] = useState<Mode>('closed')
  const [cameraProblem, setCameraProblem] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [typedError, setTypedError] = useState<string | null>(null)
  const [looking, setLooking] = useState(false)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [found, setFound] = useState<Found | null>(null)

  // A logged product closes the scanner, once per result.
  const [handled, setHandled] = useState<ActionState>(undefined)
  if (state?.ok && state !== handled) {
    setHandled(state)
    setFound(null)
    setTyped('')
  }

  const lookUp = async (code: string, format?: string) => {
    setMode('closed')
    setFound(null)
    setLookupError(null)
    setLooking(true)
    try {
      const params = new URLSearchParams({ code })
      if (format) params.set('format', format)
      const res = await fetch(`/api/foods/barcode?${params}`)
      const body = (await res.json()) as Partial<Found> & { error?: string }
      if (res.ok && body.food && body.code) setFound({ food: body.food, stored: Boolean(body.stored), code: body.code })
      else setLookupError(body.error ?? 'Couldn’t look that up just now.')
    } catch {
      setLookupError('Couldn’t look that up — check your connection, or type it in below.')
    } finally {
      setLooking(false)
    }
  }

  const openCamera = () => {
    setCameraProblem(null)
    setLookupError(null)
    setFound(null)
    setMode('camera')
  }
  const openTyping = () => {
    setLookupError(null)
    setFound(null)
    setTypedError(null)
    setMode('typing')
  }

  const submitTyped = (e: React.FormEvent) => {
    e.preventDefault()
    if (!barcodeCandidates(typed).length) {
      setTypedError('That isn’t a valid barcode — check the numbers under the bars.')
      return
    }
    setTypedError(null)
    void lookUp(typed)
  }

  const typeInstead = (
    <button
      type="button"
      onClick={openTyping}
      className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted underline-offset-4 transition-colors hover:text-fg hover:underline"
    >
      Type the barcode instead
    </button>
  )

  return (
    <div className="space-y-3">
      {mode === 'closed' && !found && !looking && !lookupError && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCamera}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-elevated px-4 text-sm font-medium text-fg transition-[transform,border-color] duration-150 hover:border-border-strong active:scale-[0.98]"
          >
            <CameraIcon className="h-5 w-5" aria-hidden />
            Scan barcode
          </button>
          {typeInstead}
        </div>
      )}

      {mode === 'camera' && (
        <div className="space-y-2">
          {cameraProblem ? (
            <p role="alert" className="text-sm text-danger">{cameraProblem}</p>
          ) : (
            <Camera onRead={(code, format) => void lookUp(code, format)} onProblem={setCameraProblem} onClose={() => setMode('closed')} />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {typeInstead}
            {cameraProblem && (
              <button
                type="button"
                onClick={() => setMode('closed')}
                className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
              >
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {mode === 'typing' && (
        <form onSubmit={submitTyped} className="space-y-2 rounded-lg border border-border bg-elevated p-3">
          <Label htmlFor="barcode-typed">Barcode</Label>
          <div className="flex gap-2">
            <Input
              id="barcode-typed"
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="search"
              maxLength={20}
              placeholder="The numbers under the bars"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-invalid={typedError ? true : undefined}
              aria-describedby={typedError ? 'barcode-typed-error' : undefined}
              className="tabular-nums"
            />
            <button
              type="submit"
              className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
            >
              Look up
            </button>
          </div>
          {typedError && (
            <p id="barcode-typed-error" role="alert" className="text-sm text-danger">
              {typedError}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCamera}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Use the camera
            </button>
            <button
              type="button"
              onClick={() => setMode('closed')}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {looking && (
        <p role="status" className="text-sm text-muted">
          Looking it up…
        </p>
      )}

      {lookupError && (
        <div className="space-y-1">
          <p role="alert" className="text-sm text-danger">{lookupError}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCamera}
              className="inline-flex min-h-11 cursor-pointer items-center px-2 text-sm text-muted transition-colors hover:text-fg"
            >
              Scan again
            </button>
            {typeInstead}
          </div>
        </div>
      )}

      {found && (
        <PortionChooser
          key={found.food.id}
          food={found.food}
          day={day}
          source="off"
          // The entry names the product only once it is in the catalogue (food_logs.food_id).
          foodId={found.stored ? offFoodId(found.code) : undefined}
          action={act}
          onBack={openCamera}
          backLabel="Scan something else"
          credit={OFF_CREDIT}
        />
      )}

      {state?.ok && <p role="status" className="text-sm text-muted">{state.ok}</p>}
      {state?.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
    </div>
  )
}

function cameraMessage(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Camera access is off for this app. Allow it in your phone’s settings, or type the barcode instead.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device. Type the barcode instead.'
  if (name === 'NotReadableError') return 'The camera is busy in another app. Close it there, or type the barcode instead.'
  return 'The camera wouldn’t start. Type the barcode instead.'
}

/**
 * The rear camera, read a few times a second until a real barcode turns up. The stream stops
 * whenever this unmounts — closed, read or navigated away — so the camera light never stays on.
 */
function Camera({
  onRead,
  onProblem,
  onClose,
}: {
  onRead: (code: string, format: string) => void
  onProblem: (message: string) => void
  onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const read = useEffectEvent(onRead)
  const problem = useEffectEvent(onProblem)

  useEffect(() => {
    const el = video.current
    let stopped = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | undefined

    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        problem('This browser can’t open the camera here. Type the barcode instead.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
      } catch (e) {
        if (!stopped) problem(cameraMessage(e))
        return
      }
      if (stopped || !el) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      el.srcObject = stream
      await el.play().catch(() => {})
      let reader
      try {
        reader = await createReader()
      } catch {
        if (!stopped) problem('The barcode reader didn’t load. Type the barcode instead.')
        return
      }
      if (stopped) return
      setReady(true)

      const tick = async () => {
        if (stopped) return
        if (el.readyState >= 2) {
          const hit = await reader(el).catch(() => null)
          if (stopped) return
          // A read that fails its check digit is a misread: keep looking rather than ask about it.
          if (hit && barcodeCandidates(hit.text, hit.format).length) {
            stopped = true
            read(hit.text, hit.format)
            return
          }
        }
        timer = setTimeout(tick, 150)
      }
      void tick()
    })()

    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      if (el) el.srcObject = null
    }
  }, [])

  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-black">
      <video ref={video} className="h-full w-full object-cover" playsInline muted autoPlay aria-label="Camera view" />
      {/* The viewfinder: the band the reader looks at. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-[8%] top-[30%] h-[40%] rounded-md border-2 border-brand" />
      <p className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-2 text-center text-sm text-white" role="status">
        {ready ? 'Line the barcode up inside the box' : 'Starting the camera…'}
      </p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close the camera"
        className="absolute right-2 top-2 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white transition-[transform,background-color] duration-150 hover:bg-black/80 active:scale-95"
      >
        <XMarkIcon className="h-6 w-6" aria-hidden />
      </button>
    </div>
  )
}
