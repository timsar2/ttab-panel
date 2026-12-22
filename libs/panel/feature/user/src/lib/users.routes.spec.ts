import { HttpClient, provideHttpClient } from '@angular/common/http'
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { TestBed } from '@angular/core/testing'
import { firstValueFrom } from 'rxjs'
import {
  UserFeatureConfig,
  deleteUser,
  createUser,
  userDetail,
  updateUser,
  userProfileImagePayload,
  userSearch,
  userAssignedRoles,
} from './users.routes'

const config: UserFeatureConfig = {
  path: 'directory',
  apiUrl: '/alternate-api',
  companyId: () => () => 27,
  canManage: () => () => true,
}

describe('User feature API adapters', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }),
  )
  afterEach(() => TestBed.inject(HttpTestingController).verify())

  it('preserves, replaces, or removes profile images with the legacy payload contract', () => {
    expect(userProfileImagePayload({ kind: 'keep' })).toBeUndefined()
    expect(userProfileImagePayload({ kind: 'remove' })).toEqual({
      name: null,
      extension: null,
      data: null,
      deleteCurrentImage: true,
    })
    expect(
      userProfileImagePayload({
        kind: 'replace',
        file: {
          name: 'portrait.png',
          mime: 'image/png',
          size: 1,
          extension: '.png',
          dataUrl: 'data:image/png;base64,YQ==',
        },
      }),
    ).toEqual({
      name: 'portrait.png',
      extension: '.png',
      data: 'data:image/png;base64,YQ==',
      deleteCurrentImage: false,
    })
  })

  it('uses the configured collection endpoint and company search payload', async () => {
    const http = TestBed.inject(HttpTestingController)
    const result = firstValueFrom(
      userSearch(TestBed.inject(HttpClient), config, {
        companyId: 27,
        fullName: 'Ada',
        nationalId: '',
        pageNumber: 2,
        pageSize: 25,
      }),
    )
    const request = http.expectOne('/alternate-api/users/search')
    expect(request.request.method).toBe('POST')
    expect(request.request.body).toEqual({
      companyId: 27,
      fullName: 'Ada',
      nationalId: '',
      pageNumber: 2,
      pageSize: 25,
    })
    request.flush({
      result: {
        list: [],
        pagination: {
          currentPage: 2,
          totalPages: 2,
          pageSize: 25,
          hasPreviousPage: true,
          hasNextPage: false,
        },
      },
    })
    await expect(result).resolves.toMatchObject({ result: { list: [] } })
  })

  it('loads detail by id and updates with the nested coordinate wire format', async () => {
    const http = TestBed.inject(HttpClient)
    const controller = TestBed.inject(HttpTestingController)
    const detail = firstValueFrom(userDetail(http, config, 81))
    const read = controller.expectOne('/alternate-api/users/81')
    expect(read.request.method).toBe('GET')
    read.flush({ result: { id: 81, cityId: 3 } })
    await expect(detail).resolves.toMatchObject({ result: { id: 81 } })

    const payload = {
      id: 81,
      companyId: 27,
      mobileNumber: '09120000000',
      phoneNumber: null,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.test',
      cityId: 3,
      nationalId: null,
      address: '1 Analytical Way',
      postalCode: null,
      coordinate: { lat: 35.7, lng: 51.4 },
    } as const
    const update = firstValueFrom(updateUser(http, config, payload))
    const write = controller.expectOne('/alternate-api/users')
    expect(write.request.method).toBe('PUT')
    expect(write.request.body).toEqual(payload)
    expect(write.request.body.profileImage).toBeUndefined()
    write.flush({ result: { id: 81, cityId: 3 } })
    await expect(update).resolves.toMatchObject({ result: { id: 81 } })
  })

  it('creates users with the legacy collection POST and matching payload model', async () => {
    const payload = {
      companyId: 27,
      mobileNumber: '09120000000',
      phoneNumber: null,
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: null,
      cityId: 3,
      nationalId: null,
      address: '',
      postalCode: null,
      coordinate: null,
    } as const
    const response = firstValueFrom(createUser(TestBed.inject(HttpClient), config, payload))
    const request = TestBed.inject(HttpTestingController).expectOne('/alternate-api/users')
    expect(request.request.method).toBe('POST')
    expect(request.request.body).toEqual(payload)
    request.flush({ result: { id: 82, cityId: 3 } })
    await expect(response).resolves.toMatchObject({ result: { id: 82 } })
  })

  it('deletes the requested user id through the configured endpoint', async () => {
    const http = TestBed.inject(HttpClient)
    const response = firstValueFrom(deleteUser(http, config, 81))
    const request = TestBed.inject(HttpTestingController).expectOne('/alternate-api/users/81')
    expect(request.request.method).toBe('DELETE')
    request.flush({ code: '2000', massage: 'Success' })
    await expect(response).resolves.toEqual({ code: '2000', massage: 'Success' })
  })

  it('reads the assigned roles of a managed user through the identity roles endpoint', async () => {
    const http = TestBed.inject(HttpClient)
    const controller = TestBed.inject(HttpTestingController)
    const response = firstValueFrom(
      userAssignedRoles(http, config, '3f2b8f9e-1111-4a2b-9c3d-000000000001'),
    )
    const request = controller.expectOne(
      '/alternate-api/users/3f2b8f9e-1111-4a2b-9c3d-000000000001/roles',
    )
    expect(request.request.method).toBe('GET')
    request.flush([
      { roleId: 'role-1', roleName: 'Manager', enabled: true },
      { roleId: 'role-2', roleName: 'Operator', enabled: false },
    ])
    await expect(response).resolves.toEqual([
      { roleId: 'role-1', roleName: 'Manager', enabled: true },
      { roleId: 'role-2', roleName: 'Operator', enabled: false },
    ])
  })
})
