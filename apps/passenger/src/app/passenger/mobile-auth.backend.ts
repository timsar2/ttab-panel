import { HttpClient } from '@angular/common/http'
import { inject } from '@angular/core'
import { map } from 'rxjs'
import { AUTH_CONFIG, AuthBackend, createDefaultAuthBackend, parseAuthTokens } from '@org/platform'
import type { AuthCredentials } from '@org/platform'

export function passengerAuthBackend(): AuthBackend {
  const http = inject(HttpClient)
  const config = inject(AUTH_CONFIG)
  const shared = createDefaultAuthBackend()
  return {
    ...shared,
    login: ({ username, password }: AuthCredentials) =>
      http
        .post<unknown>(
          `${config.apiUrl.replace(/\/$/, '')}/tokens/`,
          {
            mobile: username,
            otp: password,
          },
          {
            headers: { tenant: config.tenant },
            credentials: 'omit',
            transferCache: false,
            redirect: 'error',
          },
        )
        .pipe(map(value => parseAuthTokens(value, config.tenant))),
  }
}
