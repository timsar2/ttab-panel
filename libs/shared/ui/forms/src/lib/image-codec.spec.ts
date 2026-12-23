import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeCroppedImage } from '../index'

class FakeBitmap {
  width = 800
  height = 600
  close = vi.fn()
}

describe('encodeCroppedImage', () => {
  let draws: unknown[][]
  let closeBitmap: ReturnType<typeof vi.fn>

  beforeEach(() => {
    draws = []
    closeBitmap = vi.fn()
    vi.stubGlobal('createImageBitmap', async () => {
      const bitmap = new FakeBitmap()
      closeBitmap = bitmap.close
      return bitmap
    })
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      blob: async () => new Blob(['image']),
    }))
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        width: number
        height: number
        constructor(width: number, height: number) {
          this.width = width
          this.height = height
        }
        getContext() {
          return {
            drawImage: (...args: unknown[]) => draws.push(args),
            getImageData: () => ({
              data: new Uint8ClampedArray(4),
              width: this.width,
              height: this.height,
            }),
          }
        }
        async convertToBlob(options: { type?: string; quality?: number }) {
          const bytes = new TextEncoder().encode('image-bytes')
          return {
            type: options?.type ?? 'application/octet-stream',
            size: bytes.byteLength,
            arrayBuffer: async () => bytes.buffer,
          } as unknown as Blob
        }
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('draws only the cropped region', async () => {
    const result = await encodeCroppedImage('data:image/png;base64,AAAA', {
      left: 10,
      top: 20,
      width: 100,
      height: 50,
    })

    expect(draws).toHaveLength(1)
    expect(draws[0].slice(1)).toEqual([10, 20, 100, 50, 0, 0, 100, 50])
    expect(result.width).toBe(100)
    expect(result.height).toBe(50)
    expect(result.size).toBeGreaterThan(0)
    expect(result.dataUrl.startsWith('data:image/')).toBe(true)
    expect(result.extension).toBe(result.mime === 'image/webp' ? '.webp' : '.jpg')
  })

  it('releases the decoded bitmap', async () => {
    await encodeCroppedImage('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })

    expect(closeBitmap).toHaveBeenCalled()
  })

  it('scales the output down to the maximum dimension', async () => {
    const result = await encodeCroppedImage(
      'data:image/png;base64,AAAA',
      { left: 0, top: 0, width: 800, height: 600 },
      { maxDimension: 200 },
    )

    expect(draws[0].slice(7)).toEqual([200, 150])
    expect(result.width).toBe(200)
    expect(result.height).toBe(150)
  })

  it('clamps the crop to the image bounds', async () => {
    const result = await encodeCroppedImage('data:image/png;base64,AAAA', {
      left: 700,
      top: 500,
      width: 400,
      height: 400,
    })

    expect(draws[0].slice(1, 5)).toEqual([700, 500, 100, 100])
    expect(result.width).toBe(100)
    expect(result.height).toBe(100)
  })

  it('never enlarges the cropped region', async () => {
    const result = await encodeCroppedImage('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 4000,
      height: 3000,
    })

    expect(result.width).toBe(800)
    expect(result.height).toBe(600)
  })
})
