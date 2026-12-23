import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  terminated = false
  readonly posted: unknown[] = []

  constructor(
    readonly url: URL,
    readonly options?: WorkerOptions,
  ) {
    FakeWorker.instances.push(this)
  }

  postMessage(message: unknown): void {
    this.posted.push(message)
  }

  terminate(): void {
    this.terminated = true
  }
}

describe('image encoder pool', () => {
  beforeAll(async () => {
    await import('../index')
  }, 60000)

  beforeEach(() => {
    vi.resetModules()
    FakeWorker.instances = []
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8, configurable: true })
    vi.stubGlobal('Worker', FakeWorker)
    vi.stubGlobal('createImageBitmap', async () => ({
      width: 100,
      height: 100,
      close: () => undefined,
    }))
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['image']) }))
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
            drawImage: () => undefined,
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

  async function load() {
    return await import('../index')
  }

  function result(id: number, size: number) {
    return {
      id,
      result: {
        dataUrl: 'data:image/avif;base64,AAAA',
        mime: 'image/avif',
        extension: '.avif',
        width: 100,
        height: 100,
        size,
      },
    }
  }

  it('runs the encode in a worker instead of the caller thread', async () => {
    const { startImageEncoding } = await load()
    const task = startImageEncoding('data:image/png;base64,AAAA', {
      left: 1,
      top: 2,
      width: 30,
      height: 40,
    })

    const worker = FakeWorker.instances[0]
    expect(worker).toBeDefined()
    expect(worker.posted).toHaveLength(1)
    const request = worker.posted[0] as { id: number; crop: { width: number } }
    expect(request.id).toBe(task.id)
    expect(request.crop.width).toBe(30)

    worker.onmessage?.({ data: result(task.id, 12) } as MessageEvent)

    await expect(task.result).resolves.toMatchObject({ mime: 'image/avif', size: 12 })
  })

  it('processes several fields concurrently and keeps the results apart', async () => {
    const { startImageEncoding } = await load()
    const first = startImageEncoding('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    const second = startImageEncoding('data:image/png;base64,BBBB', {
      left: 0,
      top: 0,
      width: 20,
      height: 20,
    })

    expect(FakeWorker.instances.length).toBe(2)
    const workers = FakeWorker.instances
    const firstRequest = workers[0].posted[0] as { id: number }
    const secondRequest = workers[1].posted[0] as { id: number }
    expect(firstRequest.id).toBe(first.id)
    expect(secondRequest.id).toBe(second.id)

    workers[1].onmessage?.({ data: result(second.id, 22) } as MessageEvent)
    workers[0].onmessage?.({ data: result(first.id, 11) } as MessageEvent)

    await expect(first.result).resolves.toMatchObject({ size: 11 })
    await expect(second.result).resolves.toMatchObject({ size: 22 })
  })

  it('cancels a queued job without touching the workers', async () => {
    const { cancelImageEncoding, startImageEncoding } = await load()
    const first = startImageEncoding('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    const second = startImageEncoding('data:image/png;base64,BBBB', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    const queued = startImageEncoding('data:image/png;base64,CCCC', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })

    expect(FakeWorker.instances.length).toBe(2)

    cancelImageEncoding(queued.id)

    await expect(queued.result).rejects.toThrow('cancelled')
    expect(FakeWorker.instances[0].terminated).toBe(false)
    expect(FakeWorker.instances.length).toBe(2)

    const worker = FakeWorker.instances[0]
    worker.onmessage?.({ data: result(first.id, 11) } as MessageEvent)
    await expect(first.result).resolves.toMatchObject({ size: 11 })
  })

  it('terminates the worker of a cancelled running job', async () => {
    const { cancelImageEncoding, startImageEncoding } = await load()
    const task = startImageEncoding('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    const worker = FakeWorker.instances[0]

    cancelImageEncoding(task.id)

    expect(worker.terminated).toBe(true)
    await expect(task.result).rejects.toThrow('cancelled')
  })

  it('ignores results of jobs that are no longer pending', async () => {
    const { startImageEncoding } = await load()
    const task = startImageEncoding('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    const worker = FakeWorker.instances[0]

    worker.onmessage?.({ data: { id: task.id + 99, error: 'stale' } } as MessageEvent)

    expect(await Promise.race([task.result, Promise.resolve('pending')])).toBe('pending')
  })

  it('falls back to the calling thread when the worker cannot be created', async () => {
    vi.stubGlobal('Worker', undefined)
    const { startImageEncoding } = await load()
    const task = startImageEncoding('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })

    const encoded = await task.result
    expect(encoded.mime).toBe('image/webp')
    expect(encoded.width).toBe(10)
  })

  it('retries a failed worker on the calling thread', async () => {
    const { startImageEncoding } = await load()
    const task = startImageEncoding('data:image/png;base64,AAAA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    const worker = FakeWorker.instances[0]

    worker.onerror?.({ message: 'blocked' } as ErrorEvent)

    const encoded = await task.result
    expect(encoded.mime).toBe('image/webp')
  })
})
