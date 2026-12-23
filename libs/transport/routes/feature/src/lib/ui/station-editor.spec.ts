import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { provideRouter } from '@angular/router'
import { RouterTestingHarness } from '@angular/router/testing'
import { SessionStore, provideAuth } from '@org/auth-data-access'
import { Subject, identity, of } from 'rxjs'
import { createRouteRoutes } from '../route.routes'

const envelope = (result: unknown) => ({ code: '2000', massage: null, result })

describe('Route station editor geography lookups', () => {
  afterEach(() => {
    const http = TestBed.inject(HttpTestingController)
    http.match(() => true).forEach(request => request.flush(envelope([])))
    http.verify()
    TestBed.resetTestingModule()
  })

  async function setup(path = '/direction/detail/42/stations/add') {
    const user = signal<{ id: string; roles: string[] } | null>({ id: 'staff', roles: [] })
    const version = signal(1)
    const changes = new Subject<number>()
    TestBed.configureTestingModule({
      providers: [
        provideAuth({ apiUrl: '/auth', tenant: 'test' }),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SessionStore,
          useValue: {
            user,
            version,
            changes$: changes,
            configured: () => true,
            isAuthenticated: () => !!user(),
            accessToken: () => null,
            tenant: () => 'test',
            untilChanged: () => identity,
          },
        },
        provideRouter(
          createRouteRoutes({
            path: 'direction',
            apiUrl: '/api',
            endpoints: {
              routes: 'v1/directions',
              search: 'v1/directions/search',
              stations: 'v1/stations/search',
              save: 'v1/directions',
              stationSave: 'v1/stations',
            },
            company: () => signal(1),
            access: () => () => of(true),
            canActivate: () => true,
            language: () => signal<'en' | 'fa'>('en'),
            canManage: () => signal(true),
          }),
        ),
      ],
    })
    const harness = await RouterTestingHarness.create()
    await harness.navigateByUrl(path)
    TestBed.tick()
    harness.detectChanges()
    return { harness, http: TestBed.inject(HttpTestingController) }
  }

  it('lists provinces from the backend and cascades the city options', async () => {
    const { harness, http } = await setup()
    http.expectOne(request => request.url === '/api/v1/stations/search').flush(envelope([]))
    await harness.fixture.whenStable()
    harness.detectChanges()
    const root = harness.fixture.nativeElement as HTMLElement
    http.expectOne('/api/states').flush(
      envelope([
        { id: 3, name: 'Tehran' },
        { id: 4, name: 'Isfahan' },
      ]),
    )
    await harness.fixture.whenStable()
    harness.detectChanges()
    const province = root.querySelector<HTMLSelectElement>('#station-province')
    if (!province) throw new Error('Missing province lookup')
    const city = root.querySelector<HTMLSelectElement>('#station-city')
    if (!city) throw new Error('Missing city lookup')
    expect(province.options).toHaveLength(3)
    expect(city.disabled).toBe(true)
    province.value = '3'
    province.dispatchEvent(new Event('change', { bubbles: true }))
    await harness.fixture.whenStable()
    harness.detectChanges()
    const cities = http.expectOne(request => request.url === '/api/states/cities')
    expect(cities.request.body).toEqual({ provinceId: 3 })
    cities.flush(envelope([{ id: 11, name: 'Tehran' }]))
    await harness.fixture.whenStable()
    harness.detectChanges()
    expect(city.disabled).toBe(false)
    expect(city.options[1].textContent).toBe('Tehran')
  })

  it('saves the city selected for the chosen province', async () => {
    const { harness, http } = await setup()
    http.expectOne(request => request.url === '/api/v1/stations/search').flush(envelope([]))
    await harness.fixture.whenStable()
    harness.detectChanges()
    const root = harness.fixture.nativeElement as HTMLElement
    http.expectOne('/api/states').flush(envelope([{ id: 3, name: 'Tehran' }]))
    await harness.fixture.whenStable()
    harness.detectChanges()
    const province = root.querySelector<HTMLSelectElement>('#station-province')
    if (!province) throw new Error('Missing province lookup')
    province.value = '3'
    province.dispatchEvent(new Event('change', { bubbles: true }))
    await harness.fixture.whenStable()
    harness.detectChanges()
    http
      .expectOne(request => request.url === '/api/states/cities')
      .flush(envelope([{ id: 11, name: 'Tehran' }]))
    await harness.fixture.whenStable()
    harness.detectChanges()
    const city = root.querySelector<HTMLSelectElement>('#station-city')
    if (!city) throw new Error('Missing city lookup')
    city.value = '11'
    city.dispatchEvent(new Event('change', { bubbles: true }))
    await harness.fixture.whenStable()
    harness.detectChanges()
    const name = root.querySelector<HTMLInputElement>('#station-name')
    if (!name) throw new Error('Missing station name input')
    name.value = 'Central station'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    harness.detectChanges()
    root
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await harness.fixture.whenStable()
    const saved = http.expectOne(request => request.url === '/api/v1/stations')
    expect(saved.request.body).toMatchObject({
      name: 'Central station',
      cityId: 11,
      directionId: 42,
    })
    saved.flush(envelope({ id: 5 }))
    await harness.fixture.whenStable()
  })
})
