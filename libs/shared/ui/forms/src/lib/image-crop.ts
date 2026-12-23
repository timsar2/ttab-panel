export interface CropRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface CropBounds {
  readonly width: number
  readonly height: number
}

export type CropHandle = 'nw' | 'ne' | 'sw' | 'se'

export const MIN_CROP_SIZE = 24

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function fullCrop(bounds: CropBounds): CropRect {
  return { left: 0, top: 0, width: bounds.width, height: bounds.height }
}

export function initialCrop(bounds: CropBounds, aspectRatio: number | null): CropRect {
  if (!aspectRatio || aspectRatio <= 0) return fullCrop(bounds)
  let width = bounds.width
  let height = width / aspectRatio
  if (height > bounds.height) {
    height = bounds.height
    width = height * aspectRatio
  }
  return clampCrop(
    {
      left: (bounds.width - width) / 2,
      top: (bounds.height - height) / 2,
      width,
      height,
    },
    bounds,
  )
}

export function clampCrop(rect: CropRect, bounds: CropBounds): CropRect {
  const width = clamp(rect.width, Math.min(MIN_CROP_SIZE, bounds.width), bounds.width)
  const height = clamp(rect.height, Math.min(MIN_CROP_SIZE, bounds.height), bounds.height)
  return {
    left: clamp(rect.left, 0, Math.max(bounds.width - width, 0)),
    top: clamp(rect.top, 0, Math.max(bounds.height - height, 0)),
    width,
    height,
  }
}

export function moveCrop(rect: CropRect, dx: number, dy: number, bounds: CropBounds): CropRect {
  return clampCrop({ ...rect, left: rect.left + dx, top: rect.top + dy }, bounds)
}

export function resizeCrop(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  bounds: CropBounds,
  aspectRatio: number | null,
): CropRect {
  const anchorX = handle === 'nw' || handle === 'sw' ? rect.left + rect.width : rect.left
  const anchorY = handle === 'nw' || handle === 'ne' ? rect.top + rect.height : rect.top
  let width = handle === 'nw' || handle === 'sw' ? rect.width - dx : rect.width + dx
  let height = handle === 'nw' || handle === 'ne' ? rect.height - dy : rect.height + dy
  width = clamp(width, Math.min(MIN_CROP_SIZE, bounds.width), bounds.width)
  height = clamp(height, Math.min(MIN_CROP_SIZE, bounds.height), bounds.height)
  if (aspectRatio && aspectRatio > 0) {
    if (handle === 'ne' || handle === 'sw') height = width / aspectRatio
    else width = height * aspectRatio
    width = clamp(width, Math.min(MIN_CROP_SIZE, bounds.width), bounds.width)
    height = clamp(height, Math.min(MIN_CROP_SIZE, bounds.height), bounds.height)
  }
  const left = handle === 'nw' || handle === 'sw' ? anchorX - width : anchorX
  const top = handle === 'nw' || handle === 'ne' ? anchorY - height : anchorY
  return clampCrop({ left, top, width, height }, bounds)
}

/** Converts a rendered crop rectangle into source image pixels. */
export function toNaturalCrop(
  rect: CropRect,
  scale: { readonly x: number; readonly y: number },
): CropRect {
  const width = Math.max(1, Math.round(rect.width * scale.x))
  const height = Math.max(1, Math.round(rect.height * scale.y))
  const left = Math.min(Math.round(rect.left * scale.x), Math.max(width - 1, 0))
  const top = Math.min(Math.round(rect.top * scale.y), Math.max(height - 1, 0))
  return { left, top, width, height }
}
