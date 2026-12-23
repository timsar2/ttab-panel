import { ChangeDetectionStrategy, Component, signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import {
  ImageCropper,
  type ImageCropSelection,
  clampCrop,
  initialCrop,
  moveCrop,
  resizeCrop,
  toNaturalCrop,
} from '../index'

@Component({
  imports: [ImageCropper],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lib-image-cropper
      [source]="source()"
      [language]="language()"
      [aspectRatio]="ratio()"
      (cropped)="cropped.set($event)"
      (cancelled)="cancelled.set(true)"
    />
  `,
})
class Consumer {
  readonly source = signal('data:image/png;base64,AAAA')
  readonly language = signal<'en' | 'fa'>('en')
  readonly ratio = signal<number | null>(null)
  readonly cropped = signal<ImageCropSelection | null>(null)
  readonly cancelled = signal(false)
}

describe('crop geometry', () => {
  it('starts with the whole image when no ratio is requested', () => {
    expect(initialCrop({ width: 400, height: 300 }, null)).toEqual({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
    })
  })

  it('centers a crop that matches the requested ratio', () => {
    expect(initialCrop({ width: 400, height: 300 }, 1)).toEqual({
      left: 50,
      top: 0,
      width: 300,
      height: 300,
    })
  })

  it('keeps the crop inside the image bounds', () => {
    expect(
      moveCrop({ left: 380, top: 290, width: 100, height: 100 }, 40, 40, {
        width: 400,
        height: 300,
      }),
    ).toEqual({ left: 300, top: 200, width: 100, height: 100 })
  })

  it('keeps the opposite corner fixed while resizing', () => {
    const resized = resizeCrop(
      { left: 100, top: 100, width: 200, height: 200 },
      'se',
      50,
      25,
      { width: 400, height: 400 },
      null,
    )
    expect(resized).toEqual({ left: 100, top: 100, width: 250, height: 225 })
  })

  it('applies the requested ratio while resizing', () => {
    const resized = resizeCrop(
      { left: 0, top: 0, width: 200, height: 200 },
      'se',
      100,
      0,
      { width: 400, height: 300 },
      1,
    )
    expect(resized.width).toBe(resized.height)
  })

  it('never shrinks a crop below the minimum size', () => {
    const resized = resizeCrop(
      { left: 0, top: 0, width: 200, height: 200 },
      'se',
      -500,
      -500,
      { width: 400, height: 300 },
      null,
    )
    expect(resized.width).toBeGreaterThanOrEqual(24)
    expect(resized.height).toBeGreaterThanOrEqual(24)
  })

  it('scales the rendered crop into source pixels', () => {
    expect(toNaturalCrop({ left: 10, top: 20, width: 100, height: 50 }, { x: 2, y: 2 })).toEqual({
      left: 20,
      top: 40,
      width: 200,
      height: 100,
    })
  })

  it('clamps a crop that exceeds the bounds', () => {
    expect(
      clampCrop({ left: -10, top: -10, width: 500, height: 500 }, { width: 200, height: 150 }),
    ).toEqual({ left: 0, top: 0, width: 200, height: 150 })
  })
})

describe('ImageCropper', () => {
  afterEach(() => TestBed.resetTestingModule())

  function rect(left: number, top: number, width: number, height: number): DOMRect {
    return {
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
      toJSON: () => ({}),
    } as DOMRect
  }

  async function setup(ratio: number | null = null, imageRect?: DOMRect, frameRect?: DOMRect) {
    TestBed.configureTestingModule({ imports: [Consumer] })
    const fixture = TestBed.createComponent(Consumer)
    fixture.componentInstance.ratio.set(ratio)
    await fixture.whenStable()
    const root: HTMLElement = fixture.nativeElement
    const image = root.querySelector('img') as HTMLImageElement
    Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 800 })
    Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 600 })
    image.getBoundingClientRect = () => imageRect ?? rect(0, 0, 400, 300)
    const frame = root.querySelector('div.relative') as HTMLDivElement
    frame.getBoundingClientRect = () => frameRect ?? rect(0, 0, 600, 400)
    image.dispatchEvent(new Event('load'))
    await fixture.whenStable()
    const button = (text: string) =>
      Array.from(root.querySelectorAll('button')).find(item =>
        item.textContent?.includes(text),
      ) as HTMLButtonElement
    return { fixture, root, button, image, frame }
  }

  it('anchors the crop overlay to the rendered image instead of the wrapper', async () => {
    const { root } = await setup(null, rect(20, 10, 400, 300), rect(0, 0, 600, 400))
    const overlay = root.querySelector('div.absolute') as HTMLElement
    expect(overlay.style.left).toBe('20px')
    expect(overlay.style.top).toBe('10px')
    expect(overlay.style.width).toBe('400px')
    expect(overlay.style.height).toBe('300px')
  })

  it('matches the container to the rendered image', async () => {
    const { frame } = await setup(null, rect(20, 10, 400, 300), rect(0, 0, 600, 400))
    expect(frame.style.width).toBe('400px')
    expect(frame.style.height).toBe('300px')
  })

  it('emits the source crop in source pixels', async () => {
    const { fixture, button } = await setup()
    button('Apply crop').click()
    await fixture.whenStable()
    const cropped = fixture.componentInstance.cropped()
    expect(cropped?.source).toBe('data:image/png;base64,AAAA')
    expect(cropped?.crop).toEqual({ left: 0, top: 0, width: 800, height: 600 })
  })

  it('emits a cancellation', async () => {
    const { fixture, button } = await setup()
    button('Cancel').click()
    await fixture.whenStable()
    expect(fixture.componentInstance.cancelled()).toBe(true)
  })

  it('starts from a centered square crop when a ratio is requested', async () => {
    const { fixture, button } = await setup(1)
    button('Apply crop').click()
    await fixture.whenStable()
    const crop = fixture.componentInstance.cropped()?.crop
    expect(crop?.width).toBe(crop?.height)
  })
})
