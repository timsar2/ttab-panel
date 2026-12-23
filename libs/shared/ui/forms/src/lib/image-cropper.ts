import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core'
import { HlmButton } from '@spartan-ng/helm/button'
import { textForLanguage, type AutocompleteLanguage, type BilingualText } from './localized-text'
import {
  clampCrop,
  initialCrop,
  moveCrop,
  resizeCrop,
  toNaturalCrop,
  type CropBounds,
  type CropHandle,
  type CropRect,
} from './image-crop'

interface CropBox {
  readonly offsetX: number
  readonly offsetY: number
  readonly width: number
  readonly height: number
}

export interface ImageCropSelection {
  readonly source: string
  readonly crop: CropRect
}

export interface ImageCropperCopy {
  readonly title: BilingualText
  readonly hint: BilingualText
  readonly apply: BilingualText
  readonly cancel: BilingualText
  readonly previewAlt: BilingualText
  readonly selectionLabel: BilingualText
  readonly handleLabel: BilingualText
}

export const DEFAULT_IMAGE_CROPPER_COPY: ImageCropperCopy = {
  title: { en: 'Crop image', fa: 'برش تصویر' },
  hint: {
    en: 'Drag the handles to choose the area to keep. The cropped image is converted to AVIF before it is uploaded.',
    fa: 'برای انتخاب ناحیه موردنظر، دستگیرهها را بکشید. تصویر برشخورده پیش از بارگذاری به AVIF تبدیل میشود.',
  },
  apply: { en: 'Apply crop', fa: 'اعمال برش' },
  cancel: { en: 'Cancel', fa: 'انصراف' },
  previewAlt: { en: 'Image to crop', fa: 'تصویر قابل برش' },
  selectionLabel: {
    en: 'Crop area. Use the arrow keys to move the selection.',
    fa: 'ناحیه برش. برای جابه‌جایی ناحیه از کلیدهای جهت‌دار استفاده کنید.',
  },
  handleLabel: { en: 'Resize the crop area', fa: 'تغییر اندازه ناحیه برش' },
}

interface CropDrag {
  readonly mode: 'move' | CropHandle
  readonly startX: number
  readonly startY: number
  readonly base: CropRect
}

@Component({
  selector: 'lib-image-cropper',
  imports: [HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="border-border bg-card grid min-w-0 gap-3 rounded-lg border p-3"
      [attr.dir]="language() === 'fa' ? 'rtl' : 'ltr'"
    >
      <header class="grid gap-1">
        <h3 class="text-sm font-semibold">{{ text(copy().title) }}</h3>
        <p class="text-muted-foreground text-xs">{{ text(copy().hint) }}</p>
      </header>

      <div
        #frame
        class="relative inline-block max-w-full touch-none overflow-hidden rounded-md select-none"
        [style.width.px]="frameSize()?.width"
        [style.height.px]="frameSize()?.height"
        (pointermove)="onPointerMove($event)"
        (pointerup)="onPointerEnd($event)"
        (pointercancel)="onPointerEnd($event)"
      >
        <img
          #image
          class="block h-auto max-h-[420px] w-auto max-w-full"
          [src]="source()"
          [alt]="text(copy().previewAlt)"
          (load)="onImageLoad()"
        />
        @if (imageBox(); as box) {
          <div
            class="absolute"
            [style.left.px]="box.offsetX"
            [style.top.px]="box.offsetY"
            [style.width.px]="box.width"
            [style.height.px]="box.height"
          >
            @if (rect(); as selection) {
              <div
                class="border-primary absolute border-2"
                role="group"
                tabindex="0"
                [attr.aria-label]="text(copy().selectionLabel)"
                [style.left.px]="selection.left"
                [style.top.px]="selection.top"
                [style.width.px]="selection.width"
                [style.height.px]="selection.height"
                [style.box-shadow]="'0 0 0 9999px rgba(0, 0, 0, 0.55)'"
                (pointerdown)="startDrag($event, 'move')"
                (keydown)="onKeyDown($event)"
              >
                @for (handle of handles; track handle) {
                  <button
                    type="button"
                    class="border-primary bg-background absolute size-5 rounded-full border-2"
                    [class]="handleClass(handle)"
                    [attr.aria-label]="text(copy().handleLabel)"
                    (pointerdown)="startDrag($event, handle)"
                  ></button>
                }
              </div>
            }
          </div>
        }
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          hlmBtn
          type="button"
          class="min-h-11"
          [disabled]="disabled() || !rect()"
          (click)="apply()"
        >
          {{ text(copy().apply) }}
        </button>
        <button
          hlmBtn
          type="button"
          variant="outline"
          class="min-h-11"
          [disabled]="disabled()"
          (click)="cancel()"
        >
          {{ text(copy().cancel) }}
        </button>
      </div>
    </section>
  `,
})
export class ImageCropper {
  readonly source = input.required<string>()
  readonly language = input<AutocompleteLanguage>('en')
  readonly copy = input<ImageCropperCopy>(DEFAULT_IMAGE_CROPPER_COPY)
  readonly aspectRatio = input<number | null>(null)
  readonly disabled = input(false)
  readonly cropped = output<ImageCropSelection>()
  readonly cancelled = output<void>()
  protected readonly handles: readonly CropHandle[] = ['nw', 'ne', 'sw', 'se']
  private readonly image = viewChild<ElementRef<HTMLImageElement>>('image')
  private readonly frame = viewChild<ElementRef<HTMLDivElement>>('frame')
  private readonly bounds = signal<CropBounds | null>(null)
  private readonly natural = signal<{ width: number; height: number } | null>(null)
  private readonly drag = signal<CropDrag | null>(null)
  protected readonly rect = signal<CropRect | null>(null)
  protected readonly imageBox = signal<CropBox | null>(null)
  protected readonly frameSize = signal<CropBounds | null>(null)
  private observer: ResizeObserver | null = null

  constructor() {
    effect(() => {
      this.source()
      untracked(() => {
        this.bounds.set(null)
        this.natural.set(null)
        this.rect.set(null)
        this.drag.set(null)
        this.imageBox.set(null)
        this.frameSize.set(null)
      })
    })
    afterNextRender(() => {
      const element = this.image()?.nativeElement
      if (!element || typeof ResizeObserver === 'undefined') return
      this.observer = new ResizeObserver(() => this.measure())
      this.observer.observe(element)
    })
    inject(DestroyRef).onDestroy(() => {
      this.observer?.disconnect()
      this.observer = null
    })
  }

  protected text(value: BilingualText): string {
    return textForLanguage(value, this.language())
  }

  protected handleClass(handle: CropHandle): string {
    switch (handle) {
      case 'nw':
        return '-top-2 -left-2 cursor-nwse-resize'
      case 'ne':
        return '-top-2 -right-2 cursor-nesw-resize'
      case 'sw':
        return '-bottom-2 -left-2 cursor-nesw-resize'
      case 'se':
        return '-bottom-2 -right-2 cursor-nwse-resize'
    }
  }

  protected onImageLoad(): void {
    this.measure()
  }

  /**
   * Matches the container to the rendered image and anchors the overlay to it.
   * The wrapper can be wider than the image whenever max-height shrinks it,
   * so every crop coordinate is derived from the image box, never the wrapper.
   */
  private measure(): void {
    const element = this.image()?.nativeElement
    const frame = this.frame()?.nativeElement
    if (!element || !frame) return
    const naturalWidth = element.naturalWidth
    const naturalHeight = element.naturalHeight
    if (naturalWidth < 1 || naturalHeight < 1) return
    const imageRect = element.getBoundingClientRect()
    if (imageRect.width < 1 || imageRect.height < 1) return
    this.frameSize.set({ width: imageRect.width, height: imageRect.height })
    const frameRect = frame.getBoundingClientRect()
    const box: CropBox = {
      offsetX: imageRect.left - frameRect.left,
      offsetY: imageRect.top - frameRect.top,
      width: imageRect.width,
      height: imageRect.height,
    }
    const current = this.imageBox()
    if (current && this.sameBox(current, box)) return
    this.imageBox.set(box)
    const bounds: CropBounds = { width: box.width, height: box.height }
    this.bounds.set(bounds)
    this.natural.set({ width: naturalWidth, height: naturalHeight })
    this.rect.update(rect =>
      rect ? clampCrop(rect, bounds) : initialCrop(bounds, this.aspectRatio()),
    )
  }

  private sameBox(current: CropBox, next: CropBox): boolean {
    return (
      Math.abs(current.offsetX - next.offsetX) < 0.5 &&
      Math.abs(current.offsetY - next.offsetY) < 0.5 &&
      Math.abs(current.width - next.width) < 0.5 &&
      Math.abs(current.height - next.height) < 0.5
    )
  }

  protected startDrag(event: PointerEvent, mode: 'move' | CropHandle): void {
    const box = this.rect()
    if (!box || this.disabled()) return
    event.preventDefault()
    event.stopPropagation()
    this.drag.set({ mode, startX: event.clientX, startY: event.clientY, base: box })
    const frame = this.frame()?.nativeElement
    if (!frame || typeof frame.setPointerCapture !== 'function') return
    try {
      frame.setPointerCapture(event.pointerId)
    } catch {
      this.drag.set(null)
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag()
    const bounds = this.bounds()
    if (!drag || !bounds) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    this.rect.set(
      drag.mode === 'move'
        ? moveCrop(drag.base, dx, dy, bounds)
        : resizeCrop(drag.base, drag.mode, dx, dy, bounds, this.aspectRatio()),
    )
  }

  protected onPointerEnd(event: PointerEvent): void {
    this.releasePointer(event.pointerId)
    this.drag.set(null)
  }

  protected onKeyDown(event: KeyboardEvent): void {
    const box = this.rect()
    const bounds = this.bounds()
    if (!box || !bounds) return
    const step = event.shiftKey ? 10 : 1
    let dx = 0
    let dy = 0
    switch (event.key) {
      case 'ArrowLeft':
        dx = -step
        break
      case 'ArrowRight':
        dx = step
        break
      case 'ArrowUp':
        dy = -step
        break
      case 'ArrowDown':
        dy = step
        break
      default:
        return
    }
    event.preventDefault()
    this.rect.set(moveCrop(box, dx, dy, bounds))
  }

  protected apply(): void {
    const box = this.rect()
    const bounds = this.bounds()
    const natural = this.natural()
    if (!box || !bounds || !natural || this.disabled()) return
    this.cropped.emit({
      source: this.source(),
      crop: toNaturalCrop(box, {
        x: natural.width / bounds.width,
        y: natural.height / bounds.height,
      }),
    })
  }

  protected cancel(): void {
    if (this.disabled()) return
    this.cancelled.emit()
  }

  private releasePointer(pointerId: number): void {
    const frame = this.frame()?.nativeElement
    if (!frame || typeof frame.releasePointerCapture !== 'function') return
    try {
      frame.releasePointerCapture(pointerId)
    } catch {
      return
    }
  }
}
