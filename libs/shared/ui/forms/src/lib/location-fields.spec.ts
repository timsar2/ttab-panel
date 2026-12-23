import { ChangeDetectionStrategy, Component, signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { By } from '@angular/platform-browser'
import { LocationPickerComponent } from '@org/shared-maps'
import { LocationFields, type LocationCoordinate } from './location-fields'

const envelope = (result: unknown) => ({ code: '2000', massage: null, result })

@Component({
  imports: [LocationFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <lib-location-fields
      idPrefix="office"
      apiUrl="/geo"
      [language]="language()"
      [cityId]="cityId()"
      [provinceId]="provinceId()"
      [provinceName]="provinceName()"
      [coordinate]="coordinate()"
      [resetKey]="resetKey()"
      [disabled]="disabled()"
      (cityIdChange)="cityId.set($event)"
      (coordinateChange)="coordinate.set($event)"
    />
  `,
})
class Consumer {
  readonly language = signal<'en' | 'fa'>('en')
  readonly cityId = signal<number | null>(null)
  readonly provinceId = signal<number | null>(null)
  readonly provinceName = signal<string | null>(null)
  readonly coordinate = signal<LocationCoordinate | null>(null)
  readonly resetKey = signal(0)
  readonly disabled = signal(false)
}

describe('shared LocationFields', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify())

  async function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    })
    const fixture = TestBed.createComponent(Consumer)
    fixture.detectChanges()
    await fixture.whenStable()
    fixture.detectChanges()
    const root = fixture.nativeElement as HTMLElement
    const http = TestBed.inject(HttpTestingController)
    const select = (id: string) => root.querySelector<HTMLSelectElement>('#' + id)
    const settle = async () => {
      await fixture.whenStable()
      fixture.detectChanges()
    }
    return { fixture, consumer: fixture.componentInstance, root, http, select, settle }
  }

  it('loads provinces and cascades city options for the selected province', async () => {
    const { http, select, settle } = await setup()
    const provinces = http.expectOne('/geo/states')
    expect(provinces.request.method).toBe('GET')
    provinces.flush(
      envelope([
        { id: 3, name: 'Tehran' },
        { id: 4, name: 'Isfahan' },
      ]),
    )
    await settle()
    const province = select('office-province')
    const city = select('office-city')
    expect(province.options[0].textContent).toContain('Select province')
    expect(province.options).toHaveLength(3)
    expect(city.disabled).toBe(true)
    province.value = '3'
    province.dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    const cities = http.expectOne(request => request.url === '/geo/states/cities')
    expect(cities.request.method).toBe('POST')
    expect(cities.request.body).toEqual({ provinceId: 3 })
    cities.flush(envelope([{ id: 11, name: 'Tehran' }]))
    await settle()
    expect(select('office-city').disabled).toBe(false)
    expect(select('office-city').options[1].textContent).toBe('Tehran')
  })

  it('clears the city and publishes null when the province changes', async () => {
    const { consumer, http, select, settle } = await setup()
    http.expectOne('/geo/states').flush(envelope([{ id: 3, name: 'Tehran' }]))
    await settle()
    consumer.cityId.set(11)
    await settle()
    expect(select('office-city').value).toBe('11')
    select('office-province').value = '3'
    select('office-province').dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(consumer.cityId()).toBeNull()
    expect(select('office-city').value).toBe('')
    http
      .expectOne(request => request.url === '/geo/states/cities')
      .flush(envelope([{ id: 11, name: 'Tehran' }]))
    await settle()
    expect(select('office-city').value).toBe('')
  })

  it('resolves the province hint and restores it after a reset', async () => {
    const { consumer, http, select, settle } = await setup()
    consumer.provinceName.set('Isfahan')
    http.expectOne('/geo/states').flush(
      envelope([
        { id: 3, name: 'Tehran' },
        { id: 4, name: 'Isfahan' },
      ]),
    )
    await settle()
    expect(select('office-province').value).toBe('4')
    http
      .expectOne(request => request.url === '/geo/states/cities')
      .flush(envelope([{ id: 21, name: 'Isfahan' }]))
    await settle()
    select('office-province').value = '3'
    select('office-province').dispatchEvent(new Event('change', { bubbles: true }))
    await settle()
    expect(select('office-province').value).toBe('3')
    http
      .expectOne(request => request.url === '/geo/states/cities')
      .flush(envelope([{ id: 11, name: 'Tehran' }]))
    await settle()
    consumer.resetKey.update(value => value + 1)
    await settle()
    expect(select('office-province').value).toBe('4')
    http
      .expectOne(request => request.url === '/geo/states/cities')
      .flush(envelope([{ id: 21, name: 'Isfahan' }]))
    await settle()
    expect(select('office-city').disabled).toBe(false)
  })

  it('resolves the province by identifier and cascades the city options', async () => {
    const { consumer, http, select, settle } = await setup()
    consumer.provinceId.set(4)
    http.expectOne('/geo/states').flush(
      envelope([
        { id: 3, name: 'Tehran' },
        { id: 4, name: 'Isfahan' },
      ]),
    )
    await settle()
    expect(select('office-province').value).toBe('4')
    const cities = http.expectOne(request => request.url === '/geo/states/cities')
    expect(cities.request.body).toEqual({ provinceId: 4 })
    cities.flush(envelope([{ id: 21, name: 'Isfahan' }]))
    await settle()
    expect(select('office-city').disabled).toBe(false)
    expect(select('office-city').options[1].textContent).toBe('Isfahan')
  })

  it('publishes map selections through the coordinate output', async () => {
    const { fixture, consumer, http, settle } = await setup()
    http.expectOne('/geo/states').flush(envelope([]))
    await settle()
    const picker = fixture.debugElement.query(By.directive(LocationPickerComponent))
      .componentInstance as LocationPickerComponent
    picker.locationChange.emit({ lat: 35.7, lng: 51.4 })
    expect(consumer.coordinate()).toEqual({ lat: 35.7, lng: 51.4 })
  })

  it('locks both lookups and the map action while disabled', async () => {
    const { consumer, http, root, select, settle } = await setup()
    http.expectOne('/geo/states').flush(envelope([{ id: 3, name: 'Tehran' }]))
    await settle()
    consumer.disabled.set(true)
    await settle()
    expect(select('office-province').disabled).toBe(true)
    expect(select('office-city').disabled).toBe(true)
    const mapButton = root.querySelector<HTMLButtonElement>(
      'button[aria-label="Select location on map"]',
    )
    expect(mapButton?.disabled).toBe(true)
  })

  it('surfaces a province load failure and retries the request', async () => {
    const { root, http, select, settle } = await setup()
    http
      .expectOne('/geo/states')
      .flush({ message: 'failure' }, { status: 500, statusText: 'Server Error' })
    await settle()
    expect(root.querySelector('#office-province-load-error')).not.toBeNull()
    const retry = Array.from(root.querySelectorAll('button')).find(
      button => button.textContent?.trim() === 'Retry',
    )
    if (!retry) throw new Error('Missing province retry action')
    retry.click()
    await settle()
    http.expectOne('/geo/states').flush(envelope([{ id: 3, name: 'Tehran' }]))
    await settle()
    expect(root.querySelector('#office-province-load-error')).toBeNull()
    expect(select('office-province').options).toHaveLength(2)
  })
})
