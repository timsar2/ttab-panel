import { HttpClient } from '@angular/common/http'
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core'
import { form } from '@angular/forms/signals'
import { LocationPickerComponent } from '@org/shared-maps'
import { HlmFieldImports } from '@spartan-ng/helm/field'
import { LookupSelect } from './lookup-select'
import { textForLanguage, type AutocompleteLanguage, type BilingualText } from './localized-text'

export interface LocationCoordinate {
  readonly lat: number
  readonly lng: number
}

interface LocationChoice {
  readonly id: number
  readonly name: string
}

interface LocationEnvelope {
  readonly result?: unknown
}

function decodeChoices(value: unknown): readonly LocationChoice[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(item => {
    if (typeof item !== 'object' || item === null) return []
    const id = (item as { id?: unknown }).id
    const name = (item as { name?: unknown }).name
    return typeof id === 'number' && Number.isSafeInteger(id) && typeof name === 'string'
      ? [{ id, name }]
      : []
  })
}

function normalizeCityId(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '' || value === 0) return ''
  return String(value)
}

function normalizeProvinceId(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

function denormalizeCityId(value: string): number | null {
  if (!value) return null
  const id = Number(value)
  return Number.isSafeInteger(id) ? id : null
}

@Component({
  selector: 'lib-location-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LookupSelect, LocationPickerComponent, HlmFieldImports],
  host: { class: 'block min-w-0' },
  template: `
    <div class="grid min-w-0 gap-4 sm:grid-cols-2">
      <lib-lookup-select
        [id]="idPrefix() + '-province'"
        [language]="language()"
        [label]="provinceLabel()"
        [placeholder]="provincePlaceholder()"
        [field]="provinceField"
        [options]="provinceOptions()"
        [loading]="provincesLoading()"
        [error]="provincesError()"
        [disabled]="disabled()"
        (valueChange)="onProvinceChange()"
        (retry)="loadProvinces()"
      />
      <lib-lookup-select
        [id]="idPrefix() + '-city'"
        [language]="language()"
        [label]="cityLabel()"
        [placeholder]="cityPlaceholder()"
        [field]="cityField"
        [options]="cityOptions()"
        [loading]="citiesLoading()"
        [error]="citiesError()"
        [disabled]="disabled() || selectedProvinceId() === null"
        (valueChange)="onCityChange($event)"
        (retry)="retryCities()"
      />
      <div hlmField class="sm:col-span-2">
        <label hlmFieldLabel [for]="idPrefix() + '-location'">{{ text(locationLabel()) }}</label>
        <lib-location-picker
          [inputId]="idPrefix() + '-location'"
          [apiKey]="mapApiKey()"
          [serviceApiKey]="mapServiceApiKey()"
          [language]="language()"
          [location]="coordinate()"
          [disabled]="disabled()"
          (locationChange)="coordinateChange.emit($event)"
        />
      </div>
    </div>
  `,
})
export class LocationFields {
  readonly idPrefix = input('location')
  readonly language = input<AutocompleteLanguage>('en')
  readonly apiUrl = input.required<string>()
  readonly disabled = input(false)
  readonly provinceId = input<number | string | null>(null)
  readonly provinceName = input<string | null>(null)
  readonly cityId = input<number | string | null>(null)
  readonly coordinate = input<LocationCoordinate | null>(null)
  readonly resetKey = input(0)
  readonly mapApiKey = input<string | null>(null)
  readonly mapServiceApiKey = input<string | null>(null)
  readonly provinceLabel = input<string | BilingualText>({ en: 'Province', fa: 'استان' })
  readonly cityLabel = input<string | BilingualText>({ en: 'City', fa: 'شهر' })
  readonly locationLabel = input<string | BilingualText>({ en: 'Location', fa: 'موقعیت مکانی' })
  readonly provincePlaceholder = input<BilingualText>({
    en: 'Select province',
    fa: 'انتخاب استان',
  })
  readonly cityPlaceholder = input<BilingualText>({ en: 'Select city', fa: 'انتخاب شهر' })
  readonly cityIdChange = output<number | null>()
  readonly coordinateChange = output<LocationCoordinate>()

  private readonly http = inject(HttpClient)
  private readonly provinceDraft = signal({ provinceId: '' })
  private readonly cityDraft = signal({ cityId: '' })
  private readonly provinceForm = form(this.provinceDraft)
  private readonly cityForm = form(this.cityDraft)
  protected readonly provinceField = this.provinceForm.provinceId
  protected readonly cityField = this.cityForm.cityId
  protected readonly provinces = signal<readonly LocationChoice[]>([])
  protected readonly cities = signal<readonly LocationChoice[]>([])
  protected readonly provincesLoading = signal(false)
  protected readonly citiesLoading = signal(false)
  protected readonly provincesError = signal<string | null>(null)
  protected readonly citiesError = signal<string | null>(null)
  private readonly provincesReady = signal(false)
  private provinceEpoch = 0
  private citiesEpoch = 0
  private citiesProvinceId: number | null = null
  private appliedProvinceKey: string | null = null

  protected readonly selectedProvinceId = computed(() => {
    const id = Number(this.provinceField().value())
    return Number.isSafeInteger(id) && id > 0 ? id : null
  })
  protected readonly provinceOptions = computed(() =>
    this.provinces().map(item => ({ value: String(item.id), label: item.name })),
  )
  protected readonly cityOptions = computed(() =>
    this.cities().map(item => ({ value: String(item.id), label: item.name })),
  )

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.provinceEpoch++
      this.citiesEpoch++
    })
    afterNextRender(() => this.loadProvinces())
    effect(() => {
      const next = this.selectedProvinceId()
      if (next === this.citiesProvinceId) return
      this.citiesProvinceId = next
      untracked(() => this.loadCities(next))
    })
    effect(() => {
      const incoming = normalizeCityId(this.cityId())
      if (this.cityField().value() !== incoming)
        untracked(() => this.cityField().value.set(incoming))
    })
    effect(() => {
      const id = normalizeProvinceId(this.provinceId())
      const name = this.provinceName() ?? ''
      const key = `${this.resetKey()}|${id ?? ''}|${name}`
      const provinces = this.provinces()
      if (key === this.appliedProvinceKey) return
      if ((id !== null || name) && !this.provincesReady()) return
      this.appliedProvinceKey = key
      untracked(() => {
        const match =
          id !== null
            ? provinces.find(item => item.id === id)
            : name
              ? provinces.find(item => item.name === name)
              : undefined
        const target = match ? String(match.id) : ''
        if (this.provinceField().value() !== target) this.provinceField().value.set(target)
      })
    })
  }

  protected text(value: string | BilingualText): string {
    return typeof value === 'string' ? value : textForLanguage(value, this.language())
  }

  protected loadProvinces(): void {
    const epoch = ++this.provinceEpoch
    this.provincesLoading.set(true)
    this.provincesError.set(null)
    this.http.get<LocationEnvelope>(`${this.apiUrl()}/states`).subscribe({
      next: response => {
        if (epoch !== this.provinceEpoch) return
        this.provinces.set(decodeChoices(response?.result))
        this.provincesReady.set(true)
        this.provincesLoading.set(false)
      },
      error: () => {
        if (epoch !== this.provinceEpoch) return
        this.provinces.set([])
        this.provincesReady.set(false)
        this.provincesLoading.set(false)
        this.provincesError.set('provinces')
      },
    })
  }

  protected retryCities(): void {
    const id = this.selectedProvinceId()
    if (id !== null) this.loadCities(id)
  }

  protected onProvinceChange(): void {
    if (this.cityField().value() === '') return
    this.cityField().value.set('')
    this.cityIdChange.emit(null)
  }

  protected onCityChange(value: string): void {
    this.cityIdChange.emit(denormalizeCityId(value))
  }

  private loadCities(provinceId: number | null): void {
    const epoch = ++this.citiesEpoch
    if (provinceId === null) {
      this.cities.set([])
      this.citiesLoading.set(false)
      this.citiesError.set(null)
      return
    }
    this.citiesLoading.set(true)
    this.citiesError.set(null)
    this.http.post<LocationEnvelope>(`${this.apiUrl()}/states/cities`, { provinceId }).subscribe({
      next: response => {
        if (epoch !== this.citiesEpoch) return
        this.cities.set(decodeChoices(response?.result))
        this.citiesLoading.set(false)
      },
      error: () => {
        if (epoch !== this.citiesEpoch) return
        this.cities.set([])
        this.citiesLoading.set(false)
        this.citiesError.set('cities')
      },
    })
  }
}
