// Reading a barcode off the camera (O7, step 3) — browser only.
//
// Chrome on Android has a barcode reader built in (`BarcodeDetector`); Safari on the iPhone does
// not, installed or not. There we fall back to ZXing (@zxing/library, Apache-2.0), loaded by
// `import()` when the camera first opens on a browser with no reader of its own, so nobody
// downloads a decoder who never scans.

export type Read = { text: string; format: string }
export type Reader = (video: HTMLVideoElement) => Promise<Read | null>

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e']

// Not in TypeScript's DOM library yet.
type NativeDetector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string; format: string }[]> }
type NativeDetectorClass = {
  new (options: { formats: string[] }): NativeDetector
  getSupportedFormats(): Promise<string[]>
}

async function nativeReader(): Promise<Reader | null> {
  const Detector = (globalThis as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector
  if (!Detector) return null
  try {
    const supported = await Detector.getSupportedFormats()
    const formats = FORMATS.filter((f) => supported.includes(f))
    if (!formats.length) return null
    const detector = new Detector({ formats })
    return async (video) => {
      const [hit] = await detector.detect(video)
      return hit ? { text: hit.rawValue, format: hit.format } : null
    }
  } catch {
    return null
  }
}

async function zxingReader(): Promise<Reader> {
  // Only the four grocery symbologies' reader and what it needs, by path: the package's index
  // would bring every format ZXing knows (QR, PDF417, Aztec…) — about four times the download.
  const [
    { default: UpcEanReader },
    { default: BinaryBitmap },
    { default: HybridBinarizer },
    { HTMLCanvasElementLuminanceSource: CanvasSource },
    { default: BarcodeFormat },
    { default: DecodeHintType },
  ] = await Promise.all([
    import('@zxing/library/esm/core/oned/MultiFormatUPCEANReader'),
    import('@zxing/library/esm/core/BinaryBitmap'),
    import('@zxing/library/esm/core/common/HybridBinarizer'),
    import('@zxing/library/esm/browser/HTMLCanvasElementLuminanceSource'),
    import('@zxing/library/esm/core/BarcodeFormat'),
    import('@zxing/library/esm/core/DecodeHintType'),
  ])
  const names = new Map<number, string>([
    [BarcodeFormat.EAN_13, 'ean_13'],
    [BarcodeFormat.EAN_8, 'ean_8'],
    [BarcodeFormat.UPC_A, 'upc_a'],
    [BarcodeFormat.UPC_E, 'upc_e'],
  ])
  const hints = new Map<(typeof DecodeHintType)[keyof typeof DecodeHintType], unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [...names.keys()]],
    [DecodeHintType.TRY_HARDER, true],
  ])
  const reader = new UpcEanReader(hints)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })

  return async (video) => {
    const w = video.videoWidth
    const h = video.videoHeight
    if (!ctx || !w || !h) return null
    // The band under the viewfinder: the middle of the frame, full width, 40% of the height —
    // a third of the pixels, and the part the client is pointing at.
    const sh = Math.round(h * 0.4)
    const sy = Math.round((h - sh) / 2)
    const scale = Math.min(1, 960 / w)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(sh * scale)
    ctx.drawImage(video, 0, sy, w, sh, 0, 0, canvas.width, canvas.height)
    try {
      const bitmap = new BinaryBitmap(new HybridBinarizer(new CanvasSource(canvas)))
      const result = reader.decode(bitmap, hints)
      return { text: result.getText(), format: names.get(result.getBarcodeFormat()) ?? '' }
    } catch {
      return null // nothing readable in this frame
    } finally {
      reader.reset()
    }
  }
}

/** The best reader this browser has. */
export async function createReader(): Promise<Reader> {
  return (await nativeReader()) ?? zxingReader()
}
