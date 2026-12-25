import { InjectionToken, Signal, makeEnvironmentProviders, signal } from '@angular/core'
import { Routes } from '@angular/router'
import { authGuard } from '@org/auth-data-access'
import type { CanActivateFn } from '@angular/router'
import { HttpClient } from '@angular/common/http'
import { inject } from '@angular/core'
import { TRANSPORT_IMAGE_FILE_TYPES, transportImageUpload } from '@org/transport-http'
import type { UploadSelection } from '@org/ui-forms'

export interface UserFeatureConfig {
  readonly path: string
  readonly apiUrl: string
  readonly companyId: () => Signal<number | null>
  readonly canManage: () => Signal<boolean>
  readonly language?: () => Signal<'en' | 'fa'>
  readonly neshanMapApiKey?: string | null
  readonly neshanServiceApiKey?: string | null
  readonly heading?: string
  /** Consumer-owned role/access guard; authorization must also be enforced by the API. */
  readonly canActivate?: CanActivateFn
}

export interface UserRow {
  /** Numeric local id from users/search; identity GUID from users/search-direct. */
  readonly id: string | number
  readonly fullName?: string | null
  readonly nationalId?: string | null
  readonly profileImage?: string | null
  readonly role?: string | null
  readonly tenantName?: string | null
  readonly tenantId?: string | null
}

export interface UserDetail {
  readonly userId?: string | null
  readonly id: number
  readonly companyId?: number
  readonly firstName?: string | null
  readonly lastName?: string | null
  readonly email?: string | null
  readonly nationalId?: string | null
  readonly provinceName?: string | null
  readonly cityName?: string | null
  readonly cityId: number
  readonly address?: string | null
  readonly postalCode?: string | null
  readonly lat: number | null
  readonly lng: number | null
  readonly mobileNumber: string
  readonly phoneNumber?: string | null
  readonly profileImage?: string | null
}

export interface Role {
  readonly id: string
  readonly name: string
}

export interface AssignedRole {
  readonly roleId: string | null
  readonly roleName: string | null
  readonly enabled: boolean
}

export function userAssignedRoles(http: HttpClient, config: UserFeatureConfig, id: string) {
  return http.get<readonly AssignedRole[]>(`${config.apiUrl}/users/${id}/roles`)
}

export interface UserSearchResponse {
  readonly result: {
    readonly list: readonly UserRow[]
    readonly pagination: {
      readonly currentPage: number
      readonly totalPages: number
      readonly pageSize: number
      readonly hasPreviousPage: boolean
      readonly hasNextPage: boolean
    }
  }
}

export const USER_FEATURE = new InjectionToken<UserFeatureConfig>('USER_FEATURE')
export const USER_COMPANY_ID = new InjectionToken<Signal<number | null>>('USER_COMPANY_ID')
export const USER_CAN_MANAGE = new InjectionToken<Signal<boolean>>('USER_CAN_MANAGE')
export const USER_LANGUAGE = new InjectionToken<Signal<'en' | 'fa'>>('USER_LANGUAGE')

export function provideUserFeature(config: UserFeatureConfig) {
  return makeEnvironmentProviders([
    { provide: USER_FEATURE, useValue: config },
    { provide: USER_COMPANY_ID, useFactory: config.companyId },
    { provide: USER_CAN_MANAGE, useFactory: config.canManage },
    { provide: USER_LANGUAGE, useFactory: config.language ?? (() => signal<'en' | 'fa'>('en')) },
  ])
}

export function createUserRoutes(config: UserFeatureConfig): Routes {
  return [
    {
      path: config.path,
      canActivate: [config.canActivate ?? authGuard],
      providers: [provideUserFeature(config)],
      data: { breadcrumb: config.heading ?? 'Users' },
      children: [
        {
          path: 'add',
          data: { breadcrumb: null },
          loadComponent: () => import('./user-create-page').then(m => m.UserCreatePage),
        },
        {
          path: '',
          pathMatch: 'full',
          loadComponent: () => import('./users-page').then(m => m.UsersPage),
        },
        {
          path: ':id',
          data: { breadcrumb: null },
          loadComponent: () => import('./user-detail-page').then(m => m.UserDetailPage),
        },
      ],
    },
  ]
}

export function userSearch(
  http: HttpClient,
  config: UserFeatureConfig,
  query: {
    companyId: number
    fullName: string
    nationalId: string
    pageNumber: number
    pageSize: number
    role?: string
  },
) {
  return http.post<UserSearchResponse>(`${config.apiUrl}/users/search`, query)
}

export function userDetail(http: HttpClient, config: UserFeatureConfig, id: string) {
  return http.get<{ result: UserDetail }>(`${config.apiUrl}/users/${id}`)
}

export interface SetUserPayload {
  readonly id?: number
  readonly companyId: number
  readonly roleId?: string
  readonly mobileNumber: string
  readonly phoneNumber: string | null
  readonly firstName: string | null
  readonly lastName: string | null
  readonly email: string | null
  readonly cityId: number | null
  readonly nationalId: string | null
  readonly address: string
  readonly postalCode: string | null
  readonly coordinate: { readonly lat: number; readonly lng: number } | null
  readonly profileImage?: UserProfileImagePayload
}

export interface UserProfileImagePayload {
  readonly name: string | null
  readonly extension: string | null
  readonly data: string | null
  readonly deleteCurrentImage: boolean
}

export function userProfileImagePayload(
  selection: UploadSelection,
): UserProfileImagePayload | undefined {
  if (selection.kind === 'keep') return undefined
  if (selection.kind === 'remove') {
    return { name: null, extension: null, data: null, deleteCurrentImage: true }
  }
  if (selection.kind !== 'replace') return undefined
  const upload = transportImageUpload(selection.file)
  return { name: selection.file.name, ...upload }
}

export const USER_IMAGE_FILE_TYPES = TRANSPORT_IMAGE_FILE_TYPES

export function updateUser(http: HttpClient, config: UserFeatureConfig, payload: SetUserPayload) {
  return http.put<{ result: UserDetail }>(`${config.apiUrl}/users`, payload)
}

export function createUser(http: HttpClient, config: UserFeatureConfig, payload: SetUserPayload) {
  return http.post<{ result: UserDetail }>(`${config.apiUrl}/users`, payload)
}

/**
 * Registers a *specific* (managed) user: the role is assigned explicitly and the password is
 * chosen by the administrator instead of being generated by the server.
 */
export interface CreateSpecificUserPayload extends Omit<SetUserPayload, 'mobileNumber'> {
  readonly roleId: string
  readonly password: string
  readonly confirmPassword: string
  /** Optional for specific users: an email address is enough to reach the account. */
  readonly mobileNumber: string | null
}

export function createSpecificUser(
  http: HttpClient,
  config: UserFeatureConfig,
  payload: CreateSpecificUserPayload,
) {
  return http.post<{ result: UserDetail }>(`${config.apiUrl}/users/specific`, payload)
}

export function deleteUser(http: HttpClient, config: UserFeatureConfig, id: number) {
  return http.delete(`${config.apiUrl}/users/${id}`)
}

export function userHttp() {
  return inject(HttpClient)
}

export function userRoleList(http: HttpClient, config: UserFeatureConfig) {
  return http.get<readonly Role[]>(`${config.apiUrl}/roles`)
}

export interface AdminResetPasswordPayload {
  readonly newPassword: string
  readonly confirmPassword: string
}

export function userResetPassword(
  http: HttpClient,
  config: UserFeatureConfig,
  id: number,
  payload: AdminResetPasswordPayload,
) {
  return http.post(`${config.apiUrl}/users/${id}/reset-password`, {
    newPassword: payload.newPassword,
    confirmNewPassword: payload.confirmPassword,
  })
}

export interface SearchUsersDirectRequest {
  readonly companyId?: number
  readonly fullName?: string
  readonly nationalId?: string
  readonly role?: string
  readonly pageNumber: number
  readonly pageSize: number
  readonly excludeBasicDriver?: boolean
}

export function userSearchDirect(
  http: HttpClient,
  config: UserFeatureConfig,
  query: SearchUsersDirectRequest,
) {
  return http.post<UserSearchResponse>(`${config.apiUrl}/users/search-direct`, query)
}
