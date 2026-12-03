import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http'
import { InjectionToken, inject } from '@angular/core'
import { Observable, defer, map, throwError } from 'rxjs'
import { AUTH_CONFIG } from './auth.config'
import { tenantFromEmail } from '../claims'

export interface AuthCredentials {
  username: string
  password: string
}
export interface AuthTokens {
  token: string
  refreshToken: string
  refreshTokenExpiryTime: string
  tenant?: string
}
export interface AuthBackend {
  login(credentials: AuthCredentials): Observable<AuthTokens>
  refresh(tokens: AuthTokens | null): Observable<AuthTokens>
  logout(token: string): Observable<unknown>
}

export const AUTH_BYPASS = new HttpContextToken<boolean>(() => false)

export function parseAuthTokens(value: unknown, tenant?: string): AuthTokens {
  const envelope = value as {
    code?: unknown
    result?: Partial<AuthTokens>
  } | null
  const result = envelope?.result
  if (
    envelope?.code !== '2000' ||
    !result ||
    typeof result.token !== 'string' ||
    !result.token ||
    typeof result.refreshToken !== 'string' ||
    !result.refreshToken ||
    typeof result.refreshTokenExpiryTime !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T.*Z$/.test(result.refreshTokenExpiryTime) ||
    !Number.isFinite(Date.parse(result.refreshTokenExpiryTime)) ||
    Date.parse(result.refreshTokenExpiryTime) <= Date.now()
  ) {
    throw new Error('The authentication server returned an invalid session.')
  }
  return {
    token: result.token,
    refreshToken: result.refreshToken,
    refreshTokenExpiryTime: result.refreshTokenExpiryTime,
    ...(tenant ? { tenant } : {}),
  }
}

export const AuthBackend = new InjectionToken<AuthBackend>('AuthBackend', {
  providedIn: 'root',
  factory: createDefaultAuthBackend,
})

export function createDefaultAuthBackend(): AuthBackend {
  const http = inject(HttpClient)
  const config = inject(AUTH_CONFIG)
  let tenant = config.tenant
  const options = () => ({
    context: new HttpContext().set(AUTH_BYPASS, true),
    headers: { tenant },
    credentials: 'omit' as const,
    transferCache: false as const,
    redirect: 'error' as const,
  })
  const request = <T>(operation: () => Observable<T>): Observable<T> =>
    defer(() =>
      config.configured
        ? operation()
        : throwError(
            () => new Error(config.configurationError ?? 'Authentication is unavailable.'),
          ),
    )
  const base = config.apiUrl.replace(/\/$/, '')
  return {
    login: ({ username, password }) =>
      request(() => {
        const mobileLogin = config.loginMethod === 'mobileOtp'
        const identity = username.trim()
        const loginTenant = mobileLogin ? tenant : tenantFromEmail(identity)
        return http
          .post<unknown>(
            mobileLogin ? `${base}/tokens/` : `${base}/tokens/get-by-email/`,
            mobileLogin ? { mobile: identity, otp: password } : { email: identity, password },
            {
              ...options(),
              headers: { tenant: loginTenant },
            },
          )
          .pipe(
            map(value => {
              const tokens = parseAuthTokens(value, loginTenant)
              tenant = loginTenant
              return tokens
            }),
          )
      }),
    refresh: tokens =>
      request(() => {
        const sessionTenant = tokens?.tenant ?? tenant
        return http
          .post<unknown>(
            `${base}/tokens/refresh`,
            { token: tokens?.token, refreshToken: tokens?.refreshToken },
            { ...options(), headers: { tenant: sessionTenant } },
          )
          .pipe(map(value => parseAuthTokens(value, sessionTenant)))
      }),
    logout: token =>
      request(() =>
        http.get<unknown>(`${base}/personal/logout`, {
          ...options(),
          headers: { ...options().headers, Authorization: `Bearer ${token}` },
        }),
      ),
  }
}
