import { ChangeDetectionStrategy, Component, signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { ImageCropDialog, type ImageCropSelection } from '../index'

@Component({
  imports: [ImageCropDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lib-image-crop-dialog
      [open]="open()"
      [source]="source()"
      [language]="language()"
      (openChange)="open.set($event)"
      (cropped)="cropped.set($event)"
      (cancelled)="cancelled.set(true)"
    />
  `,
})
class Consumer {
  readonly open = signal(false)
  readonly source = signal('data:image/png;base64,AAAA')
  readonly language = signal<'en' | 'fa'>('en')
  readonly cropped = signal<ImageCropSelection | null>(null)
  readonly cancelled = signal(false)
}

describe('ImageCropDialog', () => {
  afterEach(() => TestBed.resetTestingModule())

  async function open() {
    TestBed.configureTestingModule({ imports: [Consumer] })
    const fixture = TestBed.createComponent(Consumer)
    fixture.componentInstance.open.set(true)
    await fixture.whenStable()
    const image = document.querySelector('img') as HTMLImageElement
    Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 800 })
    Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 600 })
    image.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 400,
        bottom: 300,
        width: 400,
        height: 300,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    image.dispatchEvent(new Event('load'))
    await fixture.whenStable()
    const button = (text: string) =>
      Array.from(document.querySelectorAll('button')).find(item =>
        item.textContent?.includes(text),
      ) as HTMLButtonElement
    return { fixture, button }
  }

  it('dismisses itself and reports the crop when the crop is applied', async () => {
    const { fixture, button } = await open()
    button('Apply crop').click()
    await fixture.whenStable()
    const consumer = fixture.componentInstance
    expect(consumer.cropped()?.crop).toEqual({ left: 0, top: 0, width: 800, height: 600 })
    expect(consumer.open()).toBe(false)
    expect(consumer.cancelled()).toBe(false)
  })

  it('reports a cancellation and dismisses itself', async () => {
    const { fixture, button } = await open()
    button('Cancel').click()
    await fixture.whenStable()
    const consumer = fixture.componentInstance
    expect(consumer.cancelled()).toBe(true)
    expect(consumer.open()).toBe(false)
    expect(consumer.cropped()).toBeNull()
  })
})
