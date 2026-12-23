import { encodeCroppedImage, type CropEncodeOptions, type CroppedImage } from './image-codec'
import type { CropRect } from './image-crop'
import type { ImageEncodeRequest, ImageEncodeResponse } from './image-encoder.worker'

export type { CropEncodeOptions, CroppedImage }

export class ImageEncodingCancelledError extends Error {
  constructor() {
    super('The image encoding was cancelled.')
    this.name = 'ImageEncodingCancelledError'
  }
}

export function isImageEncodingCancelled(error: unknown): boolean {
  return error instanceof ImageEncodingCancelledError
}

export interface ImageEncodeTask {
  readonly id: number
  readonly result: Promise<CroppedImage>
}

interface PoolTask {
  readonly id: number
  readonly request: ImageEncodeRequest
  readonly resolve: (value: CroppedImage) => void
  readonly reject: (reason: unknown) => void
  settled: boolean
}

interface PoolWorker {
  readonly worker: Worker
  taskId: number | null
}

const DESKTOP_WORKERS = 2
const LOW_POWER_WORKERS = 1

function workerLimit(): number {
  if (typeof navigator === 'undefined') return DESKTOP_WORKERS
  const cores = navigator.hardwareConcurrency ?? 2
  return cores >= 4 ? DESKTOP_WORKERS : LOW_POWER_WORKERS
}

function wasmAssetUrl(): string {
  if (typeof document === 'undefined') return ''
  return new URL('assets/avif_enc.wasm', document.baseURI).href
}

/**
 * Runs the crop and AVIF encoding in a small pool of workers so that several
 * fields can be processed at the same time without blocking the UI thread.
 */
class ImageEncoderPool {
  private readonly workers: PoolWorker[] = []
  private readonly queue: PoolTask[] = []
  private readonly tasks = new Map<number, PoolTask>()
  private nextTaskId = 1
  private workersDisabled = false

  start(source: string, crop: CropRect, options: CropEncodeOptions = {}): ImageEncodeTask {
    const id = this.nextTaskId++
    let resolve!: (value: CroppedImage) => void
    let reject!: (reason: unknown) => void
    const result = new Promise<CroppedImage>((res, rej) => {
      resolve = res
      reject = rej
    })
    const request: ImageEncodeRequest = {
      id,
      source,
      crop,
      options: { ...options, wasmUrl: options.wasmUrl ?? wasmAssetUrl() },
    }
    const task: PoolTask = { id, request, resolve, reject, settled: false }
    this.tasks.set(id, task)
    this.queue.push(task)
    this.dispatch()
    return { id, result }
  }

  cancel(id: number): void {
    const task = this.tasks.get(id)
    if (!task || task.settled) return
    const queued = this.queue.indexOf(task)
    if (queued >= 0) {
      this.queue.splice(queued, 1)
      this.settle(task, new ImageEncodingCancelledError())
      return
    }
    const worker = this.workers.find(item => item.taskId === id)
    this.settle(task, new ImageEncodingCancelledError())
    if (worker) {
      this.dropWorker(worker)
      this.dispatch()
    }
  }

  cancelAll(): void {
    for (const id of [...this.tasks.keys()]) this.cancel(id)
  }

  private dispatch(): void {
    while (this.queue.length > 0) {
      const task = this.queue[0]
      if (!this.workersDisabled && typeof Worker !== 'undefined') {
        const worker = this.takeWorker()
        if (!worker) return
        this.queue.shift()
        worker.taskId = task.id
        worker.worker.postMessage(task.request)
        continue
      }
      this.queue.shift()
      this.runOnCallerThread(task)
    }
  }

  private takeWorker(): PoolWorker | null {
    const idle = this.workers.find(item => item.taskId === null)
    if (idle) return idle
    if (this.workers.length >= workerLimit()) return null
    try {
      const worker = this.createWorker()
      this.workers.push(worker)
      return worker
    } catch {
      this.workersDisabled = true
      return null
    }
  }

  private createWorker(): PoolWorker {
    const worker = new Worker(new URL('./image-encoder.worker', import.meta.url), {
      type: 'module',
    })
    const entry: PoolWorker = { worker, taskId: null }
    worker.onmessage = (event: MessageEvent<ImageEncodeResponse>) => {
      const response = event.data
      const task = this.tasks.get(response.id)
      entry.taskId = null
      if (!task) {
        this.dispatch()
        return
      }
      if (response.result) this.settle(task, undefined, response.result)
      else this.settle(task, new Error(response.error ?? 'The image could not be encoded.'))
      this.dispatch()
    }
    worker.onerror = () => {
      const taskId = entry.taskId
      this.dropWorker(entry)
      if (taskId !== null) {
        const task = this.tasks.get(taskId)
        if (task) this.runOnCallerThread(task)
      }
      this.dispatch()
    }
    return entry
  }

  private dropWorker(entry: PoolWorker): void {
    const index = this.workers.indexOf(entry)
    if (index >= 0) this.workers.splice(index, 1)
    entry.worker.terminate()
  }

  private runOnCallerThread(task: PoolTask): void {
    void encodeCroppedImage(task.request.source, task.request.crop, task.request.options).then(
      result => this.settle(task, undefined, result),
      error => this.settle(task, error),
    )
  }

  private settle(task: PoolTask, error?: unknown, result?: CroppedImage): void {
    if (task.settled) return
    task.settled = true
    this.tasks.delete(task.id)
    if (result) task.resolve(result)
    else task.reject(error ?? new Error('The image could not be encoded.'))
  }
}

const pool = new ImageEncoderPool()

export function startImageEncoding(
  source: string,
  crop: CropRect,
  options: CropEncodeOptions = {},
): ImageEncodeTask {
  return pool.start(source, crop, options)
}

export function cancelImageEncoding(taskId: number): void {
  pool.cancel(taskId)
}

export function cancelAllImageEncoding(): void {
  pool.cancelAll()
}
