import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core'
import { HlmDialogImports } from '@spartan-ng/helm/dialog'
import { textForLanguage, type AutocompleteLanguage, type BilingualText } from './localized-text'
import {
  DEFAULT_IMAGE_CROPPER_COPY,
  ImageCropper,
  type ImageCropSelection,
  type ImageCropperCopy,
} from './image-cropper'

@Component({
  selector: 'lib-image-crop-dialog',
  imports: [HlmDialogImports, ImageCropper],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <hlm-dialog [state]="open() ? 'open' : 'closed'" (stateChanged)="onStateChanged($event)">
      <hlm-dialog-content
        *hlmDialogPortal="let ctx"
        class="max-h-[90dvh] w-[min(48rem,calc(100vw-2rem))] overflow-y-auto"
      >
        <hlm-dialog-header>
          <h2 hlmDialogTitle>{{ text(copy().title) }}</h2>
          <p hlmDialogDescription>{{ text(copy().hint) }}</p>
        </hlm-dialog-header>
        @if (source(); as image) {
          <lib-image-cropper
            [source]="image"
            [language]="language()"
            [aspectRatio]="aspectRatio()"
            [disabled]="disabled()"
            (cropped)="onCropped($event)"
            (cancelled)="onCancelled()"
          />
        }
      </hlm-dialog-content>
    </hlm-dialog>
  `,
})
export class ImageCropDialog {
  readonly open = model(false)
  readonly source = input<string | null>(null)
  readonly language = input<AutocompleteLanguage>('en')
  readonly copy = input<ImageCropperCopy>(DEFAULT_IMAGE_CROPPER_COPY)
  readonly aspectRatio = input<number | null>(null)
  readonly disabled = input(false)
  readonly cropped = output<ImageCropSelection>()
  readonly cancelled = output<void>()

  protected text(value: BilingualText): string {
    return textForLanguage(value, this.language())
  }

  protected onCropped(selection: ImageCropSelection): void {
    this.open.set(false)
    this.cropped.emit(selection)
  }

  protected onCancelled(): void {
    this.open.set(false)
    this.cancelled.emit()
  }

  protected onStateChanged(state: 'open' | 'closed'): void {
    if (state !== 'closed' || !this.open()) return
    this.open.set(false)
    this.cancelled.emit()
  }
}
