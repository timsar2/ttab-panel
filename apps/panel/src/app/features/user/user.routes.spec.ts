import { provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { signal } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { Router, provideRouter } from '@angular/router'
import { RouterTestingHarness } from '@angular/router/testing'
import { SessionStore, provideAuth } from '@org/auth-data-access'
import { PreferencesStore } from '@org/platform'
import { CompanyApi, CompanyContextStore } from '@org/transport-company-data-access'
import { provideTransportHttp } from '@org/transport-http'
import { Subject, firstValueFrom, identity } from 'rxjs'
import { createPanelUserRoutes } from './user.routes'

const page = (list: unknown[]) => ({
  result: {
    list,
    pagination: {
      currentPage: 1,
      pageSize: 10,
      totalCount: list.length,
      totalPages: 1,
      hasPreviousPage: false,
      hasNextPage: false,
    },
  },
})

const company = (id: number) => ({
  code: '2000',
  massage: null,
  result: {
    id,
    name: 'Acme',
    companyTypeId: null,
    companyTypeName: 'Carrier',
    cityId: null,
    provinceId: null,
    address: '',
    postalCode: '',
    lat: null,
    lng: null,
    mobileNumber: '',
    phoneNumber: '',
    faxNumber: '',
    description: '',
    companyLogo: null,
  },
})

describe('panel user routes', () => {
  beforeAll(() => {
    if (!HTMLElement.prototype.scrollIntoView) HTMLElement.prototype.scrollIntoView = vi.fn()
    if (!globalThis.ResizeObserver) {
      Object.defineProperty(globalThis, 'ResizeObserver', {
        configurable: true,
        value: class {
          observe() {
            return undefined
          }
          unobserve() {
            return undefined
          }
          disconnect() {
            return undefined
          }
        },
      })
    }
  })

  afterEach(() => {
    const http = TestBed.inject(HttpTestingController)
    http.match(() => true).forEach(request => request.flush(page([])))
    http.verify()
    TestBed.resetTestingModule()
  })

  async function setup(path: string) {
    const user = signal<{ id: string; roles: string[] } | null>({
      id: 'admin-1',
      roles: ['Admin'],
    })
    const changes = new Subject<number>()
    TestBed.configureTestingModule({
      providers: [
        provideAuth({ apiUrl: '/auth', tenant: 'test' }),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTransportHttp({ apiUrl: '/api' }),
        CompanyApi,
        CompanyContextStore,
        {
          provide: SessionStore,
          useValue: {
            user,
            version: signal(1),
            changes$: changes,
            configured: () => true,
            isAuthenticated: () => user() !== null,
            accessToken: () => null,
            tenant: () => 'test',
            untilChanged: () => identity,
          },
        },
        provideRouter([
          {
            path: 'client/:companyId',
            children: [{ path: 'users', children: createPanelUserRoutes() }],
          },
        ]),
      ],
    })
    TestBed.inject(PreferencesStore).setDirection('ltr')
    const http = TestBed.inject(HttpTestingController)
    const context = TestBed.inject(CompanyContextStore)
    const ready = firstValueFrom(context.load('7'))
    http.expectOne('/api/companys/7').flush(company(7))
    await ready
    const harness = await RouterTestingHarness.create()
    await harness.navigateByUrl(path)
    TestBed.tick()
    harness.detectChanges()
    return { harness, http }
  }

  function registerLink(harness: RouterTestingHarness): HTMLAnchorElement {
    const root = harness.routeNativeElement
    if (!root) throw new Error('User page did not render')
    const register = Array.from(root.querySelectorAll('a')).find(anchor =>
      anchor.textContent?.includes('Register user'),
    )
    if (!register) throw new Error('Register user link did not render')
    return register
  }

  it('links the management register action to the dedicated management add route', async () => {
    const { harness, http } = await setup('/client/7/users/management')
    http.expectOne('/api/users/search-direct').flush(page([]))
    harness.detectChanges()

    expect(registerLink(harness).getAttribute('href')).toBe('/client/7/users/management/add')
  })

  it('links the plain users list register action to the company add route', async () => {
    const { harness, http } = await setup('/client/7/users')
    http.expectOne('/api/users/search').flush(page([]))
    harness.detectChanges()

    expect(registerLink(harness).getAttribute('href')).toBe('/client/7/users/add')
  })

  it('omits role assignment from the regular company user create page', async () => {
    const { harness, http } = await setup('/client/7/users/add')
    harness.detectChanges()
    http.match('/api/states').forEach(request => request.flush({ result: [] }))
    harness.detectChanges()

    const root = harness.routeNativeElement
    expect(root?.querySelector('h1')?.textContent).toContain('Register user')
    // The regular create page registers a plain company user: no role selection at all.
    expect(root?.querySelector('#user-role')).toBeNull()
    expect(root?.querySelector('#specific-user-role')).toBeNull()
  })

  it('opens the dedicated specific-user page from the management register action', async () => {
    const { harness, http } = await setup('/client/7/users/management')
    http.expectOne('/api/users/search-direct').flush(page([]))
    harness.detectChanges()

    registerLink(harness).click()
    await vi.waitFor(() =>
      expect(TestBed.inject(Router).url).toBe('/client/7/users/management/add'),
    )
    harness.detectChanges()
    http.expectOne('/api/roles').flush([])
    http.expectOne('/api/companys/search').flush({
      code: '2000',
      massage: null,
      result: {
        list: [],
        pagination: {
          currentPage: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    })
    harness.detectChanges()

    // The specific-user page is a distinct page that always offers role assignment.
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Register specific user',
    )
    expect(harness.routeNativeElement?.querySelector('#specific-user-role')).toBeTruthy()
  })

  it('registers a specific user through the dedicated endpoint with the chosen password', async () => {
    const { harness, http } = await setup('/client/7/users/management/add')
    harness.detectChanges()
    http.expectOne('/api/roles').flush([
      { id: 'role-1', name: 'Manager', enabled: true },
      { id: 'role-2', name: 'Operator', enabled: true },
    ])
    http.expectOne('/api/companys/search').flush({
      code: '2000',
      massage: null,
      result: {
        list: [],
        pagination: {
          currentPage: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    })
    http.match('/api/states').forEach(request => request.flush({ result: [] }))
    harness.detectChanges()

    const root = harness.routeNativeElement
    if (!root) throw new Error('Specific user page did not render')

    // The role options are rendered once the roles request resolves.
    await vi.waitFor(() =>
      expect(root.querySelectorAll('#specific-user-role option').length).toBe(3),
    )
    harness.detectChanges()

    const role = root.querySelector<HTMLSelectElement>('#specific-user-role')
    if (!role) throw new Error('Role selection did not render')
    role.value = 'role-1'
    role.dispatchEvent(new Event('change', { bubbles: true }))

    const password = root.querySelector<HTMLInputElement>('#specific-user-password')
    const confirm = root.querySelector<HTMLInputElement>('#specific-user-confirm-password')
    const mobile = root.querySelector<HTMLInputElement>('#mobileNumber')
    if (!password || !confirm || !mobile) throw new Error('Required fields did not render')
    mobile.value = '09198420490'
    mobile.dispatchEvent(new Event('input', { bubbles: true }))
    password.value = 'S3cret-pass!'
    password.dispatchEvent(new Event('input', { bubbles: true }))
    confirm.value = 'S3cret-pass!'
    confirm.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    harness.detectChanges()

    const form = root.querySelector('form')
    if (!form) throw new Error('Specific user form did not render')
    form.dispatchEvent(new Event('submit'))

    const request = http.expectOne('/api/users/specific')
    expect(request.request.method).toBe('POST')
    expect(request.request.body).toMatchObject({
      roleId: 'role-1',
      password: 'S3cret-pass!',
      confirmPassword: 'S3cret-pass!',
      mobileNumber: '09198420490',
      // The company is taken from the client/:companyId route parameter.
      companyId: 7,
    })
    request.flush({ result: { id: 1, userId: 'user-guid' } })
  })

  it('registers a specific user with only an email address and an untouched location', async () => {
    const { harness, http } = await setup('/client/7/users/management/add')
    harness.detectChanges()
    http.expectOne('/api/roles').flush([
      { id: 'role-1', name: 'Manager', enabled: true },
      { id: 'role-2', name: 'Operator', enabled: true },
    ])
    http.expectOne('/api/companys/search').flush({
      code: '2000',
      massage: null,
      result: {
        list: [],
        pagination: {
          currentPage: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 0,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
    })
    http.match('/api/states').forEach(request => request.flush({ result: [] }))
    harness.detectChanges()

    const root = harness.routeNativeElement
    if (!root) throw new Error('Specific user page did not render')

    await vi.waitFor(() =>
      expect(root.querySelectorAll('#specific-user-role option').length).toBe(3),
    )
    harness.detectChanges()

    const role = root.querySelector<HTMLSelectElement>('#specific-user-role')
    const email = root.querySelector<HTMLInputElement>('#email')
    const password = root.querySelector<HTMLInputElement>('#specific-user-password')
    const confirm = root.querySelector<HTMLInputElement>('#specific-user-confirm-password')
    if (!role || !email || !password || !confirm) throw new Error('Required fields did not render')

    role.value = 'role-1'
    role.dispatchEvent(new Event('change', { bubbles: true }))
    email.value = 'gilaki@root.com'
    email.dispatchEvent(new Event('input', { bubbles: true }))
    password.value = 'S3cret-pass!'
    password.dispatchEvent(new Event('input', { bubbles: true }))
    confirm.value = 'S3cret-pass!'
    confirm.dispatchEvent(new Event('input', { bubbles: true }))
    await Promise.resolve()
    harness.detectChanges()

    const form = root.querySelector('form')
    if (!form) throw new Error('Specific user form did not render')
    form.dispatchEvent(new Event('submit'))

    // No mobile number is supplied: the email address alone identifies the account, and the
    // untouched location must not block the submission.
    const request = http.expectOne('/api/users/specific')
    expect(request.request.body).toMatchObject({
      roleId: 'role-1',
      email: 'gilaki@root.com',
      mobileNumber: null,
      coordinate: null,
      companyId: 7,
    })
    request.flush({ result: { id: 2, userId: 'user-guid' } })
  })
})
