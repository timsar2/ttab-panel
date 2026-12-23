import { computed, signal } from '@angular/core'
import type { CropRect } from './image-crop'
import {
  cancelImageEncoding,
  isImageEncodingCancelled,
  startImageEncoding,
  type CropEncodeOptions,
  type CroppedImage,
} from './image-encoder'

export interface ImageFieldState {
  readonly processing: boolean
  readonly error: boolean
  readonly taskId: number
}

export interface ImageFieldProcessorOptions<F extends string> {
  readonly fields: readonly F[]
  readonly onResult: (field: F, result: CroppedImage) => void
  readonly onError: (field: F) => void
  readonly encode?: (
    source: string,
    crop: CropRect,
    options: CropEncodeOptions,
  ) => { readonly id: number; readonly result: Promise<CroppedImage> }
  readonly cancel?: (taskId: number) => void
}

/**
 * Keeps the encoding state of every image field independent so that a slow
 * field never blocks another one. Each field owns its task, its progress and
 * its error, and outdated results are dropped.
 */
export class ImageFieldProcessor<F extends string> {
  private readonly fields: readonly F[]
  private readonly onResult: (field: F, result: CroppedImage) => void
  private readonly onError: (field: F) => void
  private readonly encode: NonNullable<ImageFieldProcessorOptions<F>['encode']>
  private readonly cancel: (taskId: number) => void
  private readonly stateSignal = signal<Record<F, ImageFieldState>>(
    {} as Record<F, ImageFieldState>,
  )
  readonly state = this.stateSignal.asReadonly()
  readonly pending = computed(() => {
    const state = this.stateSignal()
    return this.fields.some(field => state[field]?.processing === true)
  })

  constructor(options: ImageFieldProcessorOptions<F>) {
    this.fields = options.fields
    this.onResult = options.onResult
    this.onError = options.onError
    this.encode = options.encode ?? startImageEncoding
    this.cancel = options.cancel ?? cancelImageEncoding
    const initial = {} as Record<F, ImageFieldState>
    for (const field of this.fields) {
      initial[field] = { processing: false, error: false, taskId: 0 }
    }
    this.stateSignal.set(initial)
  }

  start(field: F, source: string, crop: CropRect, options: CropEncodeOptions = {}): void {
    this.release(field)
    const task = this.encode(source, crop, options)
    this.patch(field, { processing: true, error: false, taskId: task.id })
    void task.result.then(
      result => {
        if (!this.isCurrent(field, task.id)) return
        this.patch(field, { processing: false, taskId: 0 })
        this.onResult(field, result)
      },
      (error: unknown) => {
        if (!this.isCurrent(field, task.id)) return
        this.patch(field, { processing: false, taskId: 0 })
        if (isImageEncodingCancelled(error)) return
        this.patch(field, { error: true })
        this.onError(field)
      },
    )
  }

  release(field: F): void {
    const taskId = this.stateSignal()[field]?.taskId ?? 0
    if (!taskId) return
    this.cancel(taskId)
    this.patch(field, { processing: false, taskId: 0 })
  }

  releaseAll(): void {
    for (const field of this.fields) this.release(field)
  }

  clearError(field: F): void {
    if (!this.stateSignal()[field]?.error) return
    this.patch(field, { error: false })
  }

  private isCurrent(field: F, taskId: number): boolean {
    return this.stateSignal()[field]?.taskId === taskId
  }

  private patch(field: F, patch: Partial<ImageFieldState>): void {
    this.stateSignal.update(state => ({
      ...state,
      [field]: { ...state[field], ...patch },
    }))
  }
}
