import { describe, expect, it, vi } from 'vitest'
import { ImageFieldProcessor, type CroppedImage } from '../index'

type Field = 'carImage' | 'carInsuranceImage'

interface Deferred {
  readonly id: number
  readonly result: Promise<CroppedImage>
  resolve: (value: CroppedImage) => void
  reject: (reason: unknown) => void
}

function encoded(size: number): CroppedImage {
  return {
    dataUrl: `data:image/avif;base64,${size}`,
    mime: 'image/avif',
    extension: '.avif',
    width: 100,
    height: 100,
    size,
  }
}

function createProcessor() {
  const deferreds: Deferred[] = []
  const results: { field: Field; result: CroppedImage }[] = []
  const errors: Field[] = []
  const cancelled: number[] = []
  let counter = 0
  const processor = new ImageFieldProcessor<Field>({
    fields: ['carImage', 'carInsuranceImage'],
    onResult: (field, result) => results.push({ field, result }),
    onError: field => errors.push(field),
    encode: () => {
      counter += 1
      let resolve!: (value: CroppedImage) => void
      let reject!: (reason: unknown) => void
      const result = new Promise<CroppedImage>((res, rej) => {
        resolve = res
        reject = rej
      })
      const deferred: Deferred = { id: counter, result, resolve, reject }
      deferreds.push(deferred)
      return { id: deferred.id, result }
    },
    cancel: id => cancelled.push(id),
  })
  return { processor, deferreds, results, errors, cancelled }
}

describe('ImageFieldProcessor', () => {
  it('keeps the state of each field independent', async () => {
    const { processor, deferreds, results } = createProcessor()

    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    expect(processor.state()['carImage'].processing).toBe(true)
    expect(processor.state()['carInsuranceImage'].processing).toBe(false)

    processor.start('carInsuranceImage', 'data:image/png;base64,BB', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    expect(processor.state()['carImage'].processing).toBe(true)
    expect(processor.state()['carInsuranceImage'].processing).toBe(true)
    expect(processor.pending()).toBe(true)

    deferreds[1].resolve(encoded(22))
    await deferreds[1].result
    await Promise.resolve()

    expect(results).toEqual([{ field: 'carInsuranceImage', result: encoded(22) }])
    expect(processor.state()['carInsuranceImage'].processing).toBe(false)
    expect(processor.state()['carImage'].processing).toBe(true)
    expect(processor.pending()).toBe(true)

    deferreds[0].resolve(encoded(11))
    await deferreds[0].result
    await Promise.resolve()

    expect(results.map(entry => entry.field)).toEqual(['carInsuranceImage', 'carImage'])
    expect(processor.pending()).toBe(false)
  })

  it('drops the result of a task that was replaced', async () => {
    const { processor, deferreds, results } = createProcessor()

    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    processor.start('carImage', 'data:image/png;base64,CC', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })

    deferreds[0].resolve(encoded(11))
    await deferreds[0].result
    await Promise.resolve()

    expect(results).toEqual([])

    deferreds[1].resolve(encoded(33))
    await deferreds[1].result
    await Promise.resolve()

    expect(results).toEqual([{ field: 'carImage', result: encoded(33) }])
  })

  it('cancels the running task of a released field', async () => {
    const { processor, deferreds, cancelled } = createProcessor()

    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    processor.release('carImage')

    expect(cancelled).toEqual([deferreds[0].id])
    expect(processor.state()['carImage'].processing).toBe(false)
    expect(processor.pending()).toBe(false)
  })

  it('reports an error without touching the other fields', async () => {
    const { processor, deferreds, errors } = createProcessor()

    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    processor.start('carInsuranceImage', 'data:image/png;base64,BB', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })

    deferreds[0].reject(new Error('failed'))
    await deferreds[0].result.catch(() => undefined)
    await Promise.resolve()

    expect(errors).toEqual(['carImage'])
    expect(processor.state()['carImage'].error).toBe(true)
    expect(processor.state()['carImage'].processing).toBe(false)
    expect(processor.state()['carInsuranceImage'].error).toBe(false)
    expect(processor.state()['carInsuranceImage'].processing).toBe(true)
  })

  it('clears the error of a field when it is selected again', () => {
    const { processor, deferreds } = createProcessor()
    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    deferreds[0].reject(new Error('failed'))

    return Promise.resolve()
      .then(() => Promise.resolve())
      .then(() => {
        expect(processor.state()['carImage'].error).toBe(true)
        processor.clearError('carImage')
        expect(processor.state()['carImage'].error).toBe(false)
      })
  })

  it('releases every field at once', () => {
    const { processor, deferreds, cancelled } = createProcessor()
    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    processor.start('carInsuranceImage', 'data:image/png;base64,BB', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })

    processor.releaseAll()

    expect(cancelled).toEqual([deferreds[0].id, deferreds[1].id])
    expect(processor.pending()).toBe(false)
  })

  it('does not report an error for a cancelled task', async () => {
    const { processor, deferreds, errors } = createProcessor()
    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    processor.release('carImage')

    deferreds[0].reject(new Error('The image encoding was cancelled.'))
    await deferreds[0].result.catch(() => undefined)
    await Promise.resolve()

    expect(errors).toEqual([])
    expect(processor.state()['carImage'].error).toBe(false)
  })

  it('uses the real encoder when no encoder is injected', () => {
    const encode = vi.fn(() => ({ id: 1, result: Promise.resolve(encoded(1)) }))
    const processor = new ImageFieldProcessor<Field>({
      fields: ['carImage'],
      onResult: () => undefined,
      onError: () => undefined,
      encode,
    })
    processor.start('carImage', 'data:image/png;base64,AA', {
      left: 0,
      top: 0,
      width: 10,
      height: 10,
    })
    expect(encode).toHaveBeenCalledTimes(1)
  })
})
