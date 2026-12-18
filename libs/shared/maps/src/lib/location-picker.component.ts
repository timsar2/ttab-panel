import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core'
import { HlmButton } from '@spartan-ng/helm/button'
import { NeshanLiveLocation, NeshanMapComponent } from './neshan-map.component'

@Component({
  selector: 'lib-location-picker',
  imports: [HlmButton, NeshanMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex min-w-0 gap-2">
      <input
        class="bg-muted min-h-11 w-full min-w-0 rounded-md border px-3"
        [id]="inputId()"
        type="text"
        disabled
        [value]="locationText()"
        [placeholder]="
          language() === 'fa'
            ? 'برای انتخاب موقعیت نقشه را باز کنید'
            : 'Open the map to select a location'
        "
      />
      <button
        hlmBtn
        variant="outline"
        type="button"
        class="min-h-11 min-w-11"
        [disabled]="disabled()"
        [attr.aria-label]="
          language() === 'fa' ? 'انتخاب موقعیت روی نقشه' : 'Select location on map'
        "
        (click)="openMap()"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          class="size-5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
        >
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      </button>
    </div>
    @if (mapOpen()) {
      <div class="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6">
        <button
          type="button"
          class="bg-background/80 absolute inset-0 size-full"
          [attr.aria-label]="language() === 'fa' ? 'بستن نقشه' : 'Close map'"
          (click)="closeMap()"
        ></button>
        <section
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="
            language() === 'fa' ? 'انتخاب موقعیت روی نقشه' : 'Select location on map'
          "
          class="bg-background relative z-10 flex h-[min(92dvh,52rem)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border shadow-2xl"
        >
          <header class="flex flex-wrap items-center justify-between gap-3 border-b p-4">
            <div>
              <h2 class="font-semibold">
                {{ language() === 'fa' ? 'انتخاب موقعیت مکانی' : 'Choose location' }}
              </h2>
              <p class="text-muted-foreground mt-1 text-sm">
                {{
                  language() === 'fa'
                    ? 'روی نقشه کلیک کنید تا مختصات انتخاب شود.'
                    : 'Click the map to choose coordinates.'
                }}
              </p>
            </div>
            <button hlmBtn variant="outline" type="button" class="min-h-11" (click)="closeMap()">
              {{ language() === 'fa' ? 'بستن' : 'Close' }}
            </button>
          </header>
          <div class="min-h-0 flex-1 p-3">
            <lib-neshan-map
              class="block h-full"
              [apiKey]="apiKey()"
              [serviceApiKey]="serviceApiKey()"
              [language]="language()"
              [selectLocation]="true"
              [fitContainer]="true"
              [liveLocation]="selection()"
              [followLive]="true"
              (locationSelect)="selection.set($event)"
            />
          </div>
          <footer class="flex flex-wrap items-center justify-between gap-3 border-t p-4">
            <span class="text-muted-foreground text-sm" aria-live="polite">
              {{
                selection()
                  ? coordinateText()
                  : language() === 'fa'
                    ? 'موقعیتی انتخاب نشده است'
                    : 'No location selected'
              }}
            </span>
            <div class="flex gap-2">
              <button hlmBtn variant="outline" type="button" class="min-h-11" (click)="closeMap()">
                {{ language() === 'fa' ? 'انصراف' : 'Cancel' }}
              </button>
              <button
                hlmBtn
                type="button"
                class="min-h-11"
                [disabled]="!selection()"
                (click)="applyLocation()"
              >
                {{ language() === 'fa' ? 'ثبت موقعیت' : 'Use location' }}
              </button>
            </div>
          </footer>
        </section>
      </div>
    }
  `,
})
export class LocationPickerComponent {
  readonly inputId = input.required<string>()
  readonly apiKey = input<string | null>(null)
  readonly serviceApiKey = input<string | null>(null)
  readonly language = input<'en' | 'fa'>('fa')
  readonly location = input<NeshanLiveLocation | null>(null)
  readonly disabled = input(false)
  readonly locationChange = output<{ readonly lat: number; readonly lng: number }>()

  protected readonly mapOpen = signal(false)
  protected readonly selection = signal<NeshanLiveLocation | null>(null)
  protected readonly locationText = () => {
    const point = this.location()
    return point ? `${point.lat}, ${point.lng}` : ''
  }
  protected readonly coordinateText = () => {
    const point = this.selection()
    return point ? `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}` : ''
  }

  protected openMap() {
    this.selection.set(this.location())
    this.mapOpen.set(true)
  }

  protected closeMap() {
    this.mapOpen.set(false)
  }

  protected applyLocation() {
    const point = this.selection()
    if (!point) return
    this.locationChange.emit({ lat: point.lat, lng: point.lng })
    this.mapOpen.set(false)
  }
}
