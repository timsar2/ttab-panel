import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { signal } from '@angular/core'
import { provideRouter } from '@angular/router'
import { RouterTestingHarness } from '@angular/router/testing'
import { SessionStore } from '@org/auth-data-access'
import { RoutesStore, routeId } from '@org/transport-routes-data-access'
import { Observable, of, Subject } from 'rxjs'
import { createLineRoutes } from '../line.routes'
import {
  departureCompanyId,
  departureTimeId,
  departureTimeSpan,
} from '@org/transport-departure-times-data-access'
import { lineTimeLabel, lineTimeLabels } from './line-editor'

const envelope = (result: unknown) => ({ code: '2000', massage: null, result })

describe('lineTimeLabels', () => {
  it('labels a shift time with its name and clock', () => {
    const labels = lineTimeLabels([
      {
        id: departureTimeId(10),
        companyId: departureCompanyId(1),
        name: 'سرویس صبح',
        shiftTime: departureTimeSpan('07:30:00'),
      },
    ])

    expect(labels.get(10)).toBe('سرویس صبح · 07:30:00')
  })
})

describe('lineTimeLabel', () => {
  const labels = new Map([[10, 'سرویس صبح · 07:30:00']])

  it('resolves the shift-time name from the lookup', () => {
    expect(lineTimeLabel(10, null, labels)).toBe('سرویس صبح · 07:30:00')
  })

  it('prefers the API name when the lookup has no matching entry', () => {
    expect(lineTimeLabel(11, 'سرویس عصر', labels)).toBe('سرویس عصر')
  })

  it('shows a placeholder when the line has no shift time', () => {
    expect(lineTimeLabel(null, null, labels)).toBe('-')
  })

  it('keeps the placeholder while the lookup is still loading', () => {
    expect(lineTimeLabel(11, null, labels, true)).toBe('-')
  })

  it('falls back to the raw id when the lookup has no matching entry', () => {
    expect(lineTimeLabel(11, null, labels)).toBe('11')
  })
})

describe('LineEditor detail view', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify())

  async function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          createLineRoutes({
            path: '',
            apiUrl: '/api',
            endpoints: { collection: 'v1/lines', search: 'v1/lines/search', save: 'v1/lines' },
            company: () => signal(2),
            directionId: () => signal(routeId(42)),
            access: () => () => of(true),
            departureTimes: {
              apiUrl: '/api',
              endpoints: { collection: 'v1/shiftTimes', save: 'v1/shiftTimes/set-shift-time' },
              company: () => signal(2),
              access: () => () => of(true),
            },
            language: () => signal('fa'),
            canManage: () => signal(true),
            canActivate: () => true,
          }),
        ),
        {
          provide: SessionStore,
          useValue: {
            user: () => ({ id: 'e2e-user', roles: ['Admin'] }),
            version: () => 0,
            changes$: new Subject(),
            untilChanged: () => (source: Observable<unknown>) => source,
          },
        },
        {
          provide: RoutesStore,
          useValue: {
            route: () => ({ id: 42, name: 'مسیر' }),
            detailStatus: () => 'ready',
            loadDetail: () => undefined,
          },
        },
      ],
    })
    const harness = await RouterTestingHarness.create('/detail/5')
    return { harness, http: TestBed.inject(HttpTestingController) }
  }

  it('shows the outbound and return service times resolved from the shift-time lookup', async () => {
    const { harness, http } = await setup()
    harness.detectChanges()

    const flush = (url: string, result: unknown) => {
      for (const request of http.match(url)) {
        if (!request.cancelled) request.flush(envelope(result))
      }
    }
    flush('/api/v1/shiftTimes', [
      { id: 10, companyId: 2, name: 'سرویس صبح', shiftTime: '07:30:00' },
      { id: 11, companyId: 2, name: 'سرویس عصر', shiftTime: '18:30:00' },
    ])
    flush('/api/v1/lines/5', {
      id: 5,
      directionId: 42,
      directionName: 'مسیر',
      name: 'خط',
      entranceShiftTimeId: 10,
      returnShiftTimeId: 11,
    })
    harness.detectChanges()

    const values = [...harness.routeNativeElement!.querySelectorAll('dd')].map(element =>
      element.textContent?.trim(),
    )
    expect(values).toEqual(['مسیر', 'خط', 'سرویس صبح · 07:30:00', 'سرویس عصر · 18:30:00'])
  })
})
