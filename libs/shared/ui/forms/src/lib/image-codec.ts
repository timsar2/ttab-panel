import type { CropRect } from './image-crop'

export interface CroppedImage {
  readonly dataUrl: string
  readonly mime: string
  readonly extension: string
  readonly width: number
  readonly height: number
  readonly size: number
}

export interface CropEncodeOptions {
  readonly maxBytes?: number
  readonly maxDimension?: number
  readonly wasmUrl?: string
  readonly speed?: number
}

type AvifEncoder = (
  data: ImageData,
  options: { quality: number; speed: number },
) => Promise<ArrayBuffer>

const DEFAULT_MAX_BYTES = 512 * 1024
const DEFAULT_MAX_DIMENSION = 2048
const DEFAULT_SPEED = 8
const AVIF_QUALITY_LADDER = [50, 40, 30, 20]
const NATIVE_QUALITY_LADDER = [0.9, 0.8, 0.7, 0.6, 0.5]
const NATIVE_MIME_LADDER = ['image/webp', 'image/jpeg']
const AVIF_MIME = 'image/avif'
const AVIF_EXTENSION = '.avif'

let avifEncoder: Promise<AvifEncoder | null> | null = null

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum)
}

function wasmAssetUrl(): string {
  if (typeof document !== 'undefined') return new URL('assets/avif_enc.wasm', document.baseURI).href
  if (typeof location !== 'undefined') return new URL('assets/avif_enc.wasm', location.href).href
  return ''
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

async function decodeImage(source: string): Promise<ImageBitmap> {
  const response = await fetch(source)
  if (!response.ok) throw new Error('The image could not be decoded.')
  const blob = await response.blob()
  return await createImageBitmap(blob)
}

/**
 * Loads the WebAssembly AVIF encoder on demand. The codec binary is served as
 * a static asset of the application, so no image service or API call is used.
 */
function loadAvifEncoder(wasmUrl?: string): Promise<AvifEncoder | null> {
  avifEncoder ??= (async () => {
    try {
      const module = await import('@jsquash/avif/encode.js')
      const resolved = wasmUrl ?? wasmAssetUrl()
      await module.init({ locateFile: () => resolved })
      return module.default as AvifEncoder
    } catch {
      return null
    }
  })()
  return avifEncoder
}

function toResult(
  bytes: Uint8Array,
  mime: string,
  extension: string,
  width: number,
  height: number,
): CroppedImage {
  return {
    dataUrl: bytesToDataUrl(bytes, mime),
    mime,
    extension,
    width,
    height,
    size: bytes.byteLength,
  }
}

/**
 * Crops the selected region and encodes it. The pipeline only relies on APIs
 * that exist inside a worker, so it never blocks the UI thread.
 */
export async function encodeCroppedImage(
  source: string,
  crop: CropRect,
  options: CropEncodeOptions = {},
): Promise<CroppedImage> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION
  const speed = options.speed ?? DEFAULT_SPEED
  const bitmap = await decodeImage(source)
  try {
    const left = clamp(crop.left, 0, bitmap.width - 1)
    const top = clamp(crop.top, 0, bitmap.height - 1)
    const width = clamp(crop.width, 1, bitmap.width - left)
    const height = clamp(crop.height, 1, bitmap.height - top)
    const scale = Math.min(1, maxDimension / Math.max(width, height))
    const targetWidth = Math.max(1, Math.round(width * scale))
    const targetHeight = Math.max(1, Math.round(height * scale))

    const canvas = new OffscreenCanvas(targetWidth, targetHeight)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The canvas is unavailable.')
    context.drawImage(bitmap, left, top, width, height, 0, 0, targetWidth, targetHeight)

    const encoder = await loadAvifEncoder(options.wasmUrl)
    let smallest: { bytes: Uint8Array; mime: string; extension: string } | null = null
    if (encoder) {
      const pixels = context.getImageData(0, 0, targetWidth, targetHeight)
      for (const quality of AVIF_QUALITY_LADDER) {
        const bytes = new Uint8Array(await encoder(pixels, { quality, speed }))
        if (!smallest || bytes.byteLength < smallest.bytes.byteLength)
          smallest = { bytes, mime: AVIF_MIME, extension: AVIF_EXTENSION }
        if (bytes.byteLength <= maxBytes)
          return toResult(bytes, AVIF_MIME, AVIF_EXTENSION, targetWidth, targetHeight)
      }
    }

    for (const mime of NATIVE_MIME_LADDER) {
      const extension = mime === 'image/webp' ? '.webp' : '.jpg'
      for (const quality of NATIVE_QUALITY_LADDER) {
        const blob = await canvas.convertToBlob({ type: mime, quality })
        if (!blob || blob.type !== mime) continue
        const bytes = new Uint8Array(await blob.arrayBuffer())
        if (!smallest || bytes.byteLength < smallest.bytes.byteLength)
          smallest = { bytes, mime, extension }
        if (bytes.byteLength <= maxBytes)
          return toResult(bytes, mime, extension, targetWidth, targetHeight)
      }
    }

    if (!smallest) throw new Error('The image could not be encoded.')
    return toResult(smallest.bytes, smallest.mime, smallest.extension, targetWidth, targetHeight)
  } finally {
    bitmap.close()
  }
}
